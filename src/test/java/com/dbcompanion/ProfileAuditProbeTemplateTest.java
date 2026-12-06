package com.dbcompanion;

import com.dbcompanion.common.db.ProfileAuditProbeSql.Run;
import com.dbcompanion.service.ProfileAuditProbeService.Report;
import com.dbcompanion.service.ProfileAuditProbeService.ArchiveStructure;
import com.dbcompanion.service.ProfileAuditProbeService.InstructionAttempt;
import com.dbcompanion.common.db.InstructionAuditProbe;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.thymeleaf.context.Context;
import org.thymeleaf.spring6.SpringTemplateEngine;
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver;
import static org.assertj.core.api.Assertions.assertThat;

class ProfileAuditProbeTemplateTest {
    @Test void rawAuditTextIsEscapedAndPartialWorkIsNotLabeledSuccess() {
        var resolver = new ClassLoaderTemplateResolver();
        resolver.setPrefix("templates/"); resolver.setSuffix(".html"); resolver.setCharacterEncoding("UTF-8");
        var engine = new SpringTemplateEngine(); engine.setTemplateEngineMessageSource(com.dbcompanion.common.i18n.UiMessages.source()); engine.setTemplateResolver(resolver);
        var row = new LinkedHashMap<String, String>(); row.put("SQL_TEXT", "<script>unsafe</script>"); row.put("SQL_BINDS", null);
        var context = new Context(java.util.Locale.KOREAN);
        context.setVariable("result", new Report(new Run("0123456789ABCDEF"), null,
                List.of("ORA-01031: insufficient privileges"), List.of(), List.of(row), List.of("AUDIT POLICY remaining"), false));
        var rendered = engine.process("profile-audit-probe", Set.of("result"), context);
        assertThat(rendered).contains("&lt;script&gt;", "(NULL)", "false", "AUDIT POLICY remaining", "ORA-01031");
        assertThat(rendered).doesNotContain("<script>", "th:text=");
    }
    @Test void archiveReadinessDoesNotClaimACompletedComparison() {
        var resolver = new ClassLoaderTemplateResolver();
        resolver.setPrefix("templates/"); resolver.setSuffix(".html"); resolver.setCharacterEncoding("UTF-8");
        var engine = new SpringTemplateEngine();
        engine.setTemplateEngineMessageSource(com.dbcompanion.common.i18n.UiMessages.source());
        engine.setTemplateResolver(resolver);
        var context = new Context(java.util.Locale.KOREAN);
        context.setVariable("loginUser", "ADMIN");
        for (var state : ArchiveStructure.values()) {
            context.setVariable("archiveStructure", state);
            String rendered = engine.process("profile-audit-probe", Set.of("archive-readiness"), context);
            assertThat(rendered).contains("ADMIN.DBC_AI_HISTORY", "data-state=\"" + state.name() + "\"",
                "data-probe-archive-comparison=\"unverified\"", "진단 ID와 지침 원문")
                .doesNotContain("수집 완료", "보관 성공", "<form");
        }
    }
    @Test void instructionResultsDistinguishActualStateFromMissingAuditText() {
        var resolver = new ClassLoaderTemplateResolver();
        resolver.setPrefix("templates/"); resolver.setSuffix(".html"); resolver.setCharacterEncoding("UTF-8");
        var engine = new SpringTemplateEngine(); engine.setTemplateEngineMessageSource(com.dbcompanion.common.i18n.UiMessages.source()); engine.setTemplateResolver(resolver);
        var input = new InstructionAuditProbe.Input("CLOB_SHORT", InstructionAuditProbe.Transport.CLOB, "<script>한글</script>");
        var context = new Context(java.util.Locale.KOREAN);
        context.setVariable("result", new Report(new Run("0123456789ABCDEF"), null, List.of(), List.of(),
                List.of(), List.of(), true, List.of(new InstructionAttempt(input, input.value(), null))));
        var rendered = engine.process("profile-audit-probe", Set.of("result"), context);
        assertThat(rendered).contains("DB 반영 확인", "감사 본문 대조", "증거 불충분", "이 입력과 연결할 수 있는 감사 행이 없습니다.", "&lt;script&gt;", "추출되지 않음", "UTF-8");
        assertThat(rendered).doesNotContain("<script>");
    }
    @Test void auditComparisonReasonsAppearSeparatelyInEverySupportedLanguage() {
        var resolver = new ClassLoaderTemplateResolver();
        resolver.setPrefix("templates/"); resolver.setSuffix(".html"); resolver.setCharacterEncoding("UTF-8");
        var engine = new SpringTemplateEngine();
        engine.setTemplateEngineMessageSource(com.dbcompanion.common.i18n.UiMessages.source());
        engine.setTemplateResolver(resolver);
        var run = new Run("0123456789ABCDEF");
        var inputs = InstructionAuditProbe.inputs();
        var literal = inputs.get(0);
        var varchar = inputs.get(1);
        var shortClob = inputs.get(2);
        var longClob = inputs.get(3);
        var different = new InstructionAuditProbe.Input("DIFFERENT", InstructionAuditProbe.Transport.VARCHAR2, "abc");
        var sql = (java.util.function.Function<InstructionAuditProbe.Input, String>) input ->
            InstructionAuditProbe.sql(run, "C##CLOUD$SERVICE", input).replace(" := ?;", " := :1 ;") + "\0";
        var rows = List.of(Map.of("SQL_TEXT", sql.apply(literal)),
            Map.of("SQL_TEXT", sql.apply(varchar), "SQL_BINDS", " #1(1858):" + varchar.value().substring(0, 1858)),
            Map.of("SQL_TEXT", sql.apply(shortClob), "SQL_BINDS", " #1(39):" + shortClob.value()),
            Map.of("SQL_TEXT", sql.apply(longClob), "SQL_BINDS", " #1(41618):" + longClob.value().substring(0, 1863)),
            Map.of("SQL_TEXT", sql.apply(different), "SQL_BINDS", "#1(3):abd"));
        var report = new Report(run, null, List.of(), List.of(), rows, List.of(), true,
            java.util.stream.Stream.concat(inputs.stream(), java.util.stream.Stream.of(different))
                .map(input -> new InstructionAttempt(input, input.value(), null)).toList());
        for (var locale : List.of(Locale.KOREAN, Locale.ENGLISH, Locale.SIMPLIFIED_CHINESE, Locale.JAPANESE)) {
            var context = new Context(locale, Map.of("result", report));
            var rendered = engine.process("profile-audit-probe", Set.of("result"), context);
            assertThat(rendered).contains("data-audit-comparison=\"MATCH\"",
                "data-audit-comparison=\"MISMATCH\"",
                "data-audit-comparison=\"INSUFFICIENT\" data-audit-gap=\"PREFIX_ONLY\"",
                "data-audit-comparison=\"INSUFFICIENT\" data-audit-gap=\"BODY_UNAVAILABLE\"")
                .doesNotContain("??auditProbe.", "data-audit-gap=\"NO_MATCHING_ROW\"");
        }
    }

}
