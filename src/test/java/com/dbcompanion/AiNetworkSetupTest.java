package com.dbcompanion;

import com.dbcompanion.common.db.*;
import com.dbcompanion.controller.AiNetworkSetupController;
import com.dbcompanion.model.*;
import com.dbcompanion.service.AiNetworkSetupService;
import com.dbcompanion.service.AiNetworkSetupService.*;
import com.zaxxer.hikari.HikariDataSource;
import java.lang.reflect.InvocationHandler;
import java.lang.reflect.Proxy;
import java.sql.CallableStatement;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import static org.assertj.core.api.Assertions.*;

class AiNetworkSetupTest {
    @Test void customDomainsAreCanonicalExactHostsAndRejectUrlsWildcardsAndSql(){
        var input=new Input("APP_TEST","CUSTOM"," LLM.Example.com. ");
        assertThat(AiNetworkSetupService.host(input)).isEqualTo("llm.example.com");
        assertThat(AiNetworkSetupService.sql(input)).contains("host => 'llm.example.com'","principal_name => 'APP_TEST'").doesNotContain("*","lower_port");
        for(String host:List.of("","*","*.example.com","https://llm.example.com","llm.example.com/v1","llm.example.com:8443","user@llm.example.com","example.com?x=1","127.0.0.1","::1","localhost","bad..example","-bad.example","bad_.example","x'.example","bad\n.example","a".repeat(64)+".example"))
            assertThatThrownBy(()->AiNetworkSetupService.host(new Input("APP_TEST","CUSTOM",host))).isInstanceOf(AiAssistant.Failure.class);
        assertThat(AiNetworkSetupService.host(new Input("APP_TEST","CUSTOM","모델.example"))).startsWith("xn--").endsWith(".example");
        assertThat(AiNetworkSetupService.host(new Input("APP_TEST","OPENAI","ignored.example"))).isEqualTo("api.openai.com");
    }
    PoolSession session(String name){var s=new PoolSession(new HikariDataSource(),"LOW",()->{});s.initialize(new DatabaseSession(new DatabaseInfo(name,name,"LOW","DB"),List.of(name)));return s;}
    @Test void fixedExactHostsAndPrincipalsRejectInjectionAndBroadAccess(){
        assertThat(AiNetworkSetupService.sql(new Input("ADMIN","OPENAI"))).contains("'api.openai.com'","XS$NAME_LIST('http')","principal_name => 'ADMIN'").doesNotContain("connect","*","REMOVE","CREATE_ACL");
        for(String name:List.of("SYS","SYSTEM","PUBLIC","A'B","A.B","A;X"))assertThatThrownBy(()->AiNetworkSetupService.sql(new Input(name,"OPENAI"))).isInstanceOf(AiAssistant.Failure.class);
        for(String provider:List.of("*","api.openai.com","OPENAI'","OCI","http://localhost"))assertThatThrownBy(()->AiNetworkSetupService.sql(new Input("APP_TEST",provider))).isInstanceOf(AiAssistant.Failure.class);
    }
    @Test void deniesTimedInvertedAndPortRestrictedEntriesDoNotCountAsTheRequestedGrant(){
        assertThat(AiNetworkSetupService.directGrant(List.of(new Ace(null,null,1,"GRANT","NO","DATABASE USER","HTTP",null,null)))).isTrue();
        assertThat(AiNetworkSetupService.directGrant(List.of(new Ace(null,null,1,"GRANT","NO","DATABASE","HTTP",null,null)))).isTrue();
        for(var ace:List.of(new Ace(null,null,1,"DENY","NO","DATABASE USER","http",null,null),new Ace(null,null,1,"GRANT","YES","DATABASE USER","http",null,null),new Ace(443,443,1,"GRANT","NO","DATABASE USER","http",null,null),new Ace(null,null,1,"GRANT","NO","DATABASE USER","connect",null,null),new Ace(null,null,1,"GRANT","NO","DATABASE USER","http",null,"2020-01-01"),new Ace(null,null,1,"GRANT","NO","DATABASE ROLE","http",null,null),new Ace(null,null,1,"GRANT","NO","DB","http",null,null)))assertThat(AiNetworkSetupService.directGrant(List.of(ace))).isFalse();
    }
    @Test void nonAdminAndOtherSelectedSchemaFailBeforeConnecting(){
        try(var s=session("APP_TEST");var admin=session("ADMIN")){
            assertThatThrownBy(()->new AiNetworkSetupService().status(s,new Input("ADMIN","OPENAI"))).isInstanceOf(AiAssistant.Failure.class);
            admin.metadata().refreshSchemas(List.of("ADMIN","APP_TEST"));admin.metadata().selectSchema("APP_TEST");
            assertThatThrownBy(()->new AiNetworkSetupService().status(admin,new Input("ADMIN","OPENAI"))).isInstanceOf(AiAssistant.Failure.class);
        }
    }
    @Test void previewConsentSessionExpiryAndOneShotApplyAreEnforced(){
        int[] writes={0};boolean[] fail={false};Instant[] expires={Instant.now().plusSeconds(60)};
        var service=new AiNetworkSetupService(){
            @Override public Plan preview(PoolSession s,Input in){return new Plan("token",in,new State(in.name(),"api.openai.com",1,List.of(),false),sql(in),expires[0]);}
            @Override public Result apply(PoolSession s,Plan p){writes[0]++;if(fail[0])throw new IllegalStateException("uncertain");return new Result("VERIFIED",p.before());}
        };
        var c=new AiNetworkSetupController(service);var r=new MockHttpServletRequest();var input=new Input("ADMIN","OPENAI");var apply=new AiNetworkSetupController.Apply("token",true);
        try(var s=session("ADMIN");var other=session("ADMIN");var user=session("APP_TEST")){
            r.getSession().setAttribute(PoolSession.ATTRIBUTE,user);assertThat(c.preview(input,r).getStatusCode().value()).isEqualTo(403);
            r.getSession().setAttribute(PoolSession.ATTRIBUTE,s);c.preview(input,r);
            assertThat(c.apply(new AiNetworkSetupController.Apply("token",false),r).getStatusCode().value()).isEqualTo(409);
            assertThat(c.apply(apply,r).getStatusCode().value()).isEqualTo(200);
            assertThat(c.apply(apply,r).getStatusCode().value()).isEqualTo(409);assertThat(writes[0]).isEqualTo(1);
            c.preview(input,r);fail[0]=true;assertThat(c.apply(apply,r).getStatusCode().value()).isEqualTo(503);assertThat(c.apply(apply,r).getStatusCode().value()).isEqualTo(409);assertThat(writes[0]).isEqualTo(2);
            expires[0]=Instant.EPOCH;c.preview(input,r);assertThat(c.apply(apply,r).getStatusCode().value()).isEqualTo(409);assertThat(writes[0]).isEqualTo(2);
            expires[0]=Instant.now().plusSeconds(60);c.preview(input,r);r.getSession().setAttribute(PoolSession.ATTRIBUTE,other);assertThat(c.apply(apply,r).getStatusCode().value()).isEqualTo(409);assertThat(writes[0]).isEqualTo(2);
        }
    }
    @Test void applyStartsATransactionBeforeWritingAndReadsTheCommittedAce() throws Exception {
        var steps=new ArrayList<String>();
        var input=new Input("QC_READER","CUSTOM","qc-network-test.invalid");
        var jdbc=new AclJdbc(steps);
        var pool=new HikariDataSource(){
            @Override public Connection getConnection(){return jdbc.connection();}
        };
        var before=new State(input.name(),input.customHost(),123,List.of(),false);
        var plan=new Plan("test-preview",input,before,AiNetworkSetupService.sql(input),Instant.now().plusSeconds(30));
        try(var admin=new PoolSession(pool,"LOW",()->{})){
            admin.initialize(new DatabaseSession(new DatabaseInfo("ADMIN","ADMIN","LOW","DB"),List.of("ADMIN")));
            var service=new AiNetworkSetupService();
            assertThat(service.apply(admin,plan).state().directGrant()).isTrue();
            assertThat(steps).containsExactly("read ACL","begin","host "+input.customHost(),"user "+input.name(),"append","commit","read ACL");
            steps.clear();
            jdbc.committed=false;
            jdbc.rejectWrite=true;
            assertThatThrownBy(()->service.apply(admin,plan)).isInstanceOf(AiAssistant.Failure.class);
            assertThat(steps).containsExactly("read ACL","begin","host "+input.customHost(),"user "+input.name(),"append","rollback");
        }
    }
    private static final class AclJdbc {
        final List<String> steps;
        boolean committed, rejectWrite, transaction;
        AclJdbc(List<String> steps){this.steps=steps;}
        Connection connection() {
            transaction=false;
            return proxy(Connection.class,(p,m,args)->switch(m.getName()){
                case "prepareStatement" -> ((String)args[0]).startsWith("SELECT USER_ID")
                    ? rows(proxy(ResultSet.class,(result,field,values)->switch(field.getName()){
                        case "next" -> true;
                        case "getLong" -> 123L;
                        default -> null;
                    }))
                    : aclRows();
                case "setAutoCommit" -> {transaction=!(boolean)args[0];steps.add("begin");yield null;}
                case "prepareCall" -> grant();
                case "commit" -> {
                    if(!transaction)throw new SQLException("Commit with auto-commit enabled","99999",17273);
                    steps.add("commit");committed=true;yield null;
                }
                case "rollback" -> {steps.add("rollback");yield null;}
                default -> null;
            });
        }
        private PreparedStatement aclRows(){
            steps.add("read ACL");
            boolean[] first={committed};
            return rows(proxy(ResultSet.class,(p,m,args)->switch(m.getName()){
                case "next" -> {boolean value=first[0];first[0]=false;yield value;}
                case "getInt" -> 1;
                case "getString" -> switch((int)args[0]){
                    case 4 -> "GRANT";
                    case 5 -> "NO";
                    case 6 -> "DATABASE USER";
                    case 7 -> "http";
                    default -> null;
                };
                default -> null;
            }));
        }
        private CallableStatement grant(){
            return proxy(CallableStatement.class,(p,m,args)->switch(m.getName()){
                case "setString" -> {steps.add(((int)args[0]==1?"host ":"user ")+args[1]);yield null;}
                case "execute" -> {
                    steps.add("append");
                    if(rejectWrite)throw new SQLException("Synthetic write failure");
                    yield false;
                }
                default -> null;
            });
        }
        private static PreparedStatement rows(ResultSet result){
            return proxy(PreparedStatement.class,(p,m,args)->m.getName().equals("executeQuery")?result:null);
        }
        private static <T>T proxy(Class<T> type,InvocationHandler handler){
            return type.cast(Proxy.newProxyInstance(type.getClassLoader(),new Class<?>[]{type},handler));
        }
    }
    @Test void aclErrorExplainsAdminRemedyWithoutClaimingAuthenticationFailed(){
        var s=AiErrorExplanation.explain("AI request",new java.sql.SQLException("ORA-24247: Network access denied"));
        assertThat(s.display()).contains("/db/accounts#ai-network").doesNotContain("invalid API key");
    }
}
