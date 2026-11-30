package com.dbcompanion;

import com.dbcompanion.common.i18n.UiMessages;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.security.web.csrf.DefaultCsrfToken;
import org.thymeleaf.context.Context;
import org.thymeleaf.context.IExpressionContext;
import org.thymeleaf.linkbuilder.StandardLinkBuilder;
import org.thymeleaf.spring6.SpringTemplateEngine;
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver;
import static org.assertj.core.api.Assertions.assertThat;

class AiCreationHistoryHelpTemplateTest {
    private String render(Locale locale, String schema) {
        var resolver=new ClassLoaderTemplateResolver();
        resolver.setPrefix("templates/");resolver.setSuffix(".html");resolver.setCharacterEncoding("UTF-8");
        var engine=new SpringTemplateEngine();engine.setTemplateResolver(resolver);
        engine.setTemplateEngineMessageSource(UiMessages.source());
        engine.setLinkBuilder(new StandardLinkBuilder(){
            @Override protected String computeContextPath(IExpressionContext context,String base,Map<String,Object> parameters){return "";}
        });
        var context=new Context(locale);context.setVariable("selectedSchema",schema);
        context.setVariable("_csrf",new DefaultCsrfToken("X-CSRF-TOKEN","_csrf","synthetic-render-only"));
        return engine.process("fragments/ai-creation",Set.of("dialog"),context);
    }
    @Test void sharedHelpExplainsPurposeTargetSetupPrivilegesAndEffectsWithoutExecutingAnything() throws Exception {
        String html=render(Locale.KOREAN,"DEMO_USER");
        assertThat(html).contains("app-inline-help","app-dds-help","DBC_AI_HISTORY","DEMO_USER",
                "설정 방법","CREATE TABLE","자동 커밋","입력란이 활성화","/db/accounts","이력 저장 테이블 생성")
                .doesNotContain("th:","공통 이력 준비가 필요합니다.");
        String fixture=System.getProperty("ui.help.fixture");
        if(fixture!=null){var file=Path.of(fixture);Files.createDirectories(file.getParent());Files.writeString(file,html);}
    }
    @Test void allSupportedLocalesRenderHelpAndSchemaIsEscaped() {
        for(var locale:java.util.List.of(Locale.KOREAN,Locale.ENGLISH,Locale.JAPANESE,Locale.SIMPLIFIED_CHINESE)){
            assertThat(render(locale,"<img src=x onerror=alert(1)>"))
                    .contains("DBC_AI_HISTORY","CREATE TABLE","&lt;img")
                    .doesNotContain("<img src=x","??creation.","th:");
        }
    }
}
