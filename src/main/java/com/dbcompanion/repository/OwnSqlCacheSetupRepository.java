package com.dbcompanion.repository;

import com.dbcompanion.model.OwnSqlCacheView;
import com.dbcompanion.model.OwnSqlBindsView;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class OwnSqlCacheSetupRepository {
    public record BindState(boolean exists,String definition,boolean valid,boolean granted,boolean directRawGrant) {
        public static BindState missing(){return new BindState(false,"",false,false,false);}
    }
    public record State(String database,long userId,boolean exists,String definition,boolean valid,boolean granted,boolean directRawGrant,BindState binds) {
        public State(String database,long userId,boolean exists,String definition,boolean valid,boolean granted,boolean directRawGrant){this(database,userId,exists,definition,valid,granted,directRawGrant,BindState.missing());}
    }
    private final JdbcTemplate jdbc;
    public OwnSqlCacheSetupRepository(JdbcTemplate source){jdbc=new JdbcTemplate(Objects.requireNonNull(source.getDataSource()));jdbc.setQueryTimeout(15);}
    public State inspect(String user){
        var privileges=jdbc.queryForList("SELECT PRIVILEGE FROM SESSION_PRIVS WHERE PRIVILEGE='CREATE VIEW'",String.class);
        if(!privileges.contains("CREATE VIEW"))throw new IllegalStateException("CREATE VIEW is required");
        var base=jdbc.queryForList("SELECT PRIVILEGE FROM DBA_TAB_PRIVS WHERE GRANTEE='ADMIN' AND OWNER='SYS' AND TABLE_NAME='V_$SQL' AND PRIVILEGE='SELECT' AND GRANTABLE='YES'",String.class);
        if(base.isEmpty())throw new IllegalStateException("Direct SELECT WITH GRANT OPTION on source is required");
        var columns=jdbc.queryForList("SELECT COLUMN_NAME FROM DBA_TAB_COLUMNS WHERE OWNER='SYS' AND TABLE_NAME='V_$SQL'",String.class);
        if(!columns.containsAll(OwnSqlCacheView.COLUMNS))throw new IllegalStateException("Required source columns unavailable");
        var ids=jdbc.queryForList("SELECT USER_ID FROM DBA_USERS WHERE USERNAME=? AND ORACLE_MAINTAINED='N' AND COMMON='NO'",Long.class,user);
        if(ids.size()!=1)throw new IllegalArgumentException("Ordinary target account required");
        var objects=jdbc.queryForList("SELECT OBJECT_TYPE FROM DBA_OBJECTS WHERE OWNER='ADMIN' AND OBJECT_NAME=?",String.class,OwnSqlCacheView.NAME);
        if(objects.size()>1||(!objects.isEmpty()&&!objects.equals(List.of("VIEW"))))throw new IllegalArgumentException("Existing object is not the scoped view");
        boolean exists=!objects.isEmpty();String definition="";boolean valid=false;
        if(exists){
            definition=jdbc.queryForObject("SELECT TEXT FROM DBA_VIEWS WHERE OWNER='ADMIN' AND VIEW_NAME=?",String.class,OwnSqlCacheView.NAME);
            if(!OwnSqlCacheView.compatible(definition))throw new IllegalArgumentException("Existing view definition differs");
            valid="VALID".equals(jdbc.queryForObject("SELECT STATUS FROM DBA_OBJECTS WHERE OWNER='ADMIN' AND OBJECT_NAME=? AND OBJECT_TYPE='VIEW'",String.class,OwnSqlCacheView.NAME));
            if(!valid)throw new IllegalArgumentException("Existing scoped view is invalid");
        }
        boolean granted=!jdbc.queryForList("SELECT PRIVILEGE FROM DBA_TAB_PRIVS WHERE OWNER='ADMIN' AND TABLE_NAME=? AND GRANTEE=? AND PRIVILEGE='SELECT'",String.class,OwnSqlCacheView.NAME,user).isEmpty();
        boolean raw=!jdbc.queryForList("SELECT PRIVILEGE FROM DBA_TAB_PRIVS WHERE OWNER='SYS' AND TABLE_NAME='V_$SQL' AND GRANTEE=? AND PRIVILEGE IN ('SELECT','READ')",String.class,user).isEmpty();
        return new State(jdbc.queryForObject("SELECT SYS_CONTEXT('USERENV','DB_NAME') FROM DUAL",String.class),ids.getFirst(),exists,Objects.toString(definition,""),valid,granted,raw,inspectBinds(user));
    }
    private BindState inspectBinds(String user){
        if(jdbc.queryForList("SELECT PRIVILEGE FROM DBA_TAB_PRIVS WHERE GRANTEE='ADMIN' AND OWNER='SYS' AND TABLE_NAME='V_$SQL_BIND_CAPTURE' AND PRIVILEGE='SELECT' AND GRANTABLE='YES'",String.class).isEmpty())throw new IllegalStateException("Direct bind source SELECT WITH GRANT OPTION is required");
        if(!jdbc.queryForList("SELECT COLUMN_NAME FROM DBA_TAB_COLUMNS WHERE OWNER='SYS' AND TABLE_NAME='V_$SQL_BIND_CAPTURE'",String.class).containsAll(OwnSqlBindsView.SOURCE_COLUMNS))throw new IllegalStateException("Required bind source columns unavailable");
        var objects=jdbc.queryForList("SELECT OBJECT_TYPE FROM DBA_OBJECTS WHERE OWNER='ADMIN' AND OBJECT_NAME=?",String.class,OwnSqlBindsView.NAME);
        if(objects.size()>1||(!objects.isEmpty()&&!objects.equals(List.of("VIEW"))))throw new IllegalArgumentException("Existing bind object differs");
        boolean exists=!objects.isEmpty();String definition="";boolean valid=false;
        if(exists){definition=jdbc.queryForObject("SELECT TEXT FROM DBA_VIEWS WHERE OWNER='ADMIN' AND VIEW_NAME=?",String.class,OwnSqlBindsView.NAME);
            valid="VALID".equals(jdbc.queryForObject("SELECT STATUS FROM DBA_OBJECTS WHERE OWNER='ADMIN' AND OBJECT_NAME=? AND OBJECT_TYPE='VIEW'",String.class,OwnSqlBindsView.NAME));
            if(!valid||!OwnSqlBindsView.compatible(definition))throw new IllegalArgumentException("Existing bind view is invalid or incompatible");}
        boolean granted=!jdbc.queryForList("SELECT PRIVILEGE FROM DBA_TAB_PRIVS WHERE OWNER='ADMIN' AND TABLE_NAME=? AND GRANTEE=? AND PRIVILEGE='SELECT'",String.class,OwnSqlBindsView.NAME,user).isEmpty();
        boolean raw=!jdbc.queryForList("SELECT PRIVILEGE FROM DBA_TAB_PRIVS WHERE OWNER='SYS' AND TABLE_NAME='V_$SQL_BIND_CAPTURE' AND GRANTEE=? AND PRIVILEGE IN ('SELECT','READ')",String.class,user).isEmpty();
        return new BindState(exists,Objects.toString(definition,""),valid,granted,raw);
    }
    public void execute(String sql){jdbc.execute(sql);}
}
