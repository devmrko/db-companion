package com.dbcompanion.repository;

import com.dbcompanion.model.DdsLogonRole.*;
import com.dbcompanion.model.DdsManagement;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class DdsLogonRoleRepository {
    private final JdbcTemplate jdbc;
    public DdsLogonRoleRepository(JdbcTemplate template){jdbc=new JdbcTemplate(Objects.requireNonNull(template.getDataSource()));jdbc.setQueryTimeout(15);}
    public List<String> dataRoles(){
        // Mapped roles are enabled by the authenticated IAM identity, not ENABLED_BY_DEFAULT.
        var roles=jdbc.queryForList("SELECT DATA_ROLE FROM SYS.DBA_DATA_ROLES WHERE MAPPED_TO IS NOT NULL OR (MAPPED_TO IS NULL AND ENABLED_BY_DEFAULT=TRUE) ORDER BY DATA_ROLE FETCH FIRST 501 ROWS ONLY",String.class);
        DdsManagement.require(roles.size()<=500,"limit");return List.copyOf(roles);
    }
    private int count(String sql,Object... values){return Objects.requireNonNull(jdbc.queryForObject(sql,Integer.class,values));}
    public State inspect(Draft draft){
        DdsManagement.id(draft.databaseRole());DdsManagement.id(draft.dataRole());
        var roles=jdbc.query("SELECT ORACLE_MAINTAINED,COMMON,AUTHENTICATION_TYPE FROM SYS.DBA_ROLES WHERE ROLE=?",(r,n)->List.of(r.getString(1),r.getString(2),r.getString(3)),draft.databaseRole());
        DdsManagement.require(roles.size()<=1,"unsupported");boolean exists=!roles.isEmpty();
        if(!exists)DdsManagement.require(count("SELECT COUNT(*) FROM SYS.DBA_USERS WHERE USERNAME=?",draft.databaseRole())==0&&!dataRoles().contains(draft.databaseRole()),"exists");
        var system=jdbc.query("SELECT PRIVILEGE,ADMIN_OPTION FROM SYS.DBA_SYS_PRIVS WHERE GRANTEE=?",(r,n)->Map.entry(r.getString(1),r.getString(2)),draft.databaseRole());
        boolean sessionGranted=system.stream().anyMatch(p->p.getKey().equals("CREATE SESSION"));
        boolean safe=!exists||(roles.getFirst().equals(List.of("N","NO","NONE"))
                &&system.stream().allMatch(p->p.getKey().equals("CREATE SESSION")&&p.getValue().equals("NO"))
                &&count("SELECT COUNT(*) FROM SYS.DBA_TAB_PRIVS WHERE GRANTEE=?",draft.databaseRole())==0
                &&count("SELECT COUNT(*) FROM SYS.DBA_COL_PRIVS WHERE GRANTEE=?",draft.databaseRole())==0
                &&count("SELECT COUNT(*) FROM SYS.DBA_SCHEMA_PRIVS WHERE GRANTEE=?",draft.databaseRole())==0
                &&count("SELECT COUNT(*) FROM SYS.DBA_ROLE_PRIVS WHERE GRANTEE=?",draft.databaseRole())==0);
        boolean linked=com.dbcompanion.model.DdsLogonRole.linked(jdbc.query("SELECT START_TIME,END_TIME FROM SYS.DBA_DATA_ROLE_GRANTS WHERE DATA_ROLE=? AND ROLE_TYPE='DATABASE ROLE' AND GRANTEE=? AND GRANTEE_TYPE='DATA ROLE'",(r,n)->new ConnectionGrant(r.getString(1),r.getString(2)),draft.databaseRole(),draft.dataRole()));
        var permissions=new HashSet<>(jdbc.queryForList("SELECT PRIVILEGE FROM SESSION_PRIVS",String.class));
        boolean canGrantSession=permissions.contains("GRANT ANY PRIVILEGE")||count("SELECT COUNT(*) FROM SYS.DBA_SYS_PRIVS WHERE GRANTEE='ADMIN' AND PRIVILEGE='CREATE SESSION' AND ADMIN_OPTION='YES'")>0;
        boolean canGrantRole=permissions.contains("GRANT ANY ROLE")||count("SELECT COUNT(*) FROM SYS.DBA_ROLE_PRIVS WHERE GRANTEE='ADMIN' AND GRANTED_ROLE=? AND ADMIN_OPTION='YES'",draft.databaseRole())>0;
        return new State(exists,safe,sessionGranted,linked,dataRoles().contains(draft.dataRole()),permissions.contains("CREATE ROLE"),canGrantSession,canGrantRole);
    }
    public void execute(String sql){jdbc.execute(sql);}
}
