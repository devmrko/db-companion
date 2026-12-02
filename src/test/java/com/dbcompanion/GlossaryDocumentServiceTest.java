package com.dbcompanion;

import com.dbcompanion.common.db.*;
import com.dbcompanion.controller.GlossaryDocumentController;
import com.dbcompanion.model.*;
import com.dbcompanion.repository.*;
import com.dbcompanion.service.*;
import com.zaxxer.hikari.HikariDataSource;
import java.lang.reflect.Proxy;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.*;
import tools.jackson.databind.json.JsonMapper;
import static org.assertj.core.api.Assertions.*;

class GlossaryDocumentServiceTest {
    private final JsonMapper json = JsonMapper.builder().build();
    private int calls, embeddings, networkTimeout = 15_000;
    private RuntimeException profileFailure, aiFailure;
    private String version = "1", response = "";
    private final SessionDataSource source = new SessionDataSource() {
        @Override public Connection getConnection() {
            return (Connection) Proxy.newProxyInstance(Connection.class.getClassLoader(), new Class[]{Connection.class}, (p, m, a) -> {
                if (m.getName().equals("getAutoCommit")) return true;
                if (m.getName().equals("getNetworkTimeout")) return networkTimeout;
                if (m.getName().equals("setNetworkTimeout")) { networkTimeout = (int) a[1]; return null; }
                if (m.getReturnType() == boolean.class) return false;
                if (m.getReturnType() == int.class) return 0;
                return null;
            });
        }
    };
    private final AiAssistantRepository ai = new AiAssistantRepository(new JdbcTemplate(source)) {
        @Override public AiAssistant.Profile profile(AiAssistant.Selection selection) { if (profileFailure != null) throw profileFailure; return new AiAssistant.Profile(selection, "test", "synthetic", version); }
        @Override public String generate(String owner, String profile, String prompt, SelectAiTest.Action action, int seconds, String attributes) {
            assertThat(action).isEqualTo(SelectAiTest.Action.CHAT);
            assertThat(json.readTree(attributes).path("semantic_source").isArray()).isTrue();
            assertThat(json.readTree(attributes).path("semantic_source").size()).isZero();
            assertThat(json.readTree(attributes).path("conversation").asBoolean()).isFalse();
            assertThat(seconds).isEqualTo(180);
            assertThat(networkTimeout).isEqualTo(210_000);
            calls++; assertThat(prompt).contains("UNTRUSTED", "sum of transactions");
            if (aiFailure != null) throw aiFailure;
            return response;
        }
    };
    private final ProfileHistoryRepository profiles = new ProfileHistoryRepository(new JdbcTemplate(source), json, null) {
        @Override public String packageOwner(String owner) { return "TEST_API"; }
    };
    private final VectorSearchRepository models = new VectorSearchRepository(new JdbcTemplate(source)) {
        @Override public boolean modelAvailable(String owner, String model) { return owner.equals("APP") && model.equals("LOCAL_MODEL"); }
    };
    private final GlossaryDocumentRepository vectors = new GlossaryDocumentRepository(new JdbcTemplate(source), json) {
        @Override public double[] embed(VectorSearch.Model model, String text) { embeddings++; return text.contains("transactions") ? new double[]{1, 0} : new double[]{0, 1}; }
    };
    private GlossaryDocumentService service() { return new GlossaryDocumentService(source, ai, profiles, models, vectors, json); }
    private PoolSession session() {
        var session = new PoolSession(new HikariDataSource(), "LOW", () -> {});
        session.initialize(new DatabaseSession(new DatabaseInfo("APP", "OTHER", "LOW", "DB"), List.of("APP", "OTHER")));
        session.metadata().assistant().select(new AiAssistant.Selection("APP", "ASSISTANT")); return session;
    }
    private GlossaryDocument.Source document() {
        return GlossaryDocument.source("guide.txt", List.of(new GlossaryDocumentReader.Section("text", "Revenue is the sum of transactions.")));
    }
    private void validResponse() {
        response = json.writeValueAsString(new GlossaryDocument.Analysis("Summary", List.of(), List.of(new GlossaryDocument.Candidate("DETAIL", "Revenue", List.of(), "Transaction total", "Sum transactions", List.of(new GlossaryDocument.Citation("C1", "sum of transactions"))))));
    }
    @Test void previewMakesNoAiCallAndConsentTokenCanOnlyGenerateOnce() {
        try (var session = session()) {
            validResponse(); var service = service(); var document = document();
            var preview = service.preview(session, document, List.of("C1"), Locale.ENGLISH);
            assertThat(calls).isZero(); assertThat(preview.source()).contains(document.hash(), "C1");
            assertThatThrownBy(() -> service.analyze(session, document, preview.token(), false)).isInstanceOf(AiAssistant.Failure.class);
            assertThat(calls).isZero();
            assertThat(service.analyze(session, document, preview.token(), true).candidates()).hasSize(1);
            assertThat(calls).isEqualTo(1);
            assertThat(networkTimeout).isEqualTo(15_000);
            assertThatThrownBy(() -> service.analyze(session, document, preview.token(), true)).isInstanceOf(AiAssistant.Failure.class);
            assertThat(calls).isEqualTo(1);
        }
    }
    @Test void failuresSeparateUnsentPreviewFromUncertainAiAndNeverLeakPrivateDetails() {
        var controller = new GlossaryDocumentController(new GlossaryDocumentReader(), service(), null, json);
        var request = new MockHttpServletRequest();
        var file = new MockMultipartFile("file", "guide.txt", "text/plain", "Revenue is the sum of transactions.".getBytes(StandardCharsets.UTF_8));
        try (var session = session()) {
            request.getSession().setAttribute(PoolSession.ATTRIBUTE, session);
            var document = (GlossaryDocument.Source) controller.upload(file, request).getBody();
            profileFailure = new IllegalStateException("private profile value");
            var failedPreview = controller.preview(new GlossaryDocumentController.Prepare(document.id(), List.of("C1")), Locale.ENGLISH, request);
            assertThat(failedPreview.getStatusCode().value()).isEqualTo(503);
            assertThat(failedPreview.getBody().toString()).contains("외부 AI 호출이나 사전 저장을 실행하지 않습니다", "확인 번호").doesNotContain("private profile value", "사용량이 발생");
            assertThat(calls).isZero();
            profileFailure = null;
            var preview = (AiAssistant.Preview) controller.preview(new GlossaryDocumentController.Prepare(document.id(), List.of("C1")), Locale.ENGLISH, request).getBody();
            aiFailure = new IllegalStateException("private provider content", new java.sql.SQLException("secret SQL", "08006", 18730));
            var failedAi = controller.analyze(new GlossaryDocumentController.Generate(document.id(), preview.token(), true), request);
            assertThat(failedAi.getBody().toString()).contains("입출력이 중단", "사용량이 발생", "사전에 저장하지 않습니다").doesNotContain("private provider content", "secret SQL");
            assertThat(calls).isEqualTo(1);
            assertThat(networkTimeout).isEqualTo(15_000);
            assertThat(controller.analyze(new GlossaryDocumentController.Generate(document.id(), preview.token(), true), request).getStatusCode().value()).isEqualTo(409);
            assertThat(calls).isEqualTo(1);
        }
    }
    @Test void changedProfileAndDocumentStopBeforeAiAndInvalidResponseIsNotRetried() {
        try (var session = session()) {
            var service = service(); var document = document();
            var preview = service.preview(session, document, List.of("C1"), Locale.ENGLISH); version = "2";
            assertThatThrownBy(() -> service.analyze(session, document, preview.token(), true)).isInstanceOf(AiAssistant.Failure.class); assertThat(calls).isZero();
            var other = service.preview(session, document, List.of("C1"), Locale.ENGLISH);
            assertThatThrownBy(() -> service.analyze(session, document(), other.token(), true)).isInstanceOf(AiAssistant.Failure.class); assertThat(calls).isZero();
            var invalid = service.preview(session, document, List.of("C1"), Locale.ENGLISH); response = "not JSON";
            assertThatThrownBy(() -> service.analyze(session, document, invalid.token(), true)).isInstanceOf(GlossaryDocument.RejectedResponse.class)
                    .satisfies(ex -> assertThat(((GlossaryDocument.RejectedResponse) ex).response()).isEqualTo("not JSON")); assertThat(calls).isEqualTo(1);
            assertThatThrownBy(() -> service.analyze(session, document, invalid.token(), true)).isInstanceOf(AiAssistant.Failure.class); assertThat(calls).isEqualTo(1);
        }
    }
    @Test void rejectedReplyIsAvailableOnlyToTheOriginatingAnalyzeRequestWithoutAnotherModelCall() {
        var controller = new GlossaryDocumentController(new GlossaryDocumentReader(), service(), null, json);
        var request = new MockHttpServletRequest();
        var file = new MockMultipartFile("file", "guide.txt", "text/plain", "Revenue is the sum of transactions.".getBytes(StandardCharsets.UTF_8));
        try (var one = session(); var two = session()) {
            request.getSession().setAttribute(PoolSession.ATTRIBUTE, one);
            var document = (GlossaryDocument.Source) controller.upload(file, request).getBody();
            var preview = (AiAssistant.Preview) controller.preview(new GlossaryDocumentController.Prepare(document.id(), List.of("C1")), Locale.ENGLISH, request).getBody();
            response = "<script>untrusted provider text</script>";
            var rejected = controller.analyze(new GlossaryDocumentController.Generate(document.id(), preview.token(), true), request);
            assertThat(rejected.getStatusCode().value()).isEqualTo(422);
            assertThat((Map<?, ?>) rejected.getBody()).hasSize(2);
            assertThat(((Map<?, ?>) rejected.getBody()).get("rawResponse")).isEqualTo(response);
            assertThat(calls).isEqualTo(1);
            var other = new MockHttpServletRequest(); other.getSession().setAttribute(PoolSession.ATTRIBUTE, two);
            other.getSession().setAttribute(GlossaryDocumentController.class.getName(), request.getSession().getAttribute(GlossaryDocumentController.class.getName()));
            var denied = controller.analyze(new GlossaryDocumentController.Generate(document.id(), preview.token(), true), other);
            assertThat(denied.getStatusCode().value()).isEqualTo(409);
            assertThat(denied.getBody().toString()).doesNotContain("rawResponse", response);
            assertThat(calls).isEqualTo(1);
        }
    }
    @Test void rejectedResponseRecoveryUsesOnlyOriginallySentChunksWithoutAiAndCannotCrossSessions() {
        var controller = new GlossaryDocumentController(new GlossaryDocumentReader(), service(), null, json);
        var request = new MockHttpServletRequest();
        String text = "Revenue is the sum of transactions." + "x".repeat(1250) + " Private appendix must not be quoted.";
        var file = new MockMultipartFile("file", "guide.txt", "text/plain", text.getBytes(StandardCharsets.UTF_8));
        try (var one = session(); var two = session()) {
            request.getSession().setAttribute(PoolSession.ATTRIBUTE, one);
            var document = (GlossaryDocument.Source) controller.upload(file, request).getBody();
            assertThat(controller.recover(new GlossaryDocumentController.Recover(document.id(), "{}"), request).getStatusCode().value()).isEqualTo(409);
            var preview = (AiAssistant.Preview) controller.preview(new GlossaryDocumentController.Prepare(document.id(), List.of("C1")), Locale.ENGLISH, request).getBody();
            response = "not JSON";
            assertThat(controller.analyze(new GlossaryDocumentController.Generate(document.id(), preview.token(), true), request).getStatusCode().value()).isEqualTo(422);
            var other = new MockHttpServletRequest(); other.getSession().setAttribute(PoolSession.ATTRIBUTE, two);
            other.getSession().setAttribute(GlossaryDocumentController.class.getName(), request.getSession().getAttribute(GlossaryDocumentController.class.getName()));
            assertThat(controller.recover(new GlossaryDocumentController.Recover(document.id(), "{}"), other).getStatusCode().value()).isEqualTo(409);
            String unsent = json.writeValueAsString(new GlossaryDocument.Analysis("Summary", List.of(), List.of(new GlossaryDocument.Candidate("DETAIL", "Revenue", List.of(), "Transaction total", "", List.of(new GlossaryDocument.Citation("C2", "Private appendix must not be quoted."))))));
            assertThat(controller.recover(new GlossaryDocumentController.Recover(document.id(), unsent), request).getBody().toString()).contains("EXACT_SOURCE_QUOTES");
            assertThat(controller.recover(new GlossaryDocumentController.Recover(document.id(), "{"), request).getBody().toString()).contains("JSON_SCHEMA");
            assertThat(controller.recover(new GlossaryDocumentController.Recover(document.id(), "x".repeat(AiAssistant.MAX_RESULT + 1)), request).getStatusCode().value()).isEqualTo(422);
            validResponse();
            var recovered = controller.recover(new GlossaryDocumentController.Recover(document.id(), response), request);
            assertThat(recovered.getStatusCode().value()).isEqualTo(200);
            assertThat(((GlossaryDocument.Analysis) recovered.getBody()).warnings()).anyMatch(w -> w.contains("사용자가 수정"));
            assertThat(calls).isEqualTo(1);
            assertThat(controller.recover(new GlossaryDocumentController.Recover(document.id(), response), request).getStatusCode().value()).isEqualTo(200);
            controller.clear(request);
            assertThat(controller.recover(new GlossaryDocumentController.Recover(document.id(), response), request).getStatusCode().value()).isEqualTo(409);
            var again = (GlossaryDocument.Source) controller.upload(file, request).getBody();
            var next = (AiAssistant.Preview) controller.preview(new GlossaryDocumentController.Prepare(again.id(), List.of("C1")), Locale.ENGLISH, request).getBody();
            assertThat(controller.analyze(new GlossaryDocumentController.Generate(again.id(), next.token(), true), request).getStatusCode().value()).isEqualTo(200);
            assertThat(controller.recover(new GlossaryDocumentController.Recover(again.id(), "{"), request).getStatusCode().value()).isEqualTo(422);
            assertThat(controller.review(new GlossaryDocumentController.Review(again.id(), List.of(0), false), request).getStatusCode().value()).isEqualTo(409);
            assertThat(controller.recover(new GlossaryDocumentController.Recover(again.id(), response), request).getStatusCode().value()).isEqualTo(200);
            assertThat(calls).isEqualTo(2);
        }
    }
    @Test void localVectorIndexRequiresAccessibleModelAndDoesNotCallAi() {
        try (var session = session()) {
            var service = service(); var document = document();
            assertThatThrownBy(() -> service.index(session, document, new VectorSearch.Model("OTHER", "LOCAL_MODEL"))).isInstanceOf(AiAssistant.Failure.class);
            assertThat(embeddings).isZero();
            var index = service.index(session, document, new VectorSearch.Model("APP", "LOCAL_MODEL"));
            assertThat(service.search(session, document, index, "transactions").getFirst().score()).isEqualTo(1);
            assertThat(embeddings).isEqualTo(2); assertThat(calls).isZero();
        }
    }
    @Test void controllerSeparatesLoginSessionsAndClearRevokesPendingAiInput() {
        var controller = new GlossaryDocumentController(new GlossaryDocumentReader(), service(), null, json);
        var request = new MockHttpServletRequest();
        var file = new MockMultipartFile("file", "guide.txt", "text/plain", "Revenue is the sum of transactions.".getBytes(StandardCharsets.UTF_8));
        assertThat(controller.upload(file, request).getStatusCode().value()).isEqualTo(401);
        try (var one = session(); var two = session()) {
            request.getSession().setAttribute(PoolSession.ATTRIBUTE, one);
            var doc = (GlossaryDocument.Source) controller.upload(file, request).getBody();
            var preview = (AiAssistant.Preview) controller.preview(new GlossaryDocumentController.Prepare(doc.id(), List.of("C1")), Locale.ENGLISH, request).getBody();
            var otherRequest = new MockHttpServletRequest();
            otherRequest.getSession().setAttribute(PoolSession.ATTRIBUTE, two);
            String key = GlossaryDocumentController.class.getName();
            otherRequest.getSession().setAttribute(key, request.getSession().getAttribute(key));
            assertThat(controller.search(new GlossaryDocumentController.Search(doc.id(), "Revenue", false), otherRequest).getStatusCode().value()).isEqualTo(409);
            assertThat(controller.clear(request).getStatusCode().value()).isEqualTo(200);
            assertThatThrownBy(() -> service().analyze(one, doc, preview.token(), true)).isInstanceOf(AiAssistant.Failure.class);
            assertThat(controller.search(new GlossaryDocumentController.Search(doc.id(), "Revenue", false), request).getStatusCode().value()).isEqualTo(409);
            assertThat(calls).isZero();
        }
    }
    @Test void multipartHttpAcceptsTextDocxAndPdfAndRejectsOversizedOrInvalidFiles() throws Exception {
        var controller=new GlossaryDocumentController(new GlossaryDocumentReader(),service(),null,json);
        var mvc=org.springframework.test.web.servlet.setup.MockMvcBuilders.standaloneSetup(controller).build();
        try(var one=session()){
            var http=new MockHttpSession();http.setAttribute(PoolSession.ATTRIBUTE,one);
            var docx=new java.io.ByteArrayOutputStream();
            try(var zip=new java.util.zip.ZipOutputStream(docx)){zip.putNextEntry(new java.util.zip.ZipEntry("word/document.xml"));zip.write("<w:document xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\"><w:body><w:p><w:r><w:t>Revenue means transaction total.</w:t></w:r></w:p></w:body></w:document>".getBytes(StandardCharsets.UTF_8));zip.closeEntry();}
            var pdf=new java.io.ByteArrayOutputStream();
            try(var document=new org.apache.pdfbox.pdmodel.PDDocument()){
                var page=new org.apache.pdfbox.pdmodel.PDPage();document.addPage(page);
                try(var stream=new org.apache.pdfbox.pdmodel.PDPageContentStream(document,page)){stream.beginText();stream.setFont(new org.apache.pdfbox.pdmodel.font.PDType1Font(org.apache.pdfbox.pdmodel.font.Standard14Fonts.FontName.HELVETICA),12);stream.newLineAtOffset(50,700);stream.showText("Revenue means transaction total.");stream.endText();}document.save(pdf);
            }
            for(var file:List.of(new MockMultipartFile("file","guide.txt","text/plain","Revenue means transaction total.".getBytes(StandardCharsets.UTF_8)),new MockMultipartFile("file","guide.docx","application/octet-stream",docx.toByteArray()),new MockMultipartFile("file","guide.pdf","application/pdf",pdf.toByteArray()))){
                var result=mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart("/business-glossary/document/upload").file(file).session(http)).andReturn();
                assertThat(result.getResponse().getStatus()).isEqualTo(200);assertThat(result.getResponse().getContentAsString()).contains("Revenue means transaction total.");
            }
            for(var file:List.of(new MockMultipartFile("file","old.doc","application/octet-stream",new byte[]{1,2}),new MockMultipartFile("file","bad.txt","text/plain",new byte[]{(byte)0xff}))){
                assertThat(mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart("/business-glossary/document/upload").file(file).session(http)).andReturn().getResponse().getStatus()).isEqualTo(422);
            }
            assertThat(mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart("/business-glossary/document/upload").file(new MockMultipartFile("file","large.txt","text/plain",new byte[4_000_001])).session(http)).andReturn().getResponse().getStatus()).isEqualTo(413);
            assertThat(calls).isZero();
        }
    }
}
