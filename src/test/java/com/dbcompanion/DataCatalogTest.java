package com.dbcompanion;

import com.dbcompanion.model.SemanticContext;
import com.dbcompanion.repository.MountedCatalogsRepository;
import java.lang.reflect.InvocationHandler;
import java.lang.reflect.Proxy;
import java.sql.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.AbstractDataSource;
import tools.jackson.databind.json.JsonMapper;
import static org.assertj.core.api.Assertions.*;

class DataCatalogTest {
    private static final String CONFIG="""
        {"provider":"alation","scope":"object","source_endpoint":"https://catalog.example.com/api",
         "credential_name":"LAB_CRED","data_source_name":"Lab"}
        """;
    private static void validate(String config){
        SemanticContext.validate(new SemanticContext.Create("APP","CAT","catalog",config,"",true));
    }
    @Test void catalogCanUseGlobalTermsOrObjectMetadata(){
        validate(CONFIG);
        validate(CONFIG.replace("alation","informatica").replace("object","all"));
        String noSource=CONFIG.replace(",\"data_source_name\":\"Lab\"","");
        validate(noSource.replace("object","global"));
        for(String bad:List.of(noSource,noSource.replace("object","all"),CONFIG.replace("alation","oci"),
            CONFIG.replace("LAB_CRED","bad credential"),CONFIG.replace("https:","http:"),
            CONFIG.replace("catalog.example","a:b@catalog.example"),CONFIG.replace("/api","/api?token=value"),
            CONFIG.replace("Lab"," "),CONFIG.replace("}",",\"password\":\"invalid\"}"),
            CONFIG.replace("}",",\"provider\":\"informatica\"}"))){
            assertThatThrownBy(()->validate(bad)).isInstanceOf(RuntimeException.class);
        }
        assertThatThrownBy(()->SemanticContext.validate(new SemanticContext.Create("APP","CAT","catalog",CONFIG,"",false)))
            .isInstanceOf(RuntimeException.class);
    }
    private final List<String> statements=new ArrayList<>();
    private boolean denied;
    private static <T>T mock(Class<T> type,InvocationHandler handler){
        return type.cast(Proxy.newProxyInstance(type.getClassLoader(),new Class<?>[]{type},handler));
    }
    private ResultSet result(String sql)throws SQLException{
        statements.add(sql);
        boolean connections=sql.contains("ALL_DCAT_CONNECTIONS");
        if(denied&&connections)throw new SQLException("private detail","42000",942);
        List<List<String>> rows=sql.contains("SYS.ALL_SYNONYMS")?List.of():connections
            ?List.of(List.of("private-id-2","same","west")):
            List.of(List.of("private-id-1","same","west"),List.of("private-id-2","same","west"));
        int[] index={-1};
        return mock(ResultSet.class,(p,m,a)->switch(m.getName()){
            case "next"->++index[0]<rows.size();
            case "getString"->rows.get(index[0]).get((int)a[0]-1);
            case "close"->null;
            default->throw new AssertionError(m.getName());
        });
    }
    private PreparedStatement statement(String sql){
        return mock(PreparedStatement.class,(p,m,a)->switch(m.getName()){
            case "executeQuery"->result(sql==null?(String)a[0]:sql);
            case "setQueryTimeout","setString","setObject","close","getWarnings"->null;
            default->throw new AssertionError(m.getName());
        });
    }
    private final MountedCatalogsRepository repository=new MountedCatalogsRepository(new JdbcTemplate(new AbstractDataSource(){
        @Override public Connection getConnection(){
            return mock(Connection.class,(p,m,a)->switch(m.getName()){
                case "prepareStatement"->statement((String)a[0]);
                case "createStatement"->statement(null);
                case "close"->null;
                default->throw new AssertionError(m.getName());
            });
        }
        @Override public Connection getConnection(String user,String password){throw new AssertionError();}
    }));
    @Test void localCatalogsMatchOnIdentityAndDoNotExposeIds(){
        var overview=repository.dataCatalogs(false);
        assertThat(overview.accessible().items()).extracting("registered").containsExactly(false,true);
        assertThat(overview.connections().items()).hasSize(1);
        assertThat(new JsonMapper().writeValueAsString(overview)).doesNotContain("private-id");
        assertThat(statements).allMatch(s->s.startsWith("SELECT ")&&!s.contains("CREDENTIAL")&&!s.contains("ENDPOINT"));
        assertThat(statements).anyMatch(s->s.contains("ALL_DCAT_LOCAL_ACCESSIBLE_CATALOGS"));
    }
    @Test void unavailableConnectionListDoesNotImplyUnregisteredCatalogs(){
        denied=true;
        var overview=repository.dataCatalogs(true);
        assertThat(overview.connections().status()).isEqualTo("ACCESS_REQUIRED");
        assertThat(overview.accessible().items()).hasSize(2).allMatch(row->row.registered()==null);
        assertThat(overview.accessible().source()).isEqualTo("ALL_DCAT_GLOBAL_ACCESSIBLE_CATALOGS");
        assertThat(overview.toString()).doesNotContain("private");
    }
}
