package com.dbcompanion.service;

import com.dbcompanion.common.db.*;
import com.dbcompanion.common.exception.ObjectCreationException;
import com.dbcompanion.model.SyntheticData;
import com.dbcompanion.model.SyntheticData.*;
import com.dbcompanion.repository.AppRecordRepository;
import java.math.BigDecimal;
import java.sql.*;
import java.sql.Date;
import java.time.Instant;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import tools.jackson.databind.json.JsonMapper;

/** Session-owned recipes. Apply is a separate, one-use confirmed operation, never an LLM Tool. */
@Service
public class SyntheticDataService {
    public static final String RECORD_TYPE="SYNTHETIC_DATA";
    public record Preview(String token,String owner,String database,Input input,List<String> sql,Map<String,List<List<Object>>> samples,Instant expires) {}
    public record Apply(String token,boolean consent) {}
    private final SessionDataSource source;private final AppRecordRepository records;private final JsonMapper json;
    private final Map<PoolSession,Input> drafts=Collections.synchronizedMap(new WeakHashMap<>());
    private final Map<PoolSession,Preview> pending=Collections.synchronizedMap(new WeakHashMap<>());
    private final Map<PoolSession,String> installs=Collections.synchronizedMap(new WeakHashMap<>());
    public SyntheticDataService(SessionDataSource source,AppRecordRepository records,JsonMapper json){this.source=source;this.records=records;this.json=json;}
    @FunctionalInterface private interface Work<T>{T run(Connection c)throws SQLException;}
    private <T>T bound(PoolSession s,Work<T> work){synchronized(s){String owner=owner(s);source.bind(s.pool(),owner);try(var c=source.getConnection()){return work.run(c);}catch(SQLException ex){throw ObjectCreationException.from(ex,"DATA_PREPARATION",false);}finally{source.clear();}}}
    public static boolean allowed(PoolSession s){String owner=s.metadata().info().username();return !Set.of("ADMIN","SYS","SYSTEM").contains(owner)&&owner.equals(s.metadata().selectedSchema());}
    public static String owner(PoolSession s){if(!allowed(s))throw new IllegalArgumentException("전용 실습 계정으로 로그인하고 자신의 스키마를 선택하세요. ADMIN의 DB 계정·권한 메뉴에서 AI 작업 계정을 준비할 수 있습니다.");return s.metadata().info().username();}
    public Input draft(PoolSession s){synchronized(s){return drafts.get(s);}}
    public boolean cancelPreview(PoolSession session,String token){
        synchronized(session){
            owner(session);
            var plan=pending.get(session);
            if(plan==null||!plan.token().equals(token))return false;
            pending.remove(session);
            return true;
        }
    }
    public Input prepare(PoolSession s,Input in){synchronized(s){
        owner(s);
        if(in==null)throw new IllegalArgumentException("생성 조건이 없습니다.");
        // A partial recipe is display-only. Full validation is mandatory before SQL preview.
        if(json.writeValueAsString(in).length()>14000)throw new IllegalArgumentException("생성 조건이 너무 깁니다.");
        if(in.seed()!=null&&in.scenario()!=null&&in.questions()!=null&&in.rules()!=null&&in.startDate()!=null&&in.endDate()!=null&&in.prefix()!=null&&in.tables()!=null&&!in.tables().isEmpty())SyntheticData.validate(in);
        drafts.put(s,in);pending.remove(s);return in;
    }}
    public Map<String,Object> status(PoolSession s){return bound(s,c->{String owner=owner(s);var result=new LinkedHashMap<String,Object>();result.put("owner",owner);result.put("storage",records.status(owner,owner));result.put("draft",drafts.get(s));return result;});}
    public Map<String,Object> storagePreview(PoolSession s){return bound(s,c->{String owner=owner(s);if(!records.status(owner,owner).equals("MISSING"))throw new IllegalArgumentException("이력 저장소 상태를 새로 확인하세요.");String token=UUID.randomUUID().toString();installs.put(s,token);return Map.of("token",token,"sql",AppRecordSql.create(owner));});}
    public Map<String,Object> install(PoolSession s,Apply in){return bound(s,c->{if(in==null||!in.consent()||!Objects.equals(installs.remove(s),in.token())||in.token()==null)throw new IllegalArgumentException("설치 코드를 다시 확인하고 동의하세요.");String owner=owner(s);records.install(owner,owner);return Map.of("storage",records.status(owner,owner));});}
    public Preview preview(PoolSession s,Input in){return bound(s,c->{
        pending.remove(s);SyntheticData.validate(in);String owner=owner(s);records.require(owner,owner);preflight(c,in);
        var sql=new ArrayList<String>();var samples=new LinkedHashMap<String,List<List<Object>>>();
        for(var table:in.tables()){sql.add(SyntheticData.createSql(in,table));sql.add(SyntheticData.insertSql(in,table));sql.add(SyntheticData.selectSql(in,table));samples.put(in.prefix()+table.name(),SyntheticData.rows(in,table).stream().limit(5).toList());}
        var value=new Preview(UUID.randomUUID().toString(),owner,s.metadata().info().database(),in,List.copyOf(sql),samples,Instant.now().plusSeconds(600));pending.put(s,value);drafts.put(s,in);return value;
    });}
    private void preflight(Connection c,Input in)throws SQLException{
        for(var table:in.tables())try(var st=c.prepareStatement("SELECT COUNT(*) FROM USER_OBJECTS WHERE OBJECT_NAME=?")){st.setQueryTimeout(15);st.setString(1,in.prefix()+table.name());try(var r=st.executeQuery()){if(!r.next()||r.getInt(1)!=0)throw new IllegalArgumentException(in.prefix()+table.name()+" 이름의 객체가 있습니다. 기존 객체는 변경하지 않습니다. 새 접두어로 다시 확인하세요.");}}
        try(var st=c.prepareStatement("SELECT COUNT(*) FROM SESSION_PRIVS WHERE PRIVILEGE='CREATE TABLE'")){st.setQueryTimeout(15);try(var r=st.executeQuery()){if(!r.next()||r.getInt(1)==0)throw new IllegalArgumentException("ADMIN에게 CREATE TABLE과 DATA 공간 할당량 확인을 요청하세요. DB 계정·권한 메뉴에서 준비할 수 있습니다.");}}
    }
    private static IllegalArgumentException invalidPreview(){
        return new IllegalArgumentException("생성안이 변경되었거나 만료되었습니다. 미리보기를 다시 확인하세요.");
    }
    public Map<String,Object> apply(PoolSession s,Apply input){return bound(s,c->{
        // A stale tab must not consume a newer preview owned by the same session.
        var plan=pending.get(s);
        if(input==null||plan==null||!plan.token().equals(input.token()))throw invalidPreview();
        pending.remove(s);
        if(!input.consent()||!Instant.now().isBefore(plan.expires())||!owner(s).equals(plan.owner()))throw invalidPreview();
        SyntheticData.validate(plan.input());preflight(c,plan.input());records.require(plan.owner(),plan.owner());
        String id=UUID.randomUUID().toString();var payload=new LinkedHashMap<String,Object>();payload.put("question",plan.input().scenario());payload.put("input",plan.input());payload.put("database",plan.database());payload.put("runId",id);payload.put("created",new ArrayList<String>());payload.put("stage","STARTED");
        records.begin(plan.owner(),id,RECORD_TYPE,json.valueToTree(payload));
        var created=new ArrayList<String>();var checks=new ArrayList<Check>();boolean submitted=false;String stage="CREATE";
        try{
            // DDL is implicitly committed by Oracle. Existing objects are never dropped or replaced.
            for(var table:plan.input().tables()){
                stage="CREATE "+plan.input().prefix()+table.name();try(var st=c.createStatement()){st.setQueryTimeout(30);submitted=true;st.execute(SyntheticData.createSql(plan.input(),table));}created.add(plan.input().prefix()+table.name());
            }
            c.setAutoCommit(false);stage="INSERT";
            for(var table:plan.input().tables())try(var st=c.prepareStatement(SyntheticData.insertSql(plan.input(),table))){
                st.setQueryTimeout(30);int batched=0;
                for(var row:SyntheticData.rows(plan.input(),table)){
                    for(int i=0;i<row.size();i++){Object value=row.get(i);if(value instanceof java.time.LocalDate date)st.setDate(i+1,Date.valueOf(date));else st.setObject(i+1,value);}st.addBatch();if(++batched%200==0)st.executeBatch();
                }if(batched%200!=0)st.executeBatch();
            }
            stage="VERIFY";checks.addAll(verify(c,plan.input()));if(checks.stream().anyMatch(check->!check.matches()))throw new SQLException("Synthetic verification mismatch");
            stage="COMMIT";c.commit();stage="VERIFY_COMMIT";checks.clear();checks.addAll(verify(c,plan.input()));
            if(checks.stream().anyMatch(check->!check.matches()))throw new SQLException("Synthetic committed verification mismatch");
            payload.put("created",created);payload.put("checks",checks);payload.put("stage","VERIFIED");c.setAutoCommit(true);
            if(!records.finish(plan.owner(),id,"SUCCEEDED",json.valueToTree(payload)))throw new SQLException("Run history transition missing");
            return Map.of("runId",id,"state","SUCCEEDED","created",created,"checks",checks,"businessRulesVerified",false);
        }catch(SQLException|RuntimeException ex){
            try{if(!c.getAutoCommit()){c.rollback();c.setAutoCommit(true);}}catch(SQLException ignored){/* Outcome stays CHECK_REQUIRED. */}
            payload.put("created",created);payload.put("checks",checks);payload.put("stage",stage);payload.put("automaticRetry",false);payload.put("objectMayExist",submitted);
            payload.put("oracleCode",OracleErrorDetails.firstCode(ex));
            try{records.finish(plan.owner(),id,"CHECK_REQUIRED",json.valueToTree(payload));}catch(RuntimeException ignored){/* Durable REQUESTED record already exists. */}
            throw ObjectCreationException.from(ex,stage,submitted);
        }
    });}
    private List<Check> verify(Connection c,Input in)throws SQLException{
        var checks=new ArrayList<Check>();
        for(var table:in.tables()){
            var expected=SyntheticData.rows(in,table);int count=0;boolean same=true;
            try(var st=c.prepareStatement(SyntheticData.selectSql(in,table))){st.setQueryTimeout(30);try(var r=st.executeQuery()){
                while(r.next()){if(count>=expected.size()){same=false;count++;continue;}var row=expected.get(count++);
                    for(int i=0;i<row.size();i++){Object value=row.get(i);if(value instanceof BigDecimal number){var actual=r.getBigDecimal(i+1);if(actual==null||actual.compareTo(number)!=0)same=false;}else if(value instanceof java.time.LocalDate date){var actual=r.getDate(i+1);if(actual==null||!date.equals(actual.toLocalDate()))same=false;}else if(!Objects.equals(value,r.getString(i+1)))same=false;}
                }
            }}checks.add(new Check(in.prefix()+table.name(),table.rows(),count,same&&count==table.rows()));
        }return checks;
    }
    public List<Map<String,Object>> history(PoolSession s){return bound(s,c->{String owner=owner(s);records.require(owner,owner);var jdbc=new JdbcTemplate(source);jdbc.setQueryTimeout(15);return jdbc.query("SELECT RECORD_ID,STATE,RECORDED_AT,PAYLOAD FROM "+AppRecordSql.table(owner)+" WHERE RECORD_TYPE=? ORDER BY SEQ DESC FETCH FIRST 20 ROWS ONLY",(r,n)->{
            var clob=r.getClob(4);try{return Map.<String,Object>of("id",r.getString(1),"state",r.getString(2),"at",r.getString(3),"payload",json.readTree(clob.getSubString(1,(int)clob.length())));}finally{if(clob!=null)clob.free();}
        },RECORD_TYPE);});}
}
