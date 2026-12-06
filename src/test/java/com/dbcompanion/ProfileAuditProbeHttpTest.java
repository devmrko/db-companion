package com.dbcompanion;

import com.dbcompanion.common.db.PoolSession;
import com.dbcompanion.common.db.ProfileAuditProbeSql.Run;
import com.dbcompanion.common.db.SessionDataSource;
import com.dbcompanion.controller.ProfileAuditProbeController;
import com.dbcompanion.repository.ProfileAuditProbeRepository.Identity;
import com.dbcompanion.service.ProfileAuditProbeService;
import com.dbcompanion.service.ProfileAuditProbeService.ArchiveStructure;
import com.dbcompanion.service.ProfileAuditProbeService.Report;
import java.net.URI;
import java.net.http.*;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.ApplicationContext;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.ui.ExtendedModelMap;
import static org.assertj.core.api.Assertions.assertThat;

/** Real embedded HTTP server; no mock DB, security principal or fake successful login. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"app.oracle.wallet-path=","app.oracle.wallet-paths=", "spring.profiles.active=profile-audit-diagnostics"})
class ProfileAuditProbeHttpTest {
    @LocalServerPort int port;
    @Autowired ApplicationContext context;
    @Test void customerDiagnosticClassesAreNotShippedEvenWithDiagnosticProfileEnabled() {
        for (String name : new String[]{"CredentialProbeController", "ExistingProfileProbeController",
                "FeedbackProbeController", "HistoryProbeController", "MappedSqlAccessSetupController"}) {
            assertThat(org.springframework.util.ClassUtils.isPresent("com.dbcompanion.controller." + name,
                    getClass().getClassLoader())).as(name).isFalse();
        }
    }
    @Test void explicitDiagnosticProfileDoesNotBypassAuthenticationOrCsrf() throws Exception {
        assertThat(context.getBeansOfType(ProfileAuditProbeController.class)).hasSize(1);
        var client = HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER).build();
        var uri = URI.create("http://127.0.0.1:" + port + "/ai-profiles/audit-probe");
        var get = client.send(HttpRequest.newBuilder(uri).GET().build(), HttpResponse.BodyHandlers.ofString());
        assertThat(get.statusCode()).isEqualTo(302);
        assertThat(get.headers().firstValue("location").orElse("")).endsWith("/login");
        var post = client.send(HttpRequest.newBuilder(uri).header("Content-Type", "application/x-www-form-urlencoded")
                .POST(HttpRequest.BodyPublishers.ofString("nonce=x&action=run")).build(), HttpResponse.BodyHandlers.ofString());
        assertThat(post.statusCode()).isEqualTo(403);
        var instructions = client.send(HttpRequest.newBuilder(uri).header("Content-Type", "application/x-www-form-urlencoded")
                .POST(HttpRequest.BodyPublishers.ofString("nonce=x&action=run-instructions")).build(), HttpResponse.BodyHandlers.ofString());
        assertThat(instructions.statusCode()).isEqualTo(403);
        for (String action : new String[]{"run-history", "refresh-history"}) {
            var response = client.send(HttpRequest.newBuilder(uri).header("Content-Type", "application/x-www-form-urlencoded")
                    .POST(HttpRequest.BodyPublishers.ofString("nonce=x&action=" + action)).build(), HttpResponse.BodyHandlers.ofString());
            assertThat(response.statusCode()).isEqualTo(403);
        }
    }
    @Test void failedAndStaleEvidenceRefreshesRetainTheCurrentDiagnosticAndReadOnlyRecovery() {
        var run = new Run("0123456789ABCDEF");
        var identity = new Identity("APP", "TEST_DB", "TEST_SERVICE", "101", "1", "synthetic", "C##CLOUD$SERVICE");
        var report = new Report(run, identity, List.of("saved session observation"), List.of(),
                List.of(), List.of(), false);
        var refreshes = new AtomicInteger();
        var diagnostics = new ProfileAuditProbeService(new SessionDataSource(), null, null) {
            @Override public Report refresh(PoolSession session, Report previous) {
                assertThat(previous).isSameAs(report);
                refreshes.incrementAndGet();
                throw new IllegalStateException("Audit read temporarily unavailable");
            }
            @Override public ArchiveStructure archiveStructure(PoolSession session) {
                return ArchiveStructure.UNAVAILABLE;
            }
        };
        var controller = new ProfileAuditProbeController(diagnostics, null);
        try (var pool = new OntologyReadCacheTest().session()) {
            var request = new MockHttpServletRequest();
            var session = request.getSession();
            session.setAttribute(PoolSession.ATTRIBUTE, pool);
            session.setAttribute("profileAuditProbeResult", report);
            var initial = new ExtendedModelMap();
            controller.page(request, new MockHttpServletResponse(), initial);
            String nonce = (String) initial.get("nonce");

            var rejected = new MockHttpServletResponse();
            var recovered = new ExtendedModelMap();
            assertThat(controller.execute(nonce, "refresh", request, rejected, recovered))
                    .isEqualTo("profile-audit-probe");
            assertThat(rejected.getStatus()).isEqualTo(409);
            assertThat(recovered).containsEntry("result", report)
                    .containsEntry("archiveStructure", ArchiveStructure.UNAVAILABLE)
                    .containsEntry("error", "Audit read temporarily unavailable");
            String replacement = (String) recovered.get("nonce");
            assertThat(replacement).isNotBlank().isNotEqualTo(nonce);

            var stale = new MockHttpServletResponse();
            var staleModel = new ExtendedModelMap();
            assertThat(controller.execute(nonce, "refresh", request, stale, staleModel))
                    .isEqualTo("profile-audit-probe");
            assertThat(stale.getStatus()).isEqualTo(409);
            assertThat(staleModel).containsEntry("result", report).containsEntry("nonce", replacement)
                    .containsEntry("archiveStructure", ArchiveStructure.UNAVAILABLE);
            assertThat(refreshes).hasValue(1);
        }
    }

}
