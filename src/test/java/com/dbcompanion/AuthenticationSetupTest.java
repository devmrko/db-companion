package com.dbcompanion;

import com.dbcompanion.common.db.*;
import com.dbcompanion.controller.LocalObjectCreationController;
import com.dbcompanion.model.*;
import com.dbcompanion.model.LocalObjectCreation.*;
import com.dbcompanion.service.LocalObjectCreationService;
import com.dbcompanion.service.AccountSetupService;
import com.zaxxer.hikari.HikariDataSource;
import java.lang.reflect.*;
import java.sql.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import static org.assertj.core.api.Assertions.*;

/** Synthetic JDBC contract tests, not a live Oracle or IAM verification. */
class AuthenticationSetupTest {
    static final String KEY="A".repeat(128),FP="aa:".repeat(15)+"aa";
    Input signing(){return new Input("APP_TEST",Kind.OCI_CREDENTIAL,"GENAI_CRED","","","ocid1.user.oc1..demo","ocid1.tenancy.oc1..demo",FP);}
    Input principal(Kind kind){return new Input("ADMIN",kind,"OCI$RESOURCE_PRINCIPAL",kind==Kind.RP_DATABASE?"ADMIN":"APP_TEST","");}
    PoolSession session(String name){var s=new PoolSession(new HikariDataSource(),"LOW",()->{});s.initialize(new DatabaseSession(new DatabaseInfo(name,name,"LOW","DEMO"),List.of(name)));return s;}
    @Test void signingInputsAndPrivateKeysAreValidatedWithoutLeakingSecretsIntoPlans(){
        LocalObjectCreation.validate(signing());
        String armored=String.format("-----%s RSA PRIVATE KEY-----%n%s%n-----%s RSA PRIVATE KEY-----","BEGIN",KEY,"END");
        assertThat(LocalObjectCreation.secret(Kind.OCI_CREDENTIAL,armored)).isEqualTo(KEY);
        for(String value:List.of("ENCRYPTED "+KEY,"invalid-key",KEY+"%"))assertThatThrownBy(()->LocalObjectCreation.secret(Kind.OCI_CREDENTIAL,value)).isInstanceOf(RuntimeException.class);
        assertThatThrownBy(()->LocalObjectCreation.validate(new Input("APP_TEST",Kind.OCI_CREDENTIAL,"GENAI","","","bad","bad",FP))).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(()->LocalObjectCreation.validate(new Input("APP_TEST",Kind.CREDENTIAL,"OCI$RESOURCE_PRINCIPAL","u",""))).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(()->LocalObjectCreation.validate(new Input("ADMIN",Kind.RP_USER,"OCI$RESOURCE_PRINCIPAL","SYS",""))).isInstanceOf(IllegalArgumentException.class);
    }
    @Test void signingPreviewHasNoSecretAndApplyUsesTheSigningOverloadAndReadback(){
        var f=new Jdbc();var service=new LocalObjectCreationService(f.source);
        try(var s=session("APP_TEST")){
            var plan=service.preview(s,signing());
            assertThat(f.writes).isZero();assertThat(plan.sql()).contains("user_ocid => :user_ocid","private_key => :secret").doesNotContain(KEY);
            var result=service.create(s,plan,KEY);
            assertThat(result.verified()).isTrue();assertThat(f.lastSql).contains("user_ocid=>?","tenancy_ocid=>?","private_key=>?","fingerprint=>?").doesNotContain(KEY);
            assertThat(f.lastBinds).containsEntry(1,"GENAI_CRED").containsEntry(2,signing().userOcid()).containsEntry(3,signing().tenancyOcid()).containsEntry(4,KEY).containsEntry(5,FP);
        }
    }
    @Test void vectorCredentialsUseTheVectorApiAndKeepTokenOrPrivateKeyOutOfPreview(){
        for(var in:List.of(new Input("APP_TEST",Kind.VECTOR_TOKEN,"VECTOR_TOKEN_1","",""),
                new Input("APP_TEST",Kind.VECTOR_OCI,"VECTOR_OCI_1","","","ocid1.user.oc1..demo","ocid1.tenancy.oc1..demo",FP,"ocid1.compartment.oc1..demo"))){
            var f=new Jdbc();var service=new LocalObjectCreationService(f.source);
            try(var s=session("APP_TEST")){
                var plan=service.preview(s,in);assertThat(f.writes).isZero();assertThat(plan.sql()).contains("SYS.DBMS_VECTOR.CREATE_CREDENTIAL",":secret").doesNotContain(KEY,"DBMS_CLOUD");
                assertThat(service.create(s,plan,KEY).verified()).isTrue();assertThat(f.lastSql).isEqualTo("BEGIN SYS.DBMS_VECTOR.CREATE_CREDENTIAL(?, JSON(?)); END;");
                var params=tools.jackson.databind.json.JsonMapper.builder().build().readTree(f.lastBinds.get(2));
                if(in.kind()==Kind.VECTOR_OCI){assertThat(params.path("compartment_ocid").asString()).isEqualTo(in.compartmentOcid());assertThat(params.path("private_key").asString()).isEqualTo(KEY);assertThat(params.has("access_token")).isFalse();}
                else{assertThat(params.path("access_token").asString()).isEqualTo(KEY);assertThat(params.has("username")).isFalse();}
                assertThat(plan.toString()).doesNotContain(KEY);assertThat(f.lastSql).doesNotContain(KEY);
            }
        }
    }
    @Test void vectorOciNeedsACompartmentAndCannotOverwriteTheResourcePrincipal(){
        assertThatThrownBy(()->LocalObjectCreation.validate(new Input("APP_TEST",Kind.VECTOR_OCI,"VECTOR_OCI_1","","","ocid1.user.oc1..demo","ocid1.tenancy.oc1..demo",FP,null))).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(()->LocalObjectCreation.validate(new Input("APP_TEST",Kind.VECTOR_TOKEN,"OCI$RESOURCE_PRINCIPAL","",""))).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(()->LocalObjectCreation.validate(new Input("APP_TEST",Kind.VECTOR_TOKEN,"VECTOR_TOKEN_1","","",null,null,null,"ocid1.compartment.oc1..demo"))).isInstanceOf(IllegalArgumentException.class);
        assertThat(AccountSetupService.privilegeSql("APP_TEST","VECTOR_CREDENTIAL")).containsExactly("GRANT CREATE CREDENTIAL TO \"APP_TEST\"");
    }
    @Test void principalSetupRequiresAdminBeforeConnectingAndHasNoSecret(){
        var f=new Jdbc();var service=new LocalObjectCreationService(f.source);
        try(var s=session("APP_TEST")){
            assertThatThrownBy(()->service.preview(s,new Input("APP_TEST",Kind.RP_DATABASE,"OCI$RESOURCE_PRINCIPAL","ADMIN",""))).isInstanceOf(RuntimeException.class);
            assertThat(f.connections).isZero();
        }
        try(var s=session("ADMIN")){
            var plan=service.preview(s,principal(Kind.RP_DATABASE));assertThat(f.writes).isZero();
            LocalObjectCreation.require(plan,new Apply(plan.token(),true,""),"ADMIN","ADMIN");
            assertThatThrownBy(()->LocalObjectCreation.require(plan,new Apply(plan.token(),true,"unexpected"),"ADMIN","ADMIN")).isInstanceOf(IllegalArgumentException.class);
            assertThat(service.create(s,plan,"").verified()).isTrue();
            assertThat(f.lastSql).contains("ENABLE_RESOURCE_PRINCIPAL()").doesNotContain("CREATE_CREDENTIAL","grant_option");
        }
    }
    @Test void userGrantRequiresEnabledDatabaseBindsExistingIdentityAndDoesNotDelegate(){
        var f=new Jdbc();var service=new LocalObjectCreationService(f.source);
        try(var s=session("ADMIN")){
            assertThatThrownBy(()->service.preview(s,principal(Kind.RP_USER))).isInstanceOf(RuntimeException.class);assertThat(f.writes).isZero();
            f.enabled=true;var plan=service.preview(s,principal(Kind.RP_USER));f.userId=43;
            assertThatThrownBy(()->service.create(s,plan,"")).isInstanceOf(RuntimeException.class);assertThat(f.writes).isZero();
            f.userId=42;assertThat(service.create(s,plan,"").verified()).isTrue();
            assertThat(f.lastSql).contains("username=>?").doesNotContain("grant_option");assertThat(f.lastBinds).containsEntry(1,"APP_TEST");
        }
    }
    @Test void consumedPlansCannotRetryOnFailureOrSucceedWithWrongConsent(){
        var f=new Jdbc();var c=new LocalObjectCreationController(new LocalObjectCreationService(f.source));var r=new MockHttpServletRequest();
        try(var s=session("APP_TEST")){
            r.getSession().setAttribute(PoolSession.ATTRIBUTE,s);
            var plan=(Plan)c.preview(signing(),r).getBody();
            assertThatThrownBy(()->c.apply(new Apply(plan.token(),false,KEY),r)).isInstanceOf(RuntimeException.class);assertThat(f.writes).isZero();
            f.fail=true;assertThatThrownBy(()->c.apply(new Apply(plan.token(),true,KEY),r)).satisfies(ex->{assertThat(ex.toString()).doesNotContain(KEY);});
            assertThatThrownBy(()->c.apply(new Apply(plan.token(),true,KEY),r)).isInstanceOf(RuntimeException.class);assertThat(f.writes).isEqualTo(1);
        }
    }
    static class Jdbc {
        int connections,writes;long userId=42;boolean enabled,granted,created,fail;
        String lastSql;Map<Integer,String> lastBinds;
        SessionDataSource source=new SessionDataSource(){@Override public Connection getConnection(){connections++;return proxy(Connection.class,(p,m,a)->switch(m.getName()){
            case "prepareStatement"->statement((String)a[0],false);case "prepareCall"->statement((String)a[0],true);default->zero(m.getReturnType());
        });}};
        Object statement(String sql,boolean call){
            var binds=new HashMap<Integer,String>();
            Class<?> type=call?CallableStatement.class:PreparedStatement.class;
            return proxy(type,(p,m,a)->switch(m.getName()){
                case "setString"->{binds.put((Integer)a[0],(String)a[1]);yield null;}
                case "executeQuery"->rows(sql,binds);
                case "execute"->{writes++;lastSql=sql;lastBinds=new HashMap<>(binds);if(fail)throw new SQLException("private "+KEY,"42000",20000);if(sql.contains("username=>?"))granted=true;else if(sql.contains("ENABLE_RESOURCE_PRINCIPAL"))enabled=true;else created=true;yield false;}
                default->zero(m.getReturnType());
            });
        }
        ResultSet rows(String sql,Map<Integer,String> binds){
            Object[] row=sql.contains("ALL_SYNONYMS")?new Object[]{"C##CLOUD$SERVICE",binds.get(1)}:sql.contains("DBA_USERS")?new Object[]{userId}:new Object[]{sql.contains("USER_CREDENTIALS")?(created?1:0):sql.contains("DBA_CREDENTIALS")?(enabled?1:0):sql.contains("DBA_TAB_PRIVS")?(granted?1:0):0};
            boolean[] next={true};return proxy(ResultSet.class,(p,m,a)->switch(m.getName()){
                case "next"->{boolean v=next[0];next[0]=false;yield v;}case "getString"->String.valueOf(row[(Integer)a[0]-1]);case "getInt"->((Number)row[(Integer)a[0]-1]).intValue();case "getLong"->((Number)row[(Integer)a[0]-1]).longValue();default->zero(m.getReturnType());
            });
        }
    }
    @SuppressWarnings("unchecked") static <T>T proxy(Class<T> type,InvocationHandler handler){return (T)Proxy.newProxyInstance(type.getClassLoader(),new Class<?>[]{type},handler);}
    static Object zero(Class<?> type){if(type==boolean.class)return false;if(type==int.class)return 0;if(type==long.class)return 0L;return null;}
}
