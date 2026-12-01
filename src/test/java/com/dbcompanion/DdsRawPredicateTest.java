package com.dbcompanion;

import com.dbcompanion.common.db.DdsPredicate;
import com.dbcompanion.model.DdsManagement;
import com.dbcompanion.model.DdsManagement.Draft;
import java.util.List;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.*;

class DdsRawPredicateTest {
    @Test void acceptsUsefulConditionsWithoutAddingAnOwnRowRestriction(){
        for(String condition:List.of("TXT = ORA_END_USER_CONTEXT.username", "(C >= 10 AND TXT IN ('A','B')) OR TXT IS NULL", "C BETWEEN 1 AND 20 AND TXT IS NOT NULL", "CREATED_AT >= DATE '2026-01-01'", "UPPER(TXT) = 'SELECT; -- /* DROP'", "TXT = 'O''Brien'"))
            assertThat(DdsPredicate.validate(condition)).isEqualTo(condition);
        var draft=new Draft("APP","GRANT","CREATE","G","T","R","","RAW","C >= 10 OR TXT IS NULL",false);
        String sql=DdsManagement.sql(draft,new DdsManagementTest().state(List.of()),"APP");
        assertThat(sql).contains(" WHERE (C >= 10 OR TXT IS NULL) TO \"R\"").doesNotContain("ORA_END_USER_CONTEXT");
    }
    @Test void refusesEmptyStatementsSubqueriesCommentsAndUnapprovedFunctions(){
        for(String condition:List.of("", " ", "C=1; GRANT DBA TO X", "C=1 -- note", "C=1 /* comment */", "C=1) TO X", "EXISTS (SELECT 1 FROM OTHER)", "C IN (SELECT C FROM T)", "MY_FUNCTION(C)=1", "SYS.UTL_HTTP.REQUEST('https://example.invalid') IS NOT NULL", "C=:1", "C=1 UNION SELECT 1 FROM DUAL"))
            assertThatThrownBy(()->DdsPredicate.validate(condition)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(()->DdsPredicate.validate("(".repeat(33)+"C=1"+")".repeat(33))).isInstanceOf(IllegalArgumentException.class);
    }
    @Test void explicitlyLoadsAndVerifiesComplexStoredPredicatesWithoutLosingTheirText(){
        var fixture=new DdsManagementTest();
        var draft=new Draft("APP","GRANT","UPDATE","G","T","R","","RAW","C >= 10 OR TXT IS NULL",false);
        var before=fixture.state(List.of(DdsManagementTest.grant("C >= 10 OR TXT IS NULL")));
        var previous=DdsManagement.previous(draft,before);
        assertThat(previous.valueType()).isEqualTo("RAW");assertThat(previous.value()).isEqualTo(draft.value());
        assertThat(DdsManagement.sql(draft,before,"APP")).startsWith("CREATE OR REPLACE DATA GRANT");
        DdsManagement.verify(draft,fixture.state(List.of(DdsManagementTest.grant("(C >= 10 OR TXT IS NULL)"))));
        assertThatThrownBy(()->DdsManagement.verify(draft,fixture.state(List.of(DdsManagementTest.grant("C >= 20 OR TXT IS NULL"))))).hasMessage("verifyFailed");
    }
}
