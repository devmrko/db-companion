package com.dbcompanion;

import com.dbcompanion.common.db.PoolSession;
import com.dbcompanion.common.db.SessionDataSource;
import com.dbcompanion.model.AiAssistant;
import com.dbcompanion.model.SetupEvidence;
import com.dbcompanion.service.AiExecutionHistoryService;
import com.dbcompanion.service.AiSetupEvidenceService;
import com.dbcompanion.service.ProblemQuestionService;
import java.sql.SQLException;
import java.util.List;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.*;

class AiSetupEvidenceTest {
    @Test void failedSourceDoesNotHideOtherSourceOrBecomeEmpty() {
        var source = new SessionDataSource();
        var conversations = new AiExecutionHistoryService(source, null) {
            @Override public List<SetupEvidence.Item> recentMetadata(PoolSession s, String profile) {
                assertThat(profile).isEqualTo("P");
                throw new IllegalStateException("private error must not reach UI");
            }
        };
        var problems = new ProblemQuestionService(source, null, null) {
            @Override public List<SetupEvidence.Item> recentMetadata(PoolSession s, String profile) {
                return List.of(new SetupEvidence.Item("saved-id", "2026-11-19", "MANUAL_ENTRY"));
            }
        };
        try (var session = new OntologyReadCacheTest().session()) {
            var groups = new AiSetupEvidenceService(conversations, problems).read(session, "P");
            assertThat(groups).extracting(SetupEvidence.Group::state).containsExactly("READ_FAILED", "RECORDED");
            assertThat(groups.get(0).items()).isEmpty();
            assertThat(groups.get(1).items().getFirst().kind()).isEqualTo("MANUAL_ENTRY");
            assertThat(groups.toString()).doesNotContain("private error", "SUCCESS", "CONFIGURED");
        }
    }
    @Test void successfulEmptyReadsAreDifferentFromUnavailable() {
        var source = new SessionDataSource();
        var conversations = new AiExecutionHistoryService(source, null) {
            @Override public List<SetupEvidence.Item> recentMetadata(PoolSession s, String p) { return List.of(); }
        };
        var problems = new ProblemQuestionService(source, null, null) {
            @Override public List<SetupEvidence.Item> recentMetadata(PoolSession s, String p) { return List.of(); }
        };
        try (var session = new OntologyReadCacheTest().session()) {
            assertThat(new AiSetupEvidenceService(conversations, problems).read(session,"P"))
                    .extracting(SetupEvidence.Group::state).containsExactly("EMPTY", "EMPTY");
        }
    }
    @Test void missingOwnerStorePermissionAndFailedReadStayDistinctInBothViews() {
        var source = new SessionDataSource();
        var conversations = new AiExecutionHistoryService(source, null) {
            @Override public List<SetupEvidence.Item> recentMetadata(PoolSession s, String profile) {
                throw databaseError(1031);
            }
        };
        RuntimeException[] failure={databaseError(942)};
        String[] readiness={"MISSING"};
        var problems = new ProblemQuestionService(source, null, null) {
            @Override public List<SetupEvidence.Item> recentMetadata(PoolSession s, String profile) {
                throw failure[0];
            }
            @Override public List<com.dbcompanion.model.SetupHistoryReview.Review> setupHistory(
                    PoolSession s, String profile, List<com.dbcompanion.model.AiProfileAttribute> attributes, String version) {
                throw failure[0];
            }
            @Override public String status(PoolSession s){return readiness[0];}
        };
        try (var session=new OntologyReadCacheTest().session()) {
            var service=new AiSetupEvidenceService(conversations,problems);
            assertThat(service.read(session,"P")).extracting(SetupEvidence.Group::state)
                    .containsExactly("PERMISSION_DENIED","NOT_INSTALLED");
            assertThat(service.review(session,"P",List.of()).state()).isEqualTo("NOT_INSTALLED");
            readiness[0]="READY";
            assertThat(service.read(session,"P").get(1).state()).isEqualTo("READ_FAILED");
            assertThat(service.review(session,"P",List.of()).state()).isEqualTo("READ_FAILED");
            failure[0]=new AiAssistant.Failure(409,"problemQuestion.storageMissing","Localized message");
            assertThat(service.read(session,"P").get(1).state()).isEqualTo("NOT_INSTALLED");
            assertThat(service.review(session,"P",List.of()).state()).isEqualTo("NOT_INSTALLED");
            failure[0]=new AiAssistant.Failure(409,"problemQuestion.storageMismatch","Localized message");
            assertThat(service.read(session,"P").get(1).state()).isEqualTo("READ_FAILED");
            assertThat(service.review(session,"P",List.of()).state()).isEqualTo("READ_FAILED");
            failure[0]=databaseError(1031);
            assertThat(service.read(session,"P").get(1).state()).isEqualTo("PERMISSION_DENIED");
            assertThat(service.review(session,"P",List.of()).state()).isEqualTo("PERMISSION_DENIED");
            failure[0]=databaseError(17002);
            assertThat(service.read(session,"P").get(1).state()).isEqualTo("READ_FAILED");
            assertThat(service.review(session,"P",List.of()).state()).isEqualTo("READ_FAILED");
        }
    }
    private static RuntimeException databaseError(int code) {
        return new IllegalStateException("internal database message",new SQLException("do not expose",null,code));
    }
    @Test void foreignOwnerAndBlankProfileStopBeforeQueries() {
        var service = new AiSetupEvidenceService(null, null);
        try (var session = new OntologyReadCacheTest().session()) {
            assertThatThrownBy(() -> service.read(session," ")).isInstanceOf(IllegalArgumentException.class);
            session.metadata().selectSchema("OTHER");
            assertThatThrownBy(() -> service.read(session,"P")).hasMessageContaining("owner schema");
        }
    }
}
