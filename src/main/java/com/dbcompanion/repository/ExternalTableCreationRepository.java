package com.dbcompanion.repository;

import com.dbcompanion.model.ExternalTableCreation;
import java.util.Objects;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class ExternalTableCreationRepository {
    private final JdbcTemplate jdbc;
    public ExternalTableCreationRepository(JdbcTemplate source){
        jdbc=new JdbcTemplate(Objects.requireNonNull(source.getDataSource()));jdbc.setQueryTimeout(60);
    }
    public boolean objectExists(String name){
        Integer count=jdbc.queryForObject("SELECT COUNT(*) FROM SYS.USER_OBJECTS WHERE OBJECT_NAME = ?",Integer.class,name);
        return count!=null&&count>0;
    }
    public boolean credentialExists(String name){
        Integer count=jdbc.queryForObject("SELECT COUNT(*) FROM SYS.USER_CREDENTIALS WHERE CREDENTIAL_NAME = ?",Integer.class,name);
        return count!=null&&count>0;
    }
    /** ALL_PROCEDURES does not list the service-owned package on Autonomous Database; check the public synonym. Missing EXECUTE surfaces as the call's ORA error. */
    public boolean apiVisible(){
        Integer count=jdbc.queryForObject("SELECT COUNT(*) FROM SYS.ALL_SYNONYMS WHERE OWNER = 'PUBLIC' AND SYNONYM_NAME = 'DBMS_CLOUD' AND DB_LINK IS NULL",Integer.class);
        return count!=null&&count>0;
    }
    public boolean externalTableExists(String name){
        Integer count=jdbc.queryForObject("SELECT COUNT(*) FROM SYS.USER_EXTERNAL_TABLES WHERE TABLE_NAME = ?",Integer.class,name);
        return count!=null&&count>0;
    }
    public void create(ExternalTableCreation.Prepared plan){
        jdbc.update(ExternalTableCreation.CALL,plan.table(),plan.credential(),plan.uris(),plan.columns(),plan.format());
    }
}
