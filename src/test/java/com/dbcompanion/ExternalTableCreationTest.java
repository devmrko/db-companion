package com.dbcompanion;

import com.dbcompanion.model.ExternalTableCreation;
import com.dbcompanion.model.ExternalTableCreation.*;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.*;

class ExternalTableCreationTest {
    @Test void columnsAreParsedIntoACanonicalBoundedList(){
        assertThat(ExternalTableCreation.columns("id number\nname  varchar2( 100 char )\namount NUMBER(10, 2), created date"))
            .isEqualTo("ID NUMBER, NAME VARCHAR2(100 CHAR), AMOUNT NUMBER(10,2), CREATED DATE");
        for(String bad:List.of("","ID","ID NUMBER)); DROP TABLE X","ID NUMBER, ID DATE","\"ID\" NUMBER","ID VARCHAR2","ID XMLTYPE","1ID NUMBER"))
            assertThatThrownBy(()->ExternalTableCreation.columns(bad)).isInstanceOf(IllegalArgumentException.class);
    }
    @Test void onlyHttpsUrisWithHostsAreAccepted(){
        assertThat(ExternalTableCreation.uris("https://objectstorage.r.oraclecloud.com/n/ns/b/b/o/a.csv,\nhttps://h.example/p/x/o/b.csv")).hasSize(2);
        for(String bad:List.of("","http://h/x","file:///etc/passwd","https://h/x y","https://h/x'","https:///x"))
            assertThatThrownBy(()->ExternalTableCreation.uris(bad)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(()->ExternalTableCreation.uris("https://h/a,".repeat(21))).isInstanceOf(IllegalArgumentException.class);
    }
    @Test void formatAndNamesAreFixedJsonAndIdentifiers(){
        assertThat(ExternalTableCreation.format(Format.CSV,"COMMA",true)).isEqualTo("{\"type\":\"csv\",\"delimiter\":\",\",\"skipheaders\":\"1\"}");
        assertThat(ExternalTableCreation.format(Format.CSV,"TAB",false)).isEqualTo("{\"type\":\"csv\",\"delimiter\":\"X'9'\"}");
        assertThat(ExternalTableCreation.format(Format.PARQUET,null,true)).isEqualTo("{\"type\":\"parquet\"}");
        assertThatThrownBy(()->ExternalTableCreation.format(Format.CSV,"\"",false)).isInstanceOf(IllegalArgumentException.class);
        assertThat(ExternalTableCreation.name(" sales_ext ")).isEqualTo("SALES_EXT");
        assertThat(ExternalTableCreation.credential(" ")).isNull();
        for(String bad:List.of("A B","A;B","한글","A".repeat(129)))assertThatThrownBy(()->ExternalTableCreation.name(bad)).isInstanceOf(IllegalArgumentException.class);
    }
    @Test void previewHidesUriPathsAndCallBindsEveryValue(){
        String sql=ExternalTableCreation.previewSql("T","CRED",List.of("https://objectstorage.r.oraclecloud.com/p/SECRET/n/ns/b/b/o/a.csv"),"ID NUMBER","{\"type\":\"csv\"}");
        assertThat(sql).contains("DBMS_CLOUD.CREATE_EXTERNAL_TABLE","table_name => 'T'","credential_name => 'CRED'","https://objectstorage.r.oraclecloud.com/[redacted]").doesNotContain("SECRET");
        assertThat(ExternalTableCreation.previewSql("T",null,List.of("https://h/x"),"ID NUMBER","{}")).contains("credential_name => NULL");
        assertThat(ExternalTableCreation.CALL).doesNotContain("'").contains("table_name => ?","file_uri_list => ?","column_list => ?","format => ?");
    }
    @Test void confirmationIsOneUseExactAndExpires(){
        var state=new ExternalTableCreation.State();var now=Instant.parse("2026-12-01T00:00:00Z");
        var plan=new Prepared(new Preview("t","T","T","sql"),"T",null,"https://h/x","ID NUMBER","{}",now.plusSeconds(300));
        state.prepare(plan);assertThatThrownBy(()->state.consume("t","t",now)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(()->state.consume("t","T",now)).isInstanceOf(IllegalArgumentException.class);
        state.prepare(plan);assertThat(state.consume("t","T",now).table()).isEqualTo("T");
        state.prepare(new Prepared(plan.view(),"T",null,"u","c","f",now));assertThatThrownBy(()->state.consume("t","T",now)).isInstanceOf(IllegalArgumentException.class);
    }
    @Test void failureKeepsOracleTextButHidesUrlPaths(){
        var ex=new RuntimeException(new java.sql.SQLException("ORA-20000: ORA-06564: Object DATA_PUMP_DIR does not exist\nORA-06512: at \"X\", line 1 https://docs.oracle.com/error-help/db/ora-20000/",null,20000));
        assertThat(ExternalTableCreation.failure(ex)).isEqualTo("ORA-20000: ORA-06564: Object DATA_PUMP_DIR does not exist");
        var par=new java.sql.SQLException("ORA-20404: Object not found - https://objectstorage.r.oraclecloud.com/p/SECRET/n/ns/b/b/o/a.csv",null,20404);
        assertThat(ExternalTableCreation.failure(par)).contains("https://objectstorage.r.oraclecloud.com/[redacted]").doesNotContain("SECRET");
        assertThat(ExternalTableCreation.failure(new IllegalStateException("x"))).isEmpty();
    }
}
