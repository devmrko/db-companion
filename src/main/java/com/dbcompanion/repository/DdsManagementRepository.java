package com.dbcompanion.repository;

import com.dbcompanion.model.DdsManagement.*;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.stereotype.Repository;

@Repository
public class DdsManagementRepository {
    private final JdbcTemplate jdbc;
    public DdsManagementRepository(JdbcTemplate template){jdbc=new JdbcTemplate(Objects.requireNonNull(template.getDataSource()));jdbc.setQueryTimeout(15);}
    private List<Map<String,String>> rows(String sql,Object... args){
        return jdbc.query(sql,ps->{for(int i=0;i<args.length;i++)ps.setObject(i+1,args[i]);},(rs,n)->{
            if(n>=5000)throw new Failure("limit");var row=new TreeMap<String,String>();var meta=rs.getMetaData();
            for(int i=1;i<=meta.getColumnCount();i++)row.put(meta.getColumnLabel(i),rs.getString(i));return Collections.unmodifiableMap(row);
        });
    }
    public State state(String owner){
        var roles=rows("SELECT * FROM SYS.DBA_DATA_ROLES ORDER BY DATA_ROLE FETCH FIRST 5001 ROWS ONLY");
        var grants=rows("SELECT * FROM SYS.ALL_DATA_GRANTS WHERE OWNER = ? ORDER BY GRANT_NAME, PRIVILEGE, COLUMN_NAME, GRANTEE FETCH FIRST 5001 ROWS ONLY",owner);
        var columns=rows("SELECT c.TABLE_NAME,c.COLUMN_NAME,c.DATA_TYPE FROM ALL_TAB_COLUMNS c JOIN ALL_TABLES t ON t.OWNER=c.OWNER AND t.TABLE_NAME=c.TABLE_NAME WHERE c.OWNER=? AND t.NESTED='NO' AND t.SECONDARY='N' ORDER BY c.TABLE_NAME,c.COLUMN_ID FETCH FIRST 5001 ROWS ONLY",owner);
        var privileges=privileges(owner);
        return new State(roles,grants,columns,privileges,
                "ADMIN".equals(owner)?rows("SELECT APPLICATION_NAME,MAPPED_TO FROM SYS.DBA_APPLICATION_IDENTITIES ORDER BY APPLICATION_NAME FETCH FIRST 5001 ROWS ONLY"):List.of());
    }
    public Set<String> privileges(String owner){
        com.dbcompanion.model.DdsManagement.id(owner);
        var privileges=new TreeSet<>(jdbc.queryForList("SELECT PRIVILEGE FROM SESSION_PRIVS",String.class));
        privileges.addAll(jdbc.queryForList("SELECT PRIVILEGE FROM SESSION_SCHEMA_PRIVS WHERE SCHEMA = ?",String.class,owner));
        return Collections.unmodifiableSet(privileges);
    }
    public void execute(String sql){jdbc.execute((ConnectionCallback<Void>)c->{try(var statement=c.createStatement()){statement.setQueryTimeout(30);statement.execute(sql);}return null;});}
    /** ADMIN metadata only; the probe itself must use the independently authenticated end user. */
    public List<String> probeOwners(){
        var owners=jdbc.queryForList("SELECT USERNAME FROM SYS.DBA_USERS WHERE ORACLE_MAINTAINED='N' AND COMMON='NO' AND USERNAME NOT IN ('ADMIN','SYS','SYSTEM','PUBLIC') ORDER BY USERNAME FETCH FIRST 501 ROWS ONLY",String.class);
        com.dbcompanion.model.DdsManagement.require(owners.size()<=500,"limit");return List.copyOf(owners);
    }
    public List<String> probeTables(String owner){
        com.dbcompanion.model.DdsManagement.id(owner);
        var tables=jdbc.queryForList("SELECT TABLE_NAME FROM SYS.DBA_TABLES WHERE OWNER=? AND NESTED='NO' AND SECONDARY='N' AND TEMPORARY='N' ORDER BY TABLE_NAME FETCH FIRST 5001 ROWS ONLY",String.class,owner);
        com.dbcompanion.model.DdsManagement.require(tables.size()<=5000,"limit");return List.copyOf(tables);
    }
    public String memoryProbeTable(String store){
        com.dbcompanion.model.DdsManagement.id(store);
        Integer n=jdbc.queryForObject("SELECT COUNT(*) FROM USER_AGENT_MEMORY_STORES WHERE MEMORY_STORE_NAME=? AND SCHEMA_VERSION='plsql-001'",Integer.class,store);
        com.dbcompanion.model.DdsManagement.require(n!=null&&n==1,"unsupported");
        return store+"_MEMORY";
    }
    public Map<String,String> runtimeReadiness(){
        var result=new LinkedHashMap<String,String>();
        result.put("domainStatus","UNVERIFIED");
        result.put("configuredDomainUrl","");
        result.put("groupDirectoryStatus","UNAVAILABLE");
        result.put("groupDirectoryReason","DIRECTORY_LOOKUP_NOT_IMPLEMENTED");
        try{
            String type=jdbc.queryForObject("SELECT VALUE FROM V$PARAMETER WHERE NAME='identity_provider_type'",String.class);
            result.put("provider",Objects.toString(type,"UNSET"));
            String config=jdbc.queryForObject("SELECT VALUE FROM V$PARAMETER WHERE NAME='identity_provider_oauth_config'",String.class);
            result.put("oauthConfig",config==null||config.isBlank()?"MISSING":"PRESENT");
            result.putAll(domainContext(config));
        }catch(RuntimeException ex){result.put("oauthConfig","UNVERIFIED "+CredentialCatalogRepository.error(ex));}
        try{
            Integer count=jdbc.queryForObject("SELECT COUNT(*) FROM USER_CREDENTIALS WHERE CREDENTIAL_NAME='OCI_IAM_DOMAIN_DB_CRED$'",Integer.class);
            result.put("signingCredential",count!=null&&count==1?"PRESENT":"MISSING");
        }catch(RuntimeException ex){result.put("signingCredential","UNVERIFIED "+CredentialCatalogRepository.error(ex));}
        return result;
    }
    /** Configuration context only: this neither contacts IAM nor proves directory access. */
    public static Map<String,String> domainContext(String config){
        if(config==null||config.isBlank())return Map.of("domainStatus","MISSING","configuredDomainUrl","");
        try{
            var root=new tools.jackson.databind.json.JsonMapper().readTree(config);
            if(root==null||!root.isObject())throw new IllegalArgumentException("Invalid OAuth configuration");
            var value=root.path("domain_url");
            if(value.isMissingNode()||value.isNull())return Map.of("domainStatus","MISSING","configuredDomainUrl","");
            if(!value.isString())throw new IllegalArgumentException("Invalid domain URL");
            String url=value.asText();
            if(url.isBlank())return Map.of("domainStatus","MISSING","configuredDomainUrl","");
            var uri=java.net.URI.create(url);
            if(url.length()>2048||!"https".equalsIgnoreCase(uri.getScheme())||uri.getHost()==null
                    ||uri.getUserInfo()!=null||uri.getRawQuery()!=null||uri.getRawFragment()!=null
                    ||(uri.getPort()!=-1&&uri.getPort()!=443)
                    ||!(uri.getRawPath().isEmpty()||"/".equals(uri.getRawPath())))
                throw new IllegalArgumentException("Invalid domain URL");
            return Map.of("domainStatus","CONFIGURED","configuredDomainUrl",url);
        }catch(RuntimeException ex){return Map.of("domainStatus","UNVERIFIED","configuredDomainUrl","");}
    }
    public com.dbcompanion.model.DdsIdentity.State identities(){
        return new com.dbcompanion.model.DdsIdentity.State(
                rows("SELECT USERNAME,ACCOUNT_STATUS,AUTHENTICATION_TYPE,SCHEMA,START_TIME,END_TIME FROM SYS.DBA_END_USERS ORDER BY USERNAME FETCH FIRST 5001 ROWS ONLY"),
                rows("SELECT DATA_ROLE,MAPPED_TO,ENABLED_BY_DEFAULT FROM SYS.DBA_DATA_ROLES ORDER BY DATA_ROLE FETCH FIRST 5001 ROWS ONLY"),
                rows("SELECT DATA_ROLE,ROLE_TYPE,GRANTEE,GRANTEE_TYPE,START_TIME,END_TIME FROM SYS.DBA_DATA_ROLE_GRANTS ORDER BY GRANTEE,DATA_ROLE FETCH FIRST 5001 ROWS ONLY"),
                new TreeSet<>(jdbc.queryForList("SELECT PRIVILEGE FROM SESSION_PRIVS",String.class)));
    }
}
