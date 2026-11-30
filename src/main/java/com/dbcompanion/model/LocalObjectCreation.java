package com.dbcompanion.model;

import com.dbcompanion.common.db.ProfileHistorySql;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** A five-minute plan contains public input only. Credential secrets arrive only at apply. */
public final class LocalObjectCreation {
    private LocalObjectCreation() {}
    public enum Kind { CREDENTIAL, OCI_CREDENTIAL, VECTOR_TOKEN, VECTOR_OCI, RP_DATABASE, RP_USER, FUNCTION }
    public record Input(String schema,Kind kind,String name,String username,String body,String userOcid,String tenancyOcid,String fingerprint,String compartmentOcid) {
        public Input(String schema,Kind kind,String name,String username,String body,String userOcid,String tenancyOcid,String fingerprint){this(schema,kind,name,username,body,userOcid,tenancyOcid,fingerprint,null);}
        public Input(String schema,Kind kind,String name,String username,String body){this(schema,kind,name,username,body,null,null,null,null);}
        @com.fasterxml.jackson.annotation.JsonAnySetter public void reject(String key,Object value){throw new IllegalArgumentException("Unknown field");}
    }
    public record Apply(String token,boolean consent,String secret) {
        @Override public String toString(){return "Apply[secret=REDACTED]";}
        @com.fasterxml.jackson.annotation.JsonAnySetter public void reject(String key,Object value){throw new IllegalArgumentException("Unknown field");}
    }
    public record Plan(String token,Input input,String sql,Instant expires,Long targetUserId) {
        public Plan(String token,Input input,String sql,Instant expires){this(token,input,sql,expires,null);}
    }
    public record Result(String name,String status,boolean verified,List<String> errors) {}
    public static boolean vectorCredential(Kind kind){return kind==Kind.VECTOR_TOKEN||kind==Kind.VECTOR_OCI;}
    public static boolean signing(Kind kind){return kind==Kind.OCI_CREDENTIAL||kind==Kind.VECTOR_OCI;}
    public static boolean credential(Kind kind){return kind==Kind.CREDENTIAL||kind==Kind.OCI_CREDENTIAL||vectorCredential(kind);}
    public static boolean principal(Kind kind){return kind==Kind.RP_DATABASE||kind==Kind.RP_USER;}
    public static void validate(Input in){
        if(in==null||in.kind()==null)throw new IllegalArgumentException("Object kind required");
        AiCreation.name(in.schema());AiCreation.name(in.name());
        if(signing(in.kind())){
            if(in.userOcid()==null||!in.userOcid().matches("ocid1\\.user\\.[A-Za-z0-9._-]{1,240}")||in.tenancyOcid()==null||!in.tenancyOcid().matches("ocid1\\.tenancy\\.[A-Za-z0-9._-]{1,240}")||in.fingerprint()==null||!in.fingerprint().matches("(?i)[0-9a-f]{2}(:[0-9a-f]{2}){15}"))throw new IllegalArgumentException("OCI identity and fingerprint required");
            if(in.username()!=null&&!in.username().isEmpty()||in.body()!=null&&!in.body().isEmpty())throw new IllegalArgumentException("OCI credential code is fixed");
            if(in.kind()==Kind.VECTOR_OCI&&(in.compartmentOcid()==null||!in.compartmentOcid().matches("ocid1\\.compartment\\.[A-Za-z0-9._-]{1,240}")&&!in.compartmentOcid().matches("ocid1\\.tenancy\\.[A-Za-z0-9._-]{1,240}")))throw new IllegalArgumentException("Vector OCI compartment OCID required");
        }else if(in.kind()==Kind.VECTOR_TOKEN){
            if(in.username()!=null&&!in.username().isEmpty()||in.body()!=null&&!in.body().isEmpty())throw new IllegalArgumentException("Vector token code is fixed");
        }else if(in.kind()==Kind.CREDENTIAL){
            AiCreation.text(in.username(),1024);
            if(in.username().isBlank()||in.body()!=null&&!in.body().isEmpty())throw new IllegalArgumentException("Username required; credential code is fixed");
            if("OCI$RESOURCE_PRINCIPAL".equals(in.name()))throw new IllegalArgumentException("Use Resource Principal setup");
        }else if(principal(in.kind())){
            if(!"OCI$RESOURCE_PRINCIPAL".equals(in.name())||in.body()!=null&&!in.body().isEmpty())throw new IllegalArgumentException("Resource Principal name and code are fixed");
            AiCreation.name(in.username());
            if(in.kind()==Kind.RP_DATABASE&&!"ADMIN".equals(in.username())||in.kind()==Kind.RP_USER&&java.util.Set.of("SYS","SYSTEM","PUBLIC","ADMIN","GUEST","ANONYMOUS").contains(in.username()))throw new IllegalArgumentException("Invalid target user");
        }else{
            AiCreation.text(in.body(),60000);
            if(in.body().isBlank()||in.body().lines().anyMatch(s->s.trim().equals("/")))throw new IllegalArgumentException("Function body required; omit SQL client slash separators");
            if(in.username()!=null&&!in.username().isEmpty())throw new IllegalArgumentException("Function has no credential username");
        }
        if(!signing(in.kind())&&(in.userOcid()!=null||in.tenancyOcid()!=null||in.fingerprint()!=null))throw new IllegalArgumentException("Unexpected signing fields");
        if(in.kind()!=Kind.VECTOR_OCI&&in.compartmentOcid()!=null)throw new IllegalArgumentException("Unexpected compartment");
        if(credential(in.kind())&&"OCI$RESOURCE_PRINCIPAL".equals(in.name()))throw new IllegalArgumentException("Use Resource Principal setup");
    }
    public static String functionSql(Input in){
        validate(in);
        if(in.kind()!=Kind.FUNCTION)throw new IllegalArgumentException("Function required");
        return "CREATE FUNCTION "+ProfileHistorySql.object(in.schema(),in.name())+"(p_input CLOB)\nRETURN CLOB AUTHID CURRENT_USER IS\n"+in.body();
    }
    public static Plan plan(Input in,String sql){return new Plan(UUID.randomUUID().toString(),in,sql,Instant.now().plusSeconds(300));}
    public static String secret(Kind kind,String value){
        AiCreation.text(value,4000);
        if(value.isBlank())throw new IllegalArgumentException("Credential secret required");
        if(!signing(kind))return value;
        if(value.contains("ENCRYPTED")||value.contains("Proc-Type:"))throw new IllegalArgumentException("Encrypted keys are unsupported");
        String key=value.replaceAll("-----(?:BEGIN|END) (?:RSA )?PRIVATE KEY-----","").replaceAll("\\s","");
        if(key.length()<100||!key.matches("[A-Za-z0-9+/]+={0,2}"))throw new IllegalArgumentException("Invalid signing key");
        java.util.Base64.getDecoder().decode(key);
        return key;
    }
    public static void require(Plan plan,Apply apply,String login,String selected){
        if(plan==null||!apply.consent()||!plan.token().equals(apply.token())||!Instant.now().isBefore(plan.expires()))throw new IllegalArgumentException("Preview expired or confirmation missing");
        AiCreation.scope(login,selected,plan.input().schema());
        if(credential(plan.input().kind()))secret(plan.input().kind(),apply.secret());
        else if(apply.secret()!=null&&!apply.secret().isEmpty())throw new IllegalArgumentException("Function does not accept credentials");
    }
}
