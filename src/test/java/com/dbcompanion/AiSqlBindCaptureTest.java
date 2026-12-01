package com.dbcompanion;

import com.dbcompanion.model.AiSqlHistory.*;
import com.dbcompanion.model.OwnSqlBindsView;
import com.dbcompanion.repository.AiSqlHistoryRepository;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.*;

class AiSqlBindCaptureTest {
    Selection selected(){var q=new Query(Source.cache,LocalDate.of(2026,1,1),LocalDate.of(2026,1,1),"","","",1);return new Selection(q,new Item("opaque","raw-time","sql","APP","GENERATE","1","call",List.of("br5rc2a68sbnp","0","75","ABCDEF","2026-01-01/00:00:00")));}
    @Test void viewScopesBothIdentityPartsAndExactCursorJoinWithoutExposingAnydata(){
        var sql=OwnSqlBindsView.create();
        assertThat(sql).contains("CREATE VIEW \"ADMIN\".\"DBC_OWN_SQL_BINDS\"","s.SQL_ID=b.SQL_ID","s.CHILD_NUMBER=b.CHILD_NUMBER","s.CHILD_ADDRESS=b.CHILD_ADDRESS","s.CON_ID=b.CON_ID","PARSING_USER_ID = TO_NUMBER(SYS_CONTEXT('USERENV','SESSION_USERID'))","PARSING_SCHEMA_NAME = SYS_CONTEXT('USERENV','SESSION_USER')","s.FIRST_LOAD_TIME").doesNotContain("OR REPLACE","SELECT *","VALUE_ANYDATA","CURRENT_SCHEMA","CURRENT_USER");
        assertThat(OwnSqlBindsView.grant("APP_TEST")).isEqualTo("GRANT SELECT ON \"ADMIN\".\"DBC_OWN_SQL_BINDS\" TO \"APP_TEST\"");
        assertThat(OwnSqlBindsView.compatible(OwnSqlBindsView.select())).isTrue();
        for(var bad:List.of(OwnSqlBindsView.select()+" OR 1=1",OwnSqlBindsView.select().replace("SESSION_USERID","CURRENT_SCHEMA"),OwnSqlBindsView.select().replace("s.CHILD_ADDRESS=b.CHILD_ADDRESS","1=1")))assertThat(OwnSqlBindsView.compatible(bad)).isFalse();
    }
    @Test void ordinaryReadUsesOnlyPinnedViewAndAllFiveOpaqueSelectionKeys(){
        var statement=AiSqlHistoryRepository.bindStatement(selected(),true);
        assertThat(statement.sql()).contains(OwnSqlBindsView.QUALIFIED,"b.FIRST_LOAD_TIME=?","RAWTOHEX(b.CHILD_ADDRESS)=?","b.CON_ID=TO_NUMBER(?)","FETCH FIRST 101 ROWS ONLY").doesNotContain("SYS.V_$SQL_BIND_CAPTURE","SYS.V_$SQL ","raw-time","br5rc2a68sbnp");
        assertThat(statement.args()).containsExactlyElementsOf(selected().item().keys());
        assertThat(statement.sql().chars().filter(c->c=='?').count()).isEqualTo(statement.args().size());
        assertThat(AiSqlHistoryRepository.bindStatement(selected(),false).sql()).contains("SYS.V_$SQL_BIND_CAPTURE","s.CON_ID=b.CON_ID");
    }
    @Test void absentMetadataUncapturedAndCapturedNullAreDistinctAndRowsStayBounded(){
        assertThat(Binds.of(List.of(),"DB_SESSION_PARSING_USER").status()).isEqualTo("NOT_FOUND");
        var no=new Bind(":2",2,"VARCHAR2(32767)","NO",null,null,false,null);
        assertThat(Binds.of(List.of(no),"DB_SESSION_PARSING_USER").status()).isEqualTo("NOT_CAPTURED");
        var capturedNull=new Bind(":3",3,"VARCHAR2(32767)","YES","raw","display",false,null);
        var result=Binds.of(List.of(capturedNull),"DB_SESSION_PARSING_USER");assertThat(result.status()).isEqualTo("FOUND");assertThat(result.items().getFirst().hasValue()).isFalse();assertThat(result.items().getFirst().value()).isNull();
        var many=Binds.of(java.util.Collections.nCopies(101,no),"DB_SESSION_PARSING_USER");assertThat(many.items()).hasSize(100);assertThat(many.more()).isTrue();
        assertThat(Binds.failed(942,"scope","ORA-00942").status()).isEqualTo("UNAVAILABLE");
        for(int code:List.of(18730,1013,0))assertThat(Binds.failed(code,"scope","code").status()).isEqualTo("UNCONFIRMED");
    }
}
