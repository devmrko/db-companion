package com.dbcompanion.common;

import java.util.regex.Pattern;
import tools.jackson.databind.JsonNode;

/** Check explicit credential material without treating a profile's credential_name as a secret. */
public final class DiagnosticSecrets {
    private DiagnosticSecrets() {}
    private static final String FIELD="(?:password|passwd|pwd|secret|(?:client|access)[ _-]?secret|(?:secret[ _-]?)?access[ _-]?key|secret[ _-]?key|(?:access[ _-]?|refresh[ _-]?|id[ _-]?)?token|authorization|cookie|api[ _-]?key|private[ _-]?key|credential|wallet|oracle[ _-]?(?:password|wallet(?:[ _-]?path)?)|비밀번호|암호|인증[ ]?토큰|액세스[ ]?토큰)";
    private static final Pattern KEY=Pattern.compile(FIELD,Pattern.CASE_INSENSITIVE);
    private static final Pattern MATERIAL=Pattern.compile("(?i)(?:^|[^a-z0-9_$#])"+FIELD+"[\"']?\\s*[:=]"
            +"|\\bBearer\\s+[a-z0-9._~+/=-]{8,}|-----BEGIN [^-\\r\\n]*(?:PRIVATE KEY|CERTIFICATE)-----"
            +"|\\beyJ[\\w-]{8,}\\.[\\w-]+\\.[\\w-]+|\\bidentified\\s+by\\s+\\S");
    public static boolean contains(String value){
        return value!=null&&MATERIAL.matcher(value.replace("\\\"","\"")).find();
    }
    public static void check(String value){
        if(contains(value))throw new IllegalArgumentException("CONVERSATION_SENSITIVE");
    }
    public static void check(JsonNode value){
        if(value==null)return;
        if(value.isString())check(value.asString());
        else if(value.isObject()){
            for(var entry:value.properties()){
                if(KEY.matcher(entry.getKey()).matches())throw new IllegalArgumentException("CONVERSATION_SENSITIVE");
                check(entry.getKey());
                check(entry.getValue());
            }
        }else if(value.isArray())for(var item:value)check(item);
    }
}
