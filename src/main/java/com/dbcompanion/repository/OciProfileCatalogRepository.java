package com.dbcompanion.repository;

import com.dbcompanion.common.db.ProfileHistorySql;
import com.dbcompanion.common.db.JdbcNetworkTimeout;
import com.dbcompanion.model.OciProfileCatalog.*;
import java.sql.Types;
import java.util.*;
import org.springframework.jdbc.core.*;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.json.JsonMapper;

@Repository
public class OciProfileCatalogRepository {
    private final JdbcTemplate jdbc;private final JsonMapper json;
    public OciProfileCatalogRepository(JdbcTemplate jdbc,JsonMapper json){this.jdbc=new JdbcTemplate(Objects.requireNonNull(jdbc.getDataSource()));this.jdbc.setQueryTimeout(30);this.json=json;}
    private String pkg(String name){
        var rows=jdbc.query("SELECT TABLE_OWNER,TABLE_NAME FROM SYS.ALL_SYNONYMS WHERE OWNER='PUBLIC' AND SYNONYM_NAME=? AND DB_LINK IS NULL",(r,i)->ProfileHistorySql.object(r.getString(1),r.getString(2)),name);
        if(rows.size()!=1)throw new IllegalArgumentException("OCI REST package unavailable");return rows.getFirst();
    }
    public static String sql(String cloud,String types){return """
            DECLARE r %s.RESP; h JSON_OBJECT_T;
            BEGIN
              r := %s.SEND_REQUEST(credential_name=>?,uri=>?,method=>'GET',cache=>FALSE);
              ? := %s.GET_RESPONSE_STATUS_CODE(r);
              ? := %s.GET_RESPONSE_TEXT(r);
              h := %s.GET_RESPONSE_HEADERS(r);
              ? := h.get_string('opc-next-page');
            END;
            """.formatted(types,cloud,cloud,cloud,cloud);}
    public Page list(Query query){
        var response=request(query.credential(),com.dbcompanion.model.OciProfileCatalog.uri(query));
        return parse(query.kind(),response.body(),response.nextPage(),json);
    }
    public record RestResponse(String body,String nextPage) {}
    public static final class HttpFailure extends RuntimeException {
        private final int status;
        public HttpFailure(int status){super("OCI catalogue HTTP "+status);this.status=status;}
        public int status(){return status;}
    }
    public RestResponse request(String credential,String uri){
        if(uri==null||!uri.matches("https://(?:identity|generativeai)\\.[a-z]{2}-[a-z]+-[1-9][0-9]?\\.oci\\.oraclecloud\\.com/(?:20160918|20231130)/[^#\\s]*"))
            throw new IllegalArgumentException("Unregistered OCI catalogue endpoint");
        String statement=sql(pkg("DBMS_CLOUD"),pkg("DBMS_CLOUD_TYPES"));
        return jdbc.execute((CallableStatementCreator)c->{var s=c.prepareCall(statement);s.setString(1,credential);s.setString(2,uri);s.registerOutParameter(3,Types.INTEGER);s.registerOutParameter(4,Types.CLOB);s.registerOutParameter(5,Types.VARCHAR);return s;},(CallableStatementCallback<RestResponse>)s->JdbcNetworkTimeout.execute(s.getConnection(),40_000,()->{
          try {
            s.execute();var body=s.getClob(4);
            if(body==null)throw new IllegalArgumentException("Empty OCI catalogue response");
            try{
                if(s.getInt(3)!=200)throw new HttpFailure(s.getInt(3));
                if(body.length()>2_000_000)throw new IllegalArgumentException("OCI catalogue response too large");
                return new RestResponse(body.getSubString(1,(int)body.length()),Objects.toString(s.getString(5),""));
            }finally{body.free();}
          }catch(java.sql.SQLException ex){throw new org.springframework.jdbc.UncategorizedSQLException("OCI catalogue GET",null,ex);}
        }));
    }
    public static Page parse(Kind kind,String body,String next,JsonMapper mapper){
        var root=mapper.readTree(body);var rows=root.isArray()?root:root.path("items");
        if(!rows.isArray()||rows.size()>5000||next.length()>4096||next.chars().anyMatch(c->c<32||c==127))throw new IllegalArgumentException("Invalid OCI catalogue response");
        var items=new ArrayList<Option>();
        for(var row:rows){
            if(kind==Kind.REGIONS){if("READY".equals(row.path("status").asText())){String value=row.path("regionName").asText("");com.dbcompanion.model.OciProfileCatalog.region(value);items.add(new Option(value,value,""));}}
            else if(kind==Kind.COMPARTMENTS){if("ACTIVE".equals(row.path("lifecycleState").asText())){String id=row.path("id").asText("");if(!id.startsWith("ocid1.compartment."))throw new IllegalArgumentException("Invalid compartment identity");items.add(new Option(id,row.path("name").asText(id),""));}}
            else if(kind==Kind.DISCOVERY){
                var regions=new TreeSet<String>();
                for(var location:row.path("availability")){
                    boolean onDemand=false;for(var mode:location.path("servingModes"))if("ON_DEMAND".equals(mode.asText()))onDemand=true;
                    if(onDemand&&"oc1".equals(location.path("realm").asText())&&notRetired(location.path("timeOnDemandRetired").asText(""))){String value=location.path("region").asText("");com.dbcompanion.model.OciProfileCatalog.region(value);regions.add(value);}
                }
                String id=row.path("modelId").asText("");boolean chat=false;for(var cap:row.path("capabilities"))if("CHAT".equals(cap.asText()))chat=true;
                if(chat&&!regions.isEmpty()&&id.matches("[A-Za-z0-9][A-Za-z0-9._:/-]{0,254}"))items.add(new Option(id,id,row.path("vendor").asText(""),List.copyOf(regions)));
            }
            else if("ACTIVE".equals(row.path("lifecycleState").asText())&&"BASE".equals(row.path("type").asText())){
                boolean chat=false;for(var cap:row.path("capabilities"))if("CHAT".equals(cap.asText()))chat=true;
                String id=row.path("id").asText("");if(chat&&id.startsWith("ocid1.generativeaimodel."))items.add(new Option(id,row.path("displayName").asText(id),row.path("vendor").asText("")));
            }
        }
        return new Page(items,next);
    }
    private static boolean notRetired(String value){return value.isEmpty()||java.time.Instant.parse(value).isAfter(java.time.Instant.now());}
}
