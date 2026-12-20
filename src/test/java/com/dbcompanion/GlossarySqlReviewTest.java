package com.dbcompanion;

import com.dbcompanion.model.BusinessGlossary.Term;
import com.dbcompanion.model.GlossaryRdf.*;
import com.dbcompanion.service.GlossarySqlReview;
import com.dbcompanion.service.GlossarySqlReview.Check;
import com.dbcompanion.service.ReviewedSql;
import java.util.*;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.*;

class GlossarySqlReviewTest {
    private static final ReviewedSql.Scope SCOPE=new ReviewedSql.Scope("LAB",Map.of(
            "WORK",new ReviewedSql.Table("WORK",Set.of("AMT","TOTAL","FLAG","ID")),
            "TEAM",new ReviewedSql.Table("TEAM",Set.of("ID","FLAG"))),List.of());
    private static final String RATIO="SUM(AMT) / NULLIF(SUM(TOTAL), 0)";
    private static final Mapping SUM=new Mapping("LAB","WORK","AMT","VALUE","SUM");
    private static final Mapping FILTER=new Mapping("LAB","WORK","FLAG","FILTER","");
    private static List<Check> review(String sql,String criteria,Mapping... mappings){
        var term=new Term("a",6,"업무 지표",List.of(),"definition",criteria,true,"now",
                new Definition("","","","",List.of(),List.of(),List.of(mappings)));
        return GlossarySqlReview.review(sql,SCOPE,List.of(term));
    }
    @Test void comparesWholeFormulaAndQualifiedFiltersWithAliases(){
        var checks=review("SELECT SUM(w.AMT)/NULLIF(SUM(w.TOTAL),0) AS rate FROM LAB.WORK w WHERE w.ID > 0 AND w.FLAG='Y'",
                "SELECT SUM(x.AMT)/NULLIF(SUM(x.TOTAL),0) FROM WORK x WHERE x.FLAG = 'Y'",SUM,FILTER);
        assertThat(checks).extracting(Check::kind).containsExactly("FORMULA","FILTER","AGGREGATE","FILTER_COLUMN");
        assertThat(checks).allMatch(c->c.status().equals("FOUND")&&c.revision()==6);
        assertThat(checks.getFirst().observed()).contains("w.AMT","w.TOTAL");
    }
    @Test void wrongDenominatorOrScaleIsNotTheSameFormula(){
        for(String expr:List.of("SUM(w.AMT)","SUM(w.AMT)/NULLIF(SUM(w.AMT),0)","SUM(w.AMT)/NULLIF(SUM(w.TOTAL),0)*100")){
            var checks=review("SELECT "+expr+" FROM WORK w",RATIO,SUM);
            assertThat(checks).extracting(Check::status).containsExactly("NOT_FOUND","FOUND");
        }
    }
    @Test void filterRequiresMatchingPredicateAndLiteralCaseInWhere(){
        String sql="SELECT w.FLAG, 'FLAG = ''Y''' AS label FROM WORK w";
        assertThat(review(sql,"FLAG = 'Y'",FILTER)).extracting(Check::status).containsExactly("NOT_FOUND","NOT_FOUND");
        var wrong=review(sql+" WHERE w.FLAG='y'","FLAG = 'Y'",FILTER);
        assertThat(wrong).extracting(Check::status).containsExactly("NOT_FOUND","FOUND");
        assertThat(wrong.getFirst().observed()).isEqualTo("w.FLAG = 'y'");
        assertThat(review(sql+" WHERE w.FLAG='Y' AND w.ID>0","WHERE FLAG = 'Y' AND ID > 0")).extracting(Check::status).containsExactly("FOUND","FOUND");
        assertThat(review(sql+" WHERE w.FLAG='Y' OR w.ID=0","FLAG='Y'",FILTER)).allMatch(c->c.status().equals("MANUAL"));
    }
    @Test void sameColumnOnAnotherTableAndAggregateInHavingDoNotCount(){
        String sql="SELECT COUNT(t.ID) FROM WORK w JOIN TEAM t ON w.ID=t.ID WHERE t.FLAG='Y' HAVING SUM(w.AMT)>0";
        assertThat(review(sql,"FLAG='Y'",SUM,FILTER)).extracting(Check::status).containsExactly("MANUAL","NOT_FOUND","NOT_FOUND");
        assertThat(review(sql,"w.FLAG='Y'")).extracting(Check::status).containsExactly("NOT_FOUND");
    }
    @Test void distinguishesDistinctAndPlainCount(){
        var expected=new Mapping("LAB","WORK","ID","IDENTIFIER","COUNT_DISTINCT");
        var mismatch=review("SELECT COUNT(w.ID) FROM WORK w","COUNT(DISTINCT ID)",expected);
        assertThat(mismatch).extracting(Check::status).containsExactly("NOT_FOUND","DIFFERENT");
        assertThat(mismatch.getLast().expected()).isEqualTo("COUNT(DISTINCT WORK.ID)");
        assertThat(mismatch.getLast().observed()).isEqualTo("COUNT(WORK.ID)");
        assertThat(review("SELECT COUNT(DISTINCT w.ID) FROM WORK w","COUNT(DISTINCT ID)",expected)).allMatch(c->c.status().equals("FOUND"));
    }
    @Test void unsupportedSqlOrNarrativeIsNotAComplianceVerdict(){
        for(String sql:List.of("not sql","SELECT a.ID FROM WORK a UNION ALL SELECT b.ID FROM TEAM b","SELECT w.ID FROM WORK w")){
            assertThat(review(sql,"정상 접수 건만 포함")).extracting(Check::status).containsExactly("MANUAL");
        }
        assertThat(review(null,RATIO,SUM)).extracting(Check::status).containsExactly("MANUAL");
        assertThat(GlossarySqlReview.review("SELECT w.ID FROM WORK w",SCOPE,List.of())).isEmpty();
    }
}
