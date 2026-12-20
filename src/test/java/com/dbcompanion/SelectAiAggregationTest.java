package com.dbcompanion;

import com.dbcompanion.model.*;
import com.dbcompanion.model.Ontology.*;
import com.dbcompanion.model.SelectAiTest.*;
import com.dbcompanion.service.*;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.*;

class SelectAiAggregationTest {
    private final OntologyInquiryTest fixtures=new OntologyInquiryTest();
    private static final String QUESTION="IMPACT_ORDER ORDER_LINE";
    private static final String JOIN=" FROM impact_order o JOIN order_line l ON l.oid=o.oid";
    private static final String SUM="SELECT SUM(o.loss_krw), SUM(DISTINCT o.loss_krw)";
    private static final String EXISTS="SELECT SUM(o.loss_krw) FROM impact_order o WHERE EXISTS (SELECT 1 FROM order_line l WHERE l.oid=o.oid)";
    private Entry table(String name,String extra,List<Key> keys){
        var source=new Snapshot("DB","APP",name,"",List.of(new ColumnInfo(1,"OID","NUMBER","N",""),
                new ColumnInfo(2,extra,"NUMBER","N","")),keys,"now");
        return new Entry("1",1,UUID.nameUUIDFromBytes(name.getBytes(java.nio.charset.StandardCharsets.UTF_8)).toString(),"APPROVED","APP","now",new Document(1,source,Ontology.initial(source),"CATALOG",null));
    }
    private SelectAiEvidence.Snapshot evidence(boolean unique){
        var parent=table("IMPACT_ORDER","LOSS_KRW",List.of(new Key("PK","P",List.of("OID"),null,null,List.of(),"ENABLED","VALIDATED")));
        var child=table("ORDER_LINE","LINE_NO",List.of(new Key("FK","R",List.of("OID"),"APP","IMPACT_ORDER",List.of("OID"),"ENABLED","VALIDATED"),
                new Key("UK","U",unique?List.of("OID"):List.of("OID","LINE_NO"),null,null,List.of(),"ENABLED","VALIDATED")));
        var s=new SelectAiEvidence.State();s.dataset("APP",false,()->fixtures.data(List.of(parent,child)));
        var search=s.search("APP",QUESTION,"");
        var route=search.routes().stream().filter(r->!r.relations().isEmpty()).findFirst().orElseThrow();
        return s.choose(search.id(),route.id(),fixtures.json);
    }
    private List<String> codes(String sql,SelectAiEvidence.Snapshot snapshot){
        var profile=fixtures.profile();var state=new SelectAiTest.State();state.select(profile.selection());
        state.finish(new Outcome("id",Action.SQL,profile,QUESTION,Instant.EPOCH,1,sql,null,null,"complete",snapshot));
        var preview=state.prepareExecution("id",SelectAiReadSql.check(sql),Instant.EPOCH);
        assertThat(preview.sql()).isEqualTo(sql);
        assertThat(state.running()).isFalse();
        assertThat(state.consumeExecution(preview.token(),true,Instant.EPOCH).preview().sql()).isEqualTo(sql);
        return preview.aggregationChecks().stream().map(AggregationCheck::code).toList();
    }
    @Test void distinguishesTwoIndependentRisksAndFiltering(){
        var selected=evidence(false);
        assertThat(codes(SUM+JOIN,selected)).contains("REPEATED_MEASURE","DISTINCT_VALUES","NO_GRAIN");
        assertThat(codes(EXISTS,selected)).contains("EXISTS_FILTER").doesNotContain("REPEATED_MEASURE","DISTINCT_VALUES","UNSUPPORTED");
        assertThat(codes(SUM+JOIN,evidence(true))).doesNotContain("REPEATED_MEASURE");
        assertThat(codes("SELECT SUM(l.line_no)"+JOIN,selected)).doesNotContain("REPEATED_MEASURE");
        assertThat(codes("SELECT SUM(x.loss_krw) FROM order_line y JOIN impact_order x ON x.oid=y.oid",selected)).contains("REPEATED_MEASURE");
    }
    @Test void distinguishesCountsAndDoesNotRequireAnExecutionToAssessSyntax(){
        var sql="SELECT p.city, COUNT(DISTINCT o.oid), COUNT(l.line_no) FROM plant p JOIN impact_order o ON p.code=o.code JOIN order_line l ON l.oid=o.oid GROUP BY p.city ORDER BY p.city";
        assertThat(codes(sql,null)).contains("COUNT_DISTINCT","COUNT_ROWS","NO_EVIDENCE").doesNotContain("REPEATED_MEASURE");
        assertThat(codes("SELECT 1 FROM dual",null)).isEmpty();
    }
    @Test void neverTrustsTableNamesOrUnselectedRelationships(){
        var selected=evidence(false);
        assertThat(codes(SUM+JOIN,null)).contains("NO_EVIDENCE","DISTINCT_VALUES").doesNotContain("REPEATED_MEASURE");
        assertThat(codes(SUM+JOIN.replace("l.oid","l.line_no"),selected)).contains("NO_RELATION").doesNotContain("REPEATED_MEASURE");
        var unselected=new SelectAiEvidence.Snapshot("APP",QUESTION,"P1",selected.references(),"unused","{}",selected.entries());
        assertThat(codes(SUM+JOIN,unselected)).contains("NO_RELATION").doesNotContain("REPEATED_MEASURE");
        assertThat(codes("SELECT SUM(a.x+1) FROM A a",null)).contains("UNSUPPORTED");
        assertThat(codes(SUM+JOIN.replace("impact_order","other.impact_order"),selected)).contains("UNSUPPORTED");
        assertThat(codes("SELECT SUM(loss_krw)"+JOIN,selected)).contains("UNKNOWN_COLUMN");
    }
    @Test void checksTheActualRelationshipVersionAndTargetKey(){
        var source=table("ORDER_LINE","LINE_NO",List.of());
        var keys=List.of(new Key("PK","P",List.of("OID"),null,null,List.of(),"ENABLED","VALIDATED"));
        var target=table("IMPACT_ORDER","LOSS_KRW",keys);
        var cols=List.of("OID");
        var id=OntologyRelations.id("ORDER_LINE","APP","IMPACT_ORDER",cols,cols);
        var approved=new OntologyRelations.Link(id,target.documentId(),1,1,"APP","IMPACT_ORDER",cols,cols,
                "link","","APPROVED","USER",List.of(),"APP","now");
        var linked=OntologyRelations.merge(source,approved);
        var entries=List.of(new Entry("1",1,source.documentId(),"APPROVED","APP","now",linked),target);
        var s=new SelectAiEvidence.State();s.dataset("APP",false,()->fixtures.data(entries));
        var search=s.search("APP",QUESTION,"");
        var route=search.routes().stream().filter(r->!r.relations().isEmpty()).findFirst().orElseThrow();
        var chosen=s.choose(search.id(),route.id(),fixtures.json);
        assertThat(codes(SUM+JOIN,chosen)).contains("REPEATED_MEASURE");
        var changed=new Entry("1",2,source.documentId(),"APPROVED","APP","now",linked);
        var stale=new SelectAiEvidence.Snapshot("APP",QUESTION,"P1",chosen.references(),chosen.hash(),chosen.source(),List.of(changed,target));
        assertThat(codes(SUM+JOIN,stale)).contains("NO_RELATION").doesNotContain("REPEATED_MEASURE");
        var missing=new SelectAiEvidence.Snapshot("APP",QUESTION,"P1",chosen.references(),chosen.hash(),chosen.source(),
                List.of(entries.getFirst(),table("IMPACT_ORDER","LOSS_KRW",List.of())));
        assertThat(codes(SUM+JOIN,missing)).contains("NO_KEY").doesNotContain("REPEATED_MEASURE");
    }
    @Test void suppliedGrainDoesNotSuppressTheIndependentRiskCheck(){
        var confirmed=new ConditionConfirmation(QUESTION,"","",List.of(new ConfirmedCondition("aggregation","unit","per identifier")));
        var result=new Outcome("id",Action.SQL,fixtures.profile(),QUESTION,Instant.EPOCH,1,SUM+JOIN,null,null,"complete",evidence(false),confirmed,null);
        var checks=SelectAiAggregation.review(result,SelectAiReadSql.check(result.text()));
        assertThat(checks).extracting(AggregationCheck::code).contains("REPEATED_MEASURE","DISTINCT_VALUES").doesNotContain("NO_GRAIN");
    }
}
