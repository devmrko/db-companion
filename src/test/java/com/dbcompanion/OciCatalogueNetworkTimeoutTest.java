package com.dbcompanion;

import com.dbcompanion.repository.OciProfileCatalogRepository;
import java.lang.reflect.Proxy;
import java.sql.*;
import java.util.*;
import javax.sql.rowset.serial.SerialClob;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.AbstractDataSource;
import static org.assertj.core.api.Assertions.*;

class OciCatalogueNetworkTimeoutTest {
    int timeout=15000, executions;
    boolean fail;
    final List<Integer> changes=new ArrayList<>();
    Connection connection;
    Object defaults(Class<?> type){return type==boolean.class?false:type==int.class?0:null;}
    @Test void catalogueAllowsStatementBudgetAndRestoresPooledNetworkTimeoutOnSuccessAndFailure() {
        connection=(Connection)Proxy.newProxyInstance(Connection.class.getClassLoader(),new Class[]{Connection.class},(p,m,a)->switch(m.getName()){
            case "getNetworkTimeout"->timeout;
            case "setNetworkTimeout"->{timeout=(int)a[1];changes.add(timeout);yield null;}
            case "prepareStatement"->prepared();
            case "prepareCall"->call();
            default->defaults(m.getReturnType());
        });
        var ds=new AbstractDataSource(){@Override public Connection getConnection(){return connection;}@Override public Connection getConnection(String u,String p){return connection;}};
        var repository=new OciProfileCatalogRepository(new JdbcTemplate(ds),new tools.jackson.databind.json.JsonMapper());
        String uri="https://generativeai.us-ashburn-1.oci.oraclecloud.com/20231130/modelDiscovery?compartmentId=demo";
        assertThat(repository.request("OCI$RESOURCE_PRINCIPAL",uri).body()).isEqualTo("{}");
        assertThat(timeout).isEqualTo(15000);
        fail=true;
        assertThatThrownBy(()->repository.request("OCI$RESOURCE_PRINCIPAL",uri)).isInstanceOf(org.springframework.dao.DataAccessException.class);
        assertThat(timeout).isEqualTo(15000);
        assertThat(changes).containsExactly(40000,15000,40000,15000);
        assertThat(executions).isEqualTo(2);
    }
    PreparedStatement prepared(){
        return (PreparedStatement)Proxy.newProxyInstance(PreparedStatement.class.getClassLoader(),new Class[]{PreparedStatement.class},(p,m,a)->switch(m.getName()){
            case "executeQuery"->rows();default->defaults(m.getReturnType());
        });
    }
    ResultSet rows(){
        int[] cursor={0};
        return (ResultSet)Proxy.newProxyInstance(ResultSet.class.getClassLoader(),new Class[]{ResultSet.class},(p,m,a)->switch(m.getName()){
            case "next"->cursor[0]++==0;case "getString"->(int)a[0]==1?"SYS":"DBMS_CLOUD";default->defaults(m.getReturnType());
        });
    }
    CallableStatement call(){
        return (CallableStatement)Proxy.newProxyInstance(CallableStatement.class.getClassLoader(),new Class[]{CallableStatement.class},(p,m,a)->switch(m.getName()){
            case "getConnection"->connection;
            case "setQueryTimeout"->{assertThat((int)a[0]).isEqualTo(30);yield null;}
            case "execute"->{executions++;assertThat(timeout).isEqualTo(40000);if(fail)throw new SQLException("ORA-18730: Interrupted IO error.","08006",18730);yield false;}
            case "getClob"->new SerialClob("{}".toCharArray());case "getInt"->200;case "getString"->"";
            default->defaults(m.getReturnType());
        });
    }
}
