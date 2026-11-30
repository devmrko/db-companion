package com.dbcompanion;

import com.dbcompanion.common.i18n.UiMessages;
import com.dbcompanion.model.DatabaseInfo;
import java.nio.file.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.security.web.csrf.DefaultCsrfToken;
import org.thymeleaf.context.Context;
import org.thymeleaf.linkbuilder.StandardLinkBuilder;
import org.thymeleaf.context.IExpressionContext;
import org.thymeleaf.spring6.SpringTemplateEngine;
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver;
import static org.assertj.core.api.Assertions.*;

class AuthenticationSetupTemplateTest {
    @Test void renderAuthenticationChoicesAndRoleGuidanceInEveryLanguage() throws Exception {
        var resolver=new ClassLoaderTemplateResolver();resolver.setPrefix("templates/");resolver.setSuffix(".html");resolver.setCharacterEncoding("UTF-8");
        var engine=new SpringTemplateEngine();engine.setTemplateResolver(resolver);engine.setTemplateEngineMessageSource(UiMessages.source());
        engine.setLinkBuilder(new StandardLinkBuilder(){@Override protected String computeContextPath(IExpressionContext c,String b,Map<String,Object> p){return "";}});
        for(var locale:List.of(Locale.KOREAN,Locale.ENGLISH,Locale.SIMPLIFIED_CHINESE,Locale.JAPANESE))for(String user:List.of("ADMIN","APP_TEST")){
            var context=new Context(locale);context.setVariable("kind","CREDENTIAL");context.setVariable("selectedSchema",user);context.setVariable("info",new DatabaseInfo(user,user,"LOW","DEMO"));context.setVariable("_csrf",new DefaultCsrfToken("X-CSRF-TOKEN","_csrf","synthetic-token"));
            var html=engine.process("fragments/local-object-creation",Set.of("editor"),context);
            var actions=engine.process("credentials",Set.of("credentialActions"),context);
            assertThat(actions).contains("data-credential-create-open","aria-controls=\"credential-create\"","app-btn-primary").doesNotContain(" hidden"," disabled");
            assertThat(html).contains("OCI_CREDENTIAL","VECTOR_OCI","VECTOR_TOKEN","data-lc-compartment","RP_DATABASE","RP_USER","data-lc-user-ocid","data-lc-secret-fields","data-lc-iam-code","data-admin=\""+user.equals("ADMIN")+"\"").doesNotContain("??authSetup", "th:");
            String output=System.getProperty("ui.auth.fixture");
            if(output!=null&&locale.equals(Locale.KOREAN)){Path target=Path.of(output,user+".html");Files.createDirectories(target.getParent());Files.writeString(target,actions+html);}
        }
    }
}
