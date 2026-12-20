package com.dbcompanion.repository;

import com.dbcompanion.common.db.ProfileHistorySql;
import com.dbcompanion.model.AiAssistant;
import com.dbcompanion.model.AiAssistant.*;
import java.io.StringReader;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class AiAssistantRepository {
    private final JdbcTemplate jdbc;
    public List<String> sessionPrivileges(){
        return jdbc.queryForList("SELECT PRIVILEGE FROM SESSION_PRIVS ORDER BY PRIVILEGE",String.class);
    }
    public String maxTokens(String profile){
        var values=jdbc.query("SELECT ATTRIBUTE_VALUE FROM USER_CLOUD_AI_PROFILE_ATTRIBUTES WHERE PROFILE_NAME=? AND ATTRIBUTE_NAME='max_tokens'",(r,n)->r.getString(1),profile);
        return values.isEmpty()?null:values.getFirst();
    }
    public void saveMaxTokens(String owner,String profile,int value){
        AiAssistant.validateTokens(value);
        jdbc.update("BEGIN "+ProfileHistorySql.object(owner,"DBMS_CLOUD_AI")+".SET_ATTRIBUTE(profile_name => ?, attribute_name => 'max_tokens', attribute_value => ?); END;",profile,Integer.toString(value));
    }
    public AiAssistantRepository(JdbcTemplate jdbc){this.jdbc=new JdbcTemplate(Objects.requireNonNull(jdbc.getDataSource()));this.jdbc.setQueryTimeout(10);}
    public Integer defaultMaxTokens(String profile){
        var attributes=jdbc.query("SELECT ATTRIBUTE_NAME, ATTRIBUTE_VALUE FROM USER_CLOUD_AI_PROFILE_ATTRIBUTES WHERE PROFILE_NAME=? AND ATTRIBUTE_NAME IN ('provider','model','max_tokens')",
                (r,n)->Map.entry(r.getString(1),Objects.toString(r.getString(2),"")),profile);
        var values=new HashMap<String,String>();attributes.forEach(e->values.put(e.getKey(),e.getValue()));
        String explicit=values.get("max_tokens");
        if(explicit!=null&&!explicit.isBlank()){
            try{int value=Integer.parseInt(explicit);if(value>0)return value;}
            catch(NumberFormatException ignored){throw new IllegalArgumentException("Invalid profile output token setting");}
        }
        return com.dbcompanion.common.config.AiOutputTokens.defaultFor(values.get("provider"),values.get("model"));
    }
    public List<Choice> profiles(){
        return jdbc.query("""
                SELECT p.PROFILE_NAME, DBMS_LOB.SUBSTR(a.ATTRIBUTE_VALUE,4000,1), DBMS_LOB.SUBSTR(m.ATTRIBUTE_VALUE,4000,1)
                FROM USER_CLOUD_AI_PROFILES p JOIN USER_CLOUD_AI_PROFILE_ATTRIBUTES a
                  ON a.PROFILE_NAME=p.PROFILE_NAME AND a.ATTRIBUTE_NAME='provider'
                LEFT JOIN USER_CLOUD_AI_PROFILE_ATTRIBUTES m ON m.PROFILE_NAME=p.PROFILE_NAME AND m.ATTRIBUTE_NAME='model'
                WHERE p.STATUS='ENABLED' ORDER BY p.PROFILE_NAME
                """,(r,n)->new Choice(r.getString(1),r.getString(2),r.getString(3)));
    }
    public Profile profile(Selection selected){
        return profile(selected,true);
    }
    /** Same request fingerprint; disabled profiles remain readable for comparison. */
    public String profileVersion(Selection selected){return profile(selected,false).version();}
    private Profile profile(Selection selected,boolean requireEnabled){
        var rows=jdbc.query("SELECT PROFILE_ID, STATUS FROM USER_CLOUD_AI_PROFILES WHERE PROFILE_NAME=?",
                (r,n)->r.getString(1)+":"+r.getString(2),selected.name());
        if(rows.size()!=1||requireEnabled&&!rows.getFirst().endsWith(":ENABLED"))throw AiAssistant.stale();
        final MessageDigest digest;
        try{digest=MessageDigest.getInstance("SHA-256");}catch(java.security.NoSuchAlgorithmException ex){throw new IllegalStateException(ex);}
        hash(digest,rows.getFirst());
        var attributes=jdbc.query("SELECT ATTRIBUTE_NAME, ATTRIBUTE_VALUE FROM USER_CLOUD_AI_PROFILE_ATTRIBUTES WHERE PROFILE_NAME=? ORDER BY ATTRIBUTE_NAME",
                (r,n)->Map.entry(r.getString(1),Objects.toString(r.getString(2),"")),selected.name());
        String provider=null,model=null;
        for(var attribute:attributes){
            hash(digest,attribute.getKey());hash(digest,attribute.getValue());
            if(attribute.getKey().equals("provider"))provider=attribute.getValue();
            if(attribute.getKey().equals("model"))model=attribute.getValue();
        }
        if(requireEnabled&&(provider==null||provider.isBlank()))throw AiAssistant.stale();
        return new Profile(selected,provider,model,HexFormat.of().formatHex(digest.digest()));
    }
    private static void hash(MessageDigest digest,String value){
        var bytes=value.getBytes(StandardCharsets.UTF_8);digest.update(java.nio.ByteBuffer.allocate(4).putInt(bytes.length).array());digest.update(bytes);
    }
    public static String generateSql(String owner){
        return generateSql(owner,com.dbcompanion.model.SelectAiTest.Action.CHAT);
    }
    public static String generateSql(String owner,com.dbcompanion.model.SelectAiTest.Action action){
        return generateSql(owner,action,false);
    }
    public static String generateSql(String owner,com.dbcompanion.model.SelectAiTest.Action action,boolean override){
        String verb=switch(Objects.requireNonNull(action)){case SQL->"showsql";case CHAT->"chat";case PROMPT->"showprompt";};
        String api=ProfileHistorySql.object(owner,"DBMS_CLOUD_AI");
        return "BEGIN IF "+api+".GET_CONVERSATION_ID IS NOT NULL THEN RAISE_APPLICATION_ERROR(-20051, 'Active conversation is not allowed'); END IF; "
                +"? := "+api+".GENERATE(prompt => ?, profile_name => ?, action => '"+verb+"', attributes => "+(override?"?":"'{\"conversation\":false}'")+"); END;";
    }
    public String explain(String owner,String profile,String prompt){
        return generate(owner,profile,prompt,com.dbcompanion.model.SelectAiTest.Action.CHAT);
    }
    public String explain(String owner,String profile,String prompt,int timeoutSeconds){
        return generate(owner,profile,prompt,com.dbcompanion.model.SelectAiTest.Action.CHAT,timeoutSeconds);
    }
    public String generate(String owner,String profile,String prompt,com.dbcompanion.model.SelectAiTest.Action action){
        return generate(owner,profile,prompt,action,com.dbcompanion.common.config.SelectAiExecutionSettings.DEFAULT_SECONDS);
    }
    public String generate(String owner,String profile,String prompt,com.dbcompanion.model.SelectAiTest.Action action,int timeoutSeconds){
        return generate(owner,profile,prompt,action,timeoutSeconds,null);
    }
    public String generate(String owner,String profile,String prompt,com.dbcompanion.model.SelectAiTest.Action action,int timeoutSeconds,String semanticAttributes){
        return generate(owner,profile,prompt,action,timeoutSeconds,semanticAttributes,null);
    }
    public String generate(String owner,String profile,String prompt,com.dbcompanion.model.SelectAiTest.Action action,int timeoutSeconds,String semanticAttributes,String conversationId){
        com.dbcompanion.common.config.SelectAiExecutionSettings.validate(timeoutSeconds);
        Integer tokens=jdbc.getDataSource() instanceof com.dbcompanion.common.db.SessionDataSource session?session.assistantMaxTokens(profile):null;
        if(tokens==null)tokens=defaultMaxTokens(profile);
        final Integer outputTokens=tokens;
        return jdbc.execute((ConnectionCallback<String>) connection->{
            String sql=generateSql(owner,action,outputTokens!=null||semanticAttributes!=null||conversationId!=null);
            if(conversationId!=null)sql=sql.replace("attributes => ?)","attributes => ?, params => ?)");
            try(var call=connection.prepareCall(sql);var reader=new StringReader(prompt)){
                call.setQueryTimeout(timeoutSeconds);call.registerOutParameter(1,java.sql.Types.CLOB);
                call.setCharacterStream(2,reader,prompt.length());call.setString(3,profile);
                if(semanticAttributes!=null){var mapper=tools.jackson.databind.json.JsonMapper.builder().build();var attributes=(tools.jackson.databind.node.ObjectNode)mapper.readTree(semanticAttributes);if(outputTokens!=null&&!attributes.has("max_tokens"))attributes.put("max_tokens",outputTokens);call.setString(4,mapper.writeValueAsString(attributes));}
                else if(conversationId!=null)call.setString(4,outputTokens==null?"{}":"{\"max_tokens\":"+outputTokens+"}");
                else if(outputTokens!=null)call.setString(4,"{\"conversation\":false,\"max_tokens\":"+outputTokens+"}");
                if(conversationId!=null)call.setString(5,new tools.jackson.databind.json.JsonMapper().writeValueAsString(Map.of("conversation_id",conversationId)));
                call.execute();
                var result=call.getClob(1);
                if(result==null)throw new Failure(502,"assistant.emptyResult","설명 응답이 비어 있습니다. 자동 재시도하지 않았습니다.");
                try{
                    if(result.length()>AiAssistant.MAX_RESULT)throw new Failure(502,"assistant.resultTooLong","응답이 표시 한도를 초과했습니다. 자동 재시도하지 않았습니다.");
                    String text=result.getSubString(1,(int)result.length());
                    if(text.isBlank())throw new Failure(502,"assistant.emptyResult","설명 응답이 비어 있습니다. 자동 재시도하지 않았습니다.");
                    return text;
                }finally{result.free();}
            }
        });
    }
}
