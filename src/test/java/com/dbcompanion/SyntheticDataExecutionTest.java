package com.dbcompanion;

import com.dbcompanion.common.db.*;
import com.dbcompanion.model.*;
import com.dbcompanion.model.SyntheticData.*;
import com.dbcompanion.repository.AppRecordRepository;
import com.dbcompanion.service.SyntheticDataService;
import com.zaxxer.hikari.HikariDataSource;
import java.lang.reflect.*;
import java.math.BigDecimal;
import java.sql.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import static org.assertj.core.api.Assertions.*;

/** Fault-injected service flow tests. Actual Oracle behavior is checked separately through the UI. */
class SyntheticDataExecutionTest {
    static final JsonMapper JSON=new JsonMapper();
    Input input(){return new Input("sample","count","synthetic only","2026-01-01","2026-01-02","TRY_",42L,List.of(new Table("DATA",3,List.of(new Column("STATUS",Kind.CHOICE,List.of("OK","CANCEL"),null,null,null)))));}
    PoolSession session(String owner){var s=new PoolSession(new HikariDataSource(),"LOW",()->{});s.initialize(new DatabaseSession(new DatabaseInfo(owner,owner,"LOW","TEST"),List.of(owner)));return s;}
    @Test void consentAndOneUseTokenProtectActualCreation(){var db=new Db();var records=new Records(db.source);var service=new SyntheticDataService(db.source,records,JSON);try(var s=session("APP")){
        var rejected=service.preview(s,input());assertThat(db.ddl).isZero();
        assertThatThrownBy(()->service.apply(s,new SyntheticDataService.Apply(rejected.token(),false))).isInstanceOf(IllegalArgumentException.class);assertThat(db.ddl).isZero();
        var plan=service.preview(s,input());var result=service.apply(s,new SyntheticDataService.Apply(plan.token(),true));assertThat(result.get("state")).isEqualTo("SUCCEEDED");assertThat(records.state).isEqualTo("SUCCEEDED");assertThat(db.ddl).isEqualTo(1);assertThat(db.commits).isEqualTo(1);
        var token=plan.token();assertThatThrownBy(()->service.apply(s,new SyntheticDataService.Apply(token,true))).isInstanceOf(IllegalArgumentException.class);assertThat(db.ddl).isEqualTo(1);
    }}
    @Test void changedDraftAndOtherSessionCannotReusePreview(){var db=new Db();var service=new SyntheticDataService(db.source,new Records(db.source),JSON);try(var s=session("APP");var other=session("APP")){
        var plan=service.preview(s,input());assertThatThrownBy(()->service.apply(other,new SyntheticDataService.Apply(plan.token(),true))).isInstanceOf(IllegalArgumentException.class);
        service.prepare(s,input());assertThatThrownBy(()->service.apply(s,new SyntheticDataService.Apply(plan.token(),true))).isInstanceOf(IllegalArgumentException.class);assertThat(db.ddl).isZero();
    }}
    @Test void adminIsRejectedBeforeConnectingAndExistingObjectsAreNeverOverwritten(){var db=new Db();var service=new SyntheticDataService(db.source,new Records(db.source),JSON);try(var s=session("ADMIN")){assertThatThrownBy(()->service.preview(s,input())).isInstanceOf(IllegalArgumentException.class);assertThat(db.connections).isZero();}db.tables.add("TRY_DATA");try(var s=session("APP")){assertThatThrownBy(()->service.preview(s,input())).isInstanceOf(IllegalArgumentException.class);assertThat(db.ddl).isZero();}}
    @Test void verificationMismatchRollsBackDataAndRetainsPartialDdlEvidence(){var db=new Db();db.corrupt=true;var records=new Records(db.source);var service=new SyntheticDataService(db.source,records,JSON);try(var s=session("APP")){
        var plan=service.preview(s,input());assertThatThrownBy(()->service.apply(s,new SyntheticDataService.Apply(plan.token(),true))).isInstanceOf(RuntimeException.class);assertThat(records.state).isEqualTo("CHECK_REQUIRED");assertThat(records.payload.path("created").get(0).asString()).isEqualTo("TRY_DATA");assertThat(db.rollbacks).isEqualTo(1);assertThat(db.commits).isZero();assertThat(db.tables).contains("TRY_DATA");assertThatThrownBy(()->service.preview(s,input())).isInstanceOf(IllegalArgumentException.class);
    }}
    @Test void historyMustBeDurableBeforeAnyDdl(){var db=new Db();var records=new Records(db.source);records.failBegin=true;var service=new SyntheticDataService(db.source,records,JSON);try(var s=session("APP")){var plan=service.preview(s,input());assertThatThrownBy(()->service.apply(s,new SyntheticDataService.Apply(plan.token(),true))).isInstanceOf(RuntimeException.class);assertThat(db.ddl).isZero();}}
    static class Records extends AppRecordRepository {
        String state="";JsonNode payload;boolean failBegin;
        Records(SessionDataSource source){super(new JdbcTemplate(source),JSON);}
        @Override public String status(String schema,String login){return "READY";}
        @Override public void require(String schema,String login){}
        @Override public void begin(String schema,String id,String type,JsonNode payload){if(failBegin)throw new IllegalStateException("synthetic history failure");state="REQUESTED";this.payload=payload;}
        @Override public boolean finish(String schema,String id,String state,JsonNode payload){this.state=state;this.payload=payload;return true;}
    }
    @FunctionalInterface interface Handler{Object apply(Method m,Object[] a)throws Throwable;}
    static <T>T proxy(Class<T> type,Handler work){return type.cast(Proxy.newProxyInstance(type.getClassLoader(),new Class<?>[]{type},(p,m,a)->{Object v=work.apply(m,a==null?new Object[0]:a);if(v!=null)return v;if(m.getReturnType()==boolean.class)return false;if(m.getReturnType()==int.class)return 0;if(m.getReturnType()==long.class)return 0L;return null;}));}
    static class Db {
        Set<String> tables=new HashSet<>();List<List<Object>> data=new ArrayList<>();int ddl,connections,commits,rollbacks;boolean auto=true,corrupt;
        final SessionDataSource source=new SessionDataSource(){@Override public Connection getConnection(){connections++;return connection();}};
        Connection connection(){return proxy(Connection.class,(m,a)->switch(m.getName()){
            case "getAutoCommit"->auto;case "setAutoCommit"->{auto=(boolean)a[0];yield null;}case "commit"->{commits++;yield null;}case "rollback"->{rollbacks++;yield null;}
            case "createStatement"->proxy(Statement.class,(method,args)->{if(method.getName().equals("execute")){ddl++;tables.add(((String)args[0]).split("\"")[1]);}return null;});
            case "prepareStatement"->statement((String)a[0]);default->null;
        });}
        PreparedStatement statement(String sql){var binds=new TreeMap<Integer,Object>();var batch=new ArrayList<List<Object>>();return proxy(PreparedStatement.class,(m,a)->{
            if(m.getName().startsWith("set")&&a.length==2&&a[0] instanceof Integer index){binds.put(index,a[1]);return null;}
            return switch(m.getName()){
                case "addBatch"->{batch.add(new ArrayList<>(binds.values()));yield null;}
                case "executeBatch"->{data.addAll(batch);batch.clear();yield new int[0];}
                case "executeQuery"->{if(sql.contains("SESSION_PRIVS"))yield result(List.of(List.of(1)));if(sql.contains("USER_OBJECTS"))yield result(List.of(List.of(tables.contains(binds.get(1))?1:0)));var rows=new ArrayList<>(data);if(corrupt&&!rows.isEmpty())rows.set(0,List.of(BigDecimal.ONE,"CORRUPTED"));yield result(rows);}
                default->null;
            };
        });}
        ResultSet result(List<? extends List<?>> rows){int[] index={-1};return proxy(ResultSet.class,(m,a)->switch(m.getName()){
            case "next"->++index[0]<rows.size();case "getInt"->((Number)rows.get(index[0]).get((int)a[0]-1)).intValue();
            case "getBigDecimal"->rows.get(index[0]).get((int)a[0]-1);case "getString"->Objects.toString(rows.get(index[0]).get((int)a[0]-1),null);default->null;
        });}
    }
}
