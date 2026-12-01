package com.dbcompanion;

import com.dbcompanion.model.BusinessGlossary;
import com.dbcompanion.repository.BusinessGlossaryRepository;
import com.dbcompanion.repository.BusinessGlossaryHistoryRepository;
import java.lang.reflect.Proxy;
import java.sql.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.AbstractDataSource;
import org.springframework.test.util.ReflectionTestUtils;
import tools.jackson.databind.json.JsonMapper;
import static org.assertj.core.api.Assertions.*;

class BusinessGlossarySaveReadbackTest {
    @Test void newRevisionReadbackDoesNotRevalidateHistoryForEverySavedTerm() throws Exception {
        var sqls=new ArrayList<String>();
        var definition=new java.util.concurrent.atomic.AtomicReference<>("Delivery definition");
        var criteria=new java.util.concurrent.atomic.AtomicReference<>("Arrival time");
        String id="11111111-1111-1111-1111-111111111111";
        var source=new AbstractDataSource(){
            @Override public Connection getConnection(){return proxy(Connection.class,(p,m,a)->{
                if(m.getName().equals("prepareStatement")){
                    sqls.add((String)a[0]);
                    return proxy(PreparedStatement.class,(s,method,args)->{
                        if(method.getName().equals("executeUpdate"))return 1;
                        if(method.getName().equals("executeQuery")){
                            boolean[] next={true};
                            return proxy(ResultSet.class,(r,read,key)->switch(read.getName()){
                                case "next" -> {boolean value=next[0];next[0]=false;yield value;}
                                case "getString" -> switch((String)key[0]){
                                    case "TERM_ID" -> id;
                                    case "TERM_TEXT" -> "Delivery";
                                    case "ENABLED_YN" -> "Y";
                                    case "UPDATED_AT" -> "2026-01-01";
                                    default -> throw new AssertionError(key[0]);
                                };
                                case "getLong" -> 2L;
                                case "getCharacterStream" -> new java.io.StringReader(switch((String)key[0]){
                                    case "ALIASES_JSON" -> "[]";
                                    case "DEFINITION_TEXT" -> definition.get();
                                    case "SQL_CRITERIA" -> criteria.get();
                                    default -> throw new AssertionError(key[0]);
                                });
                                default -> empty(read.getReturnType());
                            });
                        }
                        return empty(method.getReturnType());
                    });
                }
                return empty(m.getReturnType());
            });}
            @Override public Connection getConnection(String user,String password){throw new AssertionError("Unexpected authentication");}
        };
        var jdbc=new JdbcTemplate(source);var json=new JsonMapper();
        var repository=new BusinessGlossaryRepository(jdbc,json);
        var history=new BusinessGlossaryHistoryRepository(jdbc,null,json){
            @Override public BusinessGlossary.Term enrich(String owner,BusinessGlossary.Term term){throw new AssertionError("New revision history does not exist until append");}
        };
        ReflectionTestUtils.setField(repository,"history",history);
        var saved=repository.save("APP",id,1,new BusinessGlossary.Draft("Delivery",List.of(),"Delivery definition","Arrival time",true));
        assertThat(saved.revision()).isEqualTo(2);assertThat(saved.enabled()).isTrue();
        assertThat(sqls).hasSize(2);assertThat(sqls.get(0)).startsWith("UPDATE ");assertThat(sqls.get(1)).startsWith("SELECT * FROM ");
        assertThat(sqls.get(0)).contains("COALESCE(TO_CLOB(?),EMPTY_CLOB())");
        criteria.set("");
        assertThat(repository.save("APP",id,1,new BusinessGlossary.Draft("Delivery",List.of(),"Delivery definition","",true)).criteria()).isEmpty();
        definition.set("x".repeat(4001));
        assertThatThrownBy(()->repository.save("APP",id,1,new BusinessGlossary.Draft("Delivery",List.of(),"Delivery definition","",true))).hasMessageContaining("한도");
    }
    @SuppressWarnings("unchecked")
    private static <T> T proxy(Class<T> type,java.lang.reflect.InvocationHandler handler){return (T)Proxy.newProxyInstance(type.getClassLoader(),new Class<?>[]{type},handler);}
    private static Object empty(Class<?> type){
        if(type==boolean.class)return false;if(type==int.class)return 0;if(type==long.class)return 0L;return null;
    }
}
