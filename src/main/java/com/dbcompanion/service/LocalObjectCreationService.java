package com.dbcompanion.service;

import com.dbcompanion.common.db.*;
import com.dbcompanion.model.AiCreation;
import com.dbcompanion.model.LocalObjectCreation.*;
import com.dbcompanion.model.LocalObjectCreation;
import com.dbcompanion.common.exception.ObjectCreationException;
import java.sql.*;
import java.util.ArrayList;
import org.springframework.stereotype.Service;

/** Owner-local CREATE or explicit ADMIN Resource Principal setup per consumed plan; no automatic retry. */
@Service
public class LocalObjectCreationService {
    private final SessionDataSource source;
    public LocalObjectCreationService(SessionDataSource source){this.source=source;}
    @FunctionalInterface private interface Work<T>{T run(Connection c)throws SQLException;}
    private static RuntimeException setupError(int status,String key){return new com.dbcompanion.common.exception.MetadataEditException(status,key,com.dbcompanion.common.i18n.UiMessages.text("authSetup."+key,key));}
    private <T>T bound(PoolSession session,Input in,boolean writes,Work<T> work){
        synchronized(session){
            AiCreation.scope(session.metadata().info().username(),session.metadata().selectedSchema(),in.schema());
            if(LocalObjectCreation.principal(in.kind())&&!"ADMIN".equals(session.metadata().info().username()))throw setupError(403,"admin");
            source.bind(session.pool(),in.schema());
            boolean completed=false;
            try(var c=source.getConnection()){var result=work.run(c);completed=true;return result;}
            catch(SQLException ex){throw ObjectCreationException.from(ex,completed&&writes?"VERIFY":"PREFLIGHT",completed&&writes);}
            finally{source.clear();}
        }
    }
    private int count(Connection c,String sql,String value)throws SQLException{
        try(var s=c.prepareStatement(sql)){s.setQueryTimeout(15);s.setString(1,value);try(var r=s.executeQuery()){if(!r.next())throw new SQLException("Count result missing");return r.getInt(1);}}
    }
    private void preflight(Connection c,Input in)throws SQLException{
        if(LocalObjectCreation.principal(in.kind())){
            if(in.kind()==Kind.RP_USER){
                targetUserId(c,in);
                if(count(c,"SELECT COUNT(*) FROM DBA_CREDENTIALS WHERE OWNER='ADMIN' AND CREDENTIAL_NAME=? AND UPPER(ENABLED)='TRUE'",in.name())==0)throw setupError(409,"databaseRequired");
            }
            return;
        }
        String sql=LocalObjectCreation.credential(in.kind())?"SELECT COUNT(*) FROM USER_CREDENTIALS WHERE CREDENTIAL_NAME=?":"SELECT COUNT(*) FROM USER_OBJECTS WHERE OBJECT_NAME=?";
        if(count(c,sql,in.name())!=0)throw AiCreation.error(409,"exists");
        if(in.kind()==Kind.FUNCTION&&count(c,"SELECT COUNT(*) FROM SESSION_PRIVS WHERE PRIVILEGE=?","CREATE PROCEDURE")==0)throw new SQLException("CREATE PROCEDURE required","42000",1031);
    }
    private String cloud(Connection c,String name)throws SQLException{
        try(var s=c.prepareStatement("SELECT TABLE_OWNER,TABLE_NAME FROM ALL_SYNONYMS WHERE OWNER='PUBLIC' AND SYNONYM_NAME=? AND DB_LINK IS NULL")){s.setString(1,name);s.setQueryTimeout(15);try(var r=s.executeQuery()){
            if(!r.next())throw new IllegalArgumentException("DBMS_CLOUD not available");
            return ProfileHistorySql.object(r.getString(1),r.getString(2));
        }}
    }
    public Plan preview(PoolSession session,Input in){
        LocalObjectCreation.validate(in);
        return bound(session,in,false,c->{preflight(c,in);var p=LocalObjectCreation.plan(in,creationSql(c,in));return new Plan(p.token(),in,p.sql(),p.expires(),targetUserId(c,in));});
    }
    private Long targetUserId(Connection c,Input in)throws SQLException{
        if(in.kind()!=Kind.RP_USER)return null;
        try(var s=c.prepareStatement("SELECT USER_ID FROM DBA_USERS WHERE USERNAME=? AND ORACLE_MAINTAINED='N' AND COMMON='NO'")){
            s.setQueryTimeout(15);s.setString(1,in.username());try(var r=s.executeQuery()){if(!r.next())throw setupError(409,"userRequired");return r.getLong(1);}
        }
    }
    private String creationSql(Connection c,Input in)throws SQLException{
        if(in.kind()==Kind.FUNCTION)return LocalObjectCreation.functionSql(in);
        if(LocalObjectCreation.vectorCredential(in.kind()))return "BEGIN\n  SYS.DBMS_VECTOR.CREATE_CREDENTIAL(\n    credential_name => :name,\n    params => JSON_OBJECT("+(in.kind()==Kind.VECTOR_OCI?"'user_ocid' VALUE :user_ocid, 'tenancy_ocid' VALUE :tenancy_ocid, 'compartment_ocid' VALUE :compartment_ocid, 'private_key' VALUE :secret, 'fingerprint' VALUE :fingerprint":"'access_token' VALUE :secret")+" RETURNING JSON)\n  );\nEND;";
        if(LocalObjectCreation.principal(in.kind()))return "BEGIN\n  "+cloud(c,"DBMS_CLOUD_ADMIN")+".ENABLE_RESOURCE_PRINCIPAL("+(in.kind()==Kind.RP_USER?"username => :target_user":"")+");\nEND;";
        return "BEGIN\n  "+cloud(c,"DBMS_CLOUD")+".CREATE_CREDENTIAL(\n    credential_name => :name,\n    "+(in.kind()==Kind.OCI_CREDENTIAL?"user_ocid => :user_ocid,\n    tenancy_ocid => :tenancy_ocid,\n    private_key => :secret,\n    fingerprint => :fingerprint":"username => :username,\n    password => :secret")+"\n  );\nEND;";
    }
    public Result create(PoolSession session,Plan plan,String secret){
        var in=plan.input();
        LocalObjectCreation.validate(in);
        String value=LocalObjectCreation.credential(in.kind())?LocalObjectCreation.secret(in.kind(),secret):"";
        return bound(session,in,true,c->{
            preflight(c,in);
            if(!java.util.Objects.equals(plan.targetUserId(),targetUserId(c,in)))throw setupError(409,"userChanged");
            boolean submitted=false;String stage="PREFLIGHT";
            try{
            if(LocalObjectCreation.principal(in.kind())){
                try(var s=c.prepareCall("BEGIN "+cloud(c,"DBMS_CLOUD_ADMIN")+".ENABLE_RESOURCE_PRINCIPAL("+(in.kind()==Kind.RP_USER?"username=>?":"")+"); END;")){
                    s.setQueryTimeout(45);if(in.kind()==Kind.RP_USER)s.setString(1,in.username());submitted=true;stage="ENABLE";s.execute();
                }
                stage="VERIFY";
                boolean enabled=in.kind()==Kind.RP_DATABASE?count(c,"SELECT COUNT(*) FROM DBA_CREDENTIALS WHERE OWNER='ADMIN' AND CREDENTIAL_NAME=? AND UPPER(ENABLED)='TRUE'",in.name())==1:count(c,"SELECT COUNT(*) FROM DBA_TAB_PRIVS WHERE OWNER='ADMIN' AND TABLE_NAME='OCI$RESOURCE_PRINCIPAL' AND GRANTEE=?",in.username())>0;
                return new Result(in.name(),enabled?"ENABLED":"UNCONFIRMED",enabled,java.util.List.of());
            }
            if(LocalObjectCreation.credential(in.kind())){
                if(LocalObjectCreation.vectorCredential(in.kind())){
                    var params=new java.util.LinkedHashMap<String,String>();
                    if(in.kind()==Kind.VECTOR_OCI){params.put("user_ocid",in.userOcid());params.put("tenancy_ocid",in.tenancyOcid());params.put("compartment_ocid",in.compartmentOcid());params.put("private_key",value);params.put("fingerprint",in.fingerprint());}
                    else params.put("access_token",value);
                    try(var s=c.prepareCall("BEGIN SYS.DBMS_VECTOR.CREATE_CREDENTIAL(?, JSON(?)); END;")){
                        s.setQueryTimeout(45);s.setString(1,in.name());s.setString(2,tools.jackson.databind.json.JsonMapper.builder().build().writeValueAsString(params));submitted=true;stage="CREATE";s.execute();
                    }finally{params.clear();}
                    stage="VERIFY";boolean exists=count(c,"SELECT COUNT(*) FROM USER_CREDENTIALS WHERE CREDENTIAL_NAME=?",in.name())==1;
                    return new Result(in.name(),exists?"CREATED":"UNCONFIRMED",exists,java.util.List.of());
                }
                boolean signing=in.kind()==Kind.OCI_CREDENTIAL;
                try(var s=c.prepareCall("BEGIN "+cloud(c,"DBMS_CLOUD")+".CREATE_CREDENTIAL(credential_name=>?,"+(signing?"user_ocid=>?,tenancy_ocid=>?,private_key=>?,fingerprint=>?":"username=>?,password=>?")+"); END;")){
                    s.setQueryTimeout(45);s.setString(1,in.name());
                    if(signing){s.setString(2,in.userOcid());s.setString(3,in.tenancyOcid());s.setString(4,value);s.setString(5,in.fingerprint());}
                    else{s.setString(2,in.username());s.setString(3,value);}
                    submitted=true;stage="CREATE";s.execute();
                }
                stage="VERIFY";
                boolean exists=count(c,"SELECT COUNT(*) FROM USER_CREDENTIALS WHERE CREDENTIAL_NAME=?",in.name())==1;
                return new Result(in.name(),exists?"CREATED":"UNCONFIRMED",exists,java.util.List.of());
            }
            try(var s=c.createStatement()){s.setQueryTimeout(45);submitted=true;stage="CREATE";s.execute(plan.sql());}
            catch(SQLException ex){if(ex.getErrorCode()!=24344)throw ex;}
            stage="VERIFY";
            String status="UNCONFIRMED";
            try(var s=c.prepareStatement("SELECT STATUS FROM USER_OBJECTS WHERE OBJECT_NAME=? AND OBJECT_TYPE='FUNCTION'")){
                s.setQueryTimeout(15);s.setString(1,in.name());try(var r=s.executeQuery()){if(r.next())status=r.getString(1);}
            }
            var errors=new ArrayList<String>();
            try(var s=c.prepareStatement("SELECT LINE,POSITION,TEXT FROM USER_ERRORS WHERE NAME=? AND TYPE='FUNCTION' ORDER BY SEQUENCE FETCH FIRST 50 ROWS ONLY")){
                s.setQueryTimeout(15);s.setString(1,in.name());try(var r=s.executeQuery()){while(r.next())errors.add(r.getInt(1)+":"+r.getInt(2)+" "+r.getString(3));}
            }
            return new Result(in.name(),status,"VALID".equals(status),errors);
            }catch(SQLException ex){throw ObjectCreationException.from(ex,stage,submitted);}
        });
    }
}
