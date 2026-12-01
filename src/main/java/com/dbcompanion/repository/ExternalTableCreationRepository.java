package com.dbcompanion.repository;

import com.dbcompanion.common.db.*;
import com.dbcompanion.model.ExternalTableCreation;
import com.dbcompanion.model.ExternalTableCreation.Input;
import java.sql.*;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class ExternalTableCreationRepository {
    public record State(String user,String database,String userId,String api) {}
    private final JdbcTemplate jdbc;
    private final ProfileEditRepository profiles;
    public ExternalTableCreationRepository(JdbcTemplate source,ProfileEditRepository profiles){jdbc=new JdbcTemplate(Objects.requireNonNull(source.getDataSource()));jdbc.setQueryTimeout(15);this.profiles=profiles;}
    public List<String> credentials(){return profiles.credentials();}
    public State check(Input input){
        var state=jdbc.queryForObject("SELECT USER,SYS_CONTEXT('USERENV','DB_NAME'),TO_CHAR(USER_ID) FROM USER_USERS",(r,n)->new State(r.getString(1),r.getString(2),r.getString(3),""));
        if(state==null||!state.user().equals(input.schema()))throw new IllegalArgumentException("Owner changed");
        if(!jdbc.queryForList("SELECT PRIVILEGE FROM SESSION_PRIVS WHERE PRIVILEGE='CREATE TABLE'",String.class).contains("CREATE TABLE"))throw new IllegalStateException("CREATE TABLE privilege required");
        if(!jdbc.queryForList("SELECT OBJECT_NAME FROM USER_OBJECTS WHERE OBJECT_NAME=?",String.class,input.name()).isEmpty())throw new IllegalArgumentException("Object already exists");
        if(!profiles.credentialAvailable(input.credential()))throw new IllegalArgumentException("Credential unavailable");
        var packages=jdbc.query("SELECT TABLE_OWNER,TABLE_NAME FROM SYS.ALL_SYNONYMS WHERE OWNER='PUBLIC' AND SYNONYM_NAME='DBMS_CLOUD' AND DB_LINK IS NULL",(r,n)->List.of(r.getString(1),r.getString(2)));
        if(packages.size()!=1)throw new UnsupportedOperationException("DBMS_CLOUD unavailable");
        var pkg=packages.getFirst();
        if(jdbc.queryForList("SELECT PROCEDURE_NAME FROM SYS.ALL_PROCEDURES WHERE OWNER=? AND OBJECT_NAME=? AND PROCEDURE_NAME='CREATE_EXTERNAL_TABLE'",String.class,pkg.get(0),pkg.get(1)).isEmpty())throw new UnsupportedOperationException("CREATE_EXTERNAL_TABLE unavailable");
        return new State(state.user(),state.database(),state.userId(),ProfileHistorySql.object(pkg.get(0),pkg.get(1)));
    }
    public static String sql(String api){return "BEGIN "+api+".CREATE_EXTERNAL_TABLE(table_name => ?, credential_name => ?, file_uri_list => ?, format => ?, column_list => ?); END;";}
    public void create(Input input,State state){
        jdbc.execute((org.springframework.jdbc.core.ConnectionCallback<Void>)c->JdbcNetworkTimeout.execute(c,110000,()->{
            try(var s=c.prepareCall(sql(state.api()))){
                s.setQueryTimeout(90);s.setString(1,input.name());s.setString(2,input.credential());s.setString(3,input.uri());
                s.setString(4,ExternalTableCreation.format(input));s.setString(5,ExternalTableCreation.columns(input));s.execute();return null;
            }catch(SQLException ex){throw new org.springframework.jdbc.UncategorizedSQLException("External table registration",null,ex);}
        }));
    }
    public boolean exists(String name){return !jdbc.queryForList("SELECT TABLE_NAME FROM USER_EXTERNAL_TABLES WHERE TABLE_NAME=?",String.class,name).isEmpty();}
}
