package com.dbcompanion;

import com.dbcompanion.common.db.PoolSession;
import com.dbcompanion.model.*;
import com.dbcompanion.model.Ontology.*;
import com.dbcompanion.service.*;
import com.dbcompanion.repository.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import static org.assertj.core.api.Assertions.*;

class OntologyRdfWorkflowTest {
    final OntologyPlanSelectionTest f=new OntologyPlanSelectionTest();
    @Test void noDictionaryMatchUsesOriginalQuestionForPathSelection(){try(var s=f.session()){
        var analyzer=new QuestionAnalysisService(f.source,null){
            @Override public BusinessGlossary.Analysis analyze(PoolSession session,String question,QuestionLanguage language){
                assertThat(question).isEqualTo("standard");
                return new BusinessGlossary.Analysis("ORACLE_TEXT",List.of(new BusinessGlossary.Token("standard",0,8)));
            }
        };
        var service=new OntologyQueryService(f.source,f.repository,null,null,null,null,f.json,analyzer);
        var glossary=new BusinessGlossaryService(f.source,null,f.json){
            @Override public OntologyQuestionGrounding.Result interpret(PoolSession session,String searchId,String question,List<String> ids){
                assertThat(ids).isEmpty();
                return new OntologyQuestionGrounding.Result(question,question,List.of());
            }
            @Override public void verifyTerms(PoolSession session,List<BusinessGlossary.Term> terms){
                assertThat(terms).isEmpty();
            }
        };
        org.springframework.test.util.ReflectionTestUtils.setField(service,"glossary",glossary);
        var result=service.groundedSearch(s,"APP","standard","",QuestionLanguage.EN,"search",List.of(),"");
        assertThat(result.search().question()).isEqualTo("standard");
        assertThat(result.rdf().hits()).extracting(OntologyRdfSearch.Hit::table).containsExactly("A");
        assertThat(result.search().routes()).isEmpty();
        var selected=service.selectRdf(s,result.search().id(),"INDEPENDENT",List.of("A"),List.of());
        assertThat(selected.question()).isEqualTo("standard");
        assertThat(selected.routes()).extracting(OntologyInquiry.Route::tables).containsExactly(List.of("A"));
    }}
    @Test void graphTermsOnlyMapParsedLocalDictionarySourcesNotProseLiteralsOrOtherSchemas(){
        var data=f.fixture.data(f.entries);
        var criteria=List.of("SELECT COUNT(*) FROM APP.A WHERE CODE = :day", "SELECT CODE FROM \"APP\".\"B\"", "SELECT 'A' FROM OTHER.A", "BIZ_FLAG = '1'", "WITH A AS (SELECT CODE FROM APP.B) SELECT CODE FROM A");
        var terms=new ArrayList<BusinessGlossary.Term>();
        for(int i=0;i<criteria.size();i++)terms.add(new BusinessGlossary.Term("term-"+i,i+1,"Metric "+i,List.of(),"Mentions A and B, not a mapping",criteria.get(i),true,"now"));
        var ground=new OntologyQuestionGrounding.Result("question","question",terms);
        var rdf=OntologyRdfSearch.search(data,"all",List.of("standard","business","unreviewed"),"");
        var summary=OntologyRdfWorkflow.summary(data,rdf,ground);
        assertThat(summary.termReferences()).extracting(OntologyRdfWorkflow.TermReference::sources).containsExactly(List.of("A"),List.of("B"),List.of(),List.of(),List.of("B"));
        assertThat(summary.termReferences().getFirst().revision()).isEqualTo(1);
        assertThat(summary.sources()).allMatch(s->s.schema().equals("APP")&&s.versionIri().startsWith("urn:uuid:"));
        assertThat(summary.sources()).allMatch(s->s.columns().stream().noneMatch(c->c.name().equals("EMAIL")));
    }
    @Test void graphRelationshipProvenancePointsToAnActualRdfResource(){
        var fixture=new OntologyInquiryTest();var data=fixture.data(fixture.entries());
        var rdf=OntologyRdfSearch.search(data,"all",List.of("사용자","권역"),"");
        var summary=OntologyRdfWorkflow.summary(data,rdf,null);
        var fk=summary.relations().stream().filter(r->r.origin().equals("FK")).findFirst().orElseThrow();
        assertThat(fk.resourceIri()).endsWith("/table/key/A_B_FK");assertThat(fk.evidence()).contains("DATABASE_CONSTRAINT");
        assertThat(OntologyRdf.export(data.entries().getFirst()).triples()).anyMatch(t->t.subject().equals(fk.resourceIri()));
    }
    @Test void rdfEvidenceTransfersToTestWithoutAiOrExecutionAndRejectsStaleDefinitions(){try(var s=f.session()){
        var state=s.metadata().inquiry();var data=state.data();var ground=state.grounding();
        var rdf=OntologyRdfSearch.search(data,"standard and unreviewed",List.of("standard","unreviewed"),"");
        state.grounded(new OntologyQueryService.GroundedSearch(state.grounded().search(),ground,List.of(),null,rdf,OntologyRdfWorkflow.summary(data,rdf,ground)));
        var service=new OntologyQueryService(f.source,f.repository,null,null,null,null,f.json);
        var glossary=new BusinessGlossaryService(f.source,null,f.json){@Override public void verifyTerms(com.dbcompanion.common.db.PoolSession session,List<BusinessGlossary.Term> terms){}};
        org.springframework.test.util.ReflectionTestUtils.setField(service,"glossary",glossary);
        var saved=service.testEvidence(s,f.id(s),"INDEPENDENT",List.of("A","C"),List.of());
        assertThat(saved.route()).isEqualTo("RDF_INDEPENDENT");assertThat(saved.references()).hasSize(2);
        assertThat(saved.source()).contains("physicalMetadata","dictionaryRules","INDEPENDENT","UNION ALL");
        assertThat(f.json.readTree(saved.source()).path("context").path("approvedDefinitions").toString()).doesNotContain("unreviewed");
        assertThat(s.metadata().aiTest().evidence().resolve(true,saved.hash(),saved.question())).isSameAs(saved);
        assertThatThrownBy(()->s.metadata().aiTest().evidence().resolve(true,saved.hash(),"changed")).isInstanceOf(AiAssistant.Failure.class);
        f.changed=true;assertThatThrownBy(()->service.testEvidence(s,f.id(s),"INDEPENDENT",List.of("A","C"),List.of())).isInstanceOf(Failure.class);
    }}
    @Test void reviseOnlyServerCheckedIssuesWithFreshConsentAndNoImplicitExecution(){try(var s=f.session()){
        var state=s.metadata().inquiry();var data=state.data();
        var metric=new BusinessGlossary.Term("codes",3,"standard",List.of(),"Unique codes",
                "SELECT COUNT(DISTINCT x.CODE) FROM A x WHERE x.CODE > 10",true,"now",
                new GlossaryRdf.Definition("","","","",List.of("manual"),List.of(),
                        List.of(new GlossaryRdf.Mapping("APP","A","CODE","VALUE","COUNT_DISTINCT"))));
        var ground=new OntologyQuestionGrounding.Result(state.grounding().original(),"standard and business",List.of(metric));
        state.grounding(ground);
        var rdf=OntologyRdfSearch.search(data,"standard and unreviewed",List.of("standard","unreviewed"),"");
        state.grounded(new OntologyQueryService.GroundedSearch(state.grounded().search(),ground,List.of(),null,rdf,OntologyRdfWorkflow.summary(data,rdf,ground)));
        var profile=new AiAssistant.Profile(new AiAssistant.Selection("APP","LLM"),"oci","test","v1");
        var ai=new AiAssistantRepository(new JdbcTemplate(f.source)){@Override public AiAssistant.Profile profile(AiAssistant.Selection selection){return profile;}};
        var profiles=new ProfileHistoryRepository(new JdbcTemplate(f.source),f.json,null){@Override public String packageOwner(String owner){return "SYS";}};
        var calls=new java.util.concurrent.atomic.AtomicInteger();
        var queries=new OntologyQueryRepository(new JdbcTemplate(f.source),f.json){
            @Override public void profileScope(String name,String schema,List<Entry> entries){}
            @Override public void localTables(List<Entry> entries){}
            @Override public String showsql(String owner,String profile,String prompt,String attributes){
                if(calls.incrementAndGet()==1)return "SELECT COUNT(a.CODE) AS N FROM A a";
                assertThat(prompt).contains("selectedChecks","SELECT COUNT(a.CODE) AS N FROM A a");
                return "SELECT COUNT(DISTINCT a.CODE) AS N FROM A a WHERE a.CODE > 10";
            }
            @Override public OntologyInquiry.Rows execute(OntologyInquiry.Execution v,String actor){
                assertThat(v.draft().sql()).contains("COUNT(DISTINCT");
                return new OntologyInquiry.Rows(v.search().id(),v.draft().sql(),v.draft().hash(),actor,"2026-12-20T00:20:00Z",
                        List.of("N"),List.of(List.of(new OntologyInquiry.Cell("321",false))),false);
            }
        };
        var graphs=new PropertyGraphRepository(new JdbcTemplate(f.source)){@Override public void verifyMetadata(List<Entry> entries){}};
        var service=new OntologyQueryService(f.source,f.repository,ai,profiles,queries,graphs,f.json);
        var stale=new java.util.concurrent.atomic.AtomicBoolean();
        var glossary=new BusinessGlossaryService(f.source,null,f.json){
            @Override public void verifyTerms(PoolSession session,List<BusinessGlossary.Term> terms){
                assertThat(terms).containsExactly(metric);
                if(stale.get())throw BusinessGlossary.stale();
            }
        };
        org.springframework.test.util.ReflectionTestUtils.setField(service,"glossary",glossary);s.metadata().assistant().select(profile.selection());
        String id=service.selectRdf(s,f.id(s),"INDEPENDENT",List.of("A","C"),List.of()).id();
        var initial=service.preview(s,id,"SQL","INDEPENDENT",Locale.ENGLISH);
        var before=service.generate(s,initial.request().token(),true).sql();
        assertThat(before.executable()).as(before.reason()).isTrue();
        assertThat(before.businessChecks()).extracting(GlossarySqlReview.Check::status).containsExactly("NOT_FOUND","NOT_FOUND","DIFFERENT","MANUAL");
        java.util.function.Function<List<Integer>,OntologyQueryService.Preview> revise=numbers->
                service.preview(s,id,"SQL","INDEPENDENT",Locale.ENGLISH,before.token(),numbers);
        for(var invalid:List.of(List.<Integer>of(),List.of(0),List.of(5),List.of(4),List.of(1,1),Arrays.asList(1,null)))
            assertThatThrownBy(()->revise.apply(invalid)).isInstanceOf(Failure.class);
        assertThatThrownBy(()->service.preview(s,id,"SQL","INDEPENDENT",Locale.ENGLISH,"wrong",List.of(1))).isInstanceOf(Failure.class);
        assertThatThrownBy(()->service.preview(s,id,"ANSWER","INDEPENDENT",Locale.ENGLISH,before.token(),List.of(1))).isInstanceOf(Failure.class);
        stale.set(true);
        assertThatThrownBy(()->revise.apply(List.of(1))).isInstanceOf(AiAssistant.Failure.class);
        stale.set(false);
        var cancelled=revise.apply(List.of(2)).request();
        service.cancel(s,cancelled.token());
        assertThatThrownBy(()->service.generate(s,cancelled.token(),true)).isInstanceOf(AiAssistant.Failure.class);
        assertThatThrownBy(()->service.execute(s,before.token(),true)).isInstanceOf(Failure.class);
        var request=revise.apply(List.of(1,3)).request();
        service.cancel(s,cancelled.token());
        assertThat(request.token()).isNotEqualTo(cancelled.token());
        assertThat(request.source()).doesNotContain(before.token());
        var correction=f.json.readTree(request.source()).path("revisionRequest");
        assertThat(correction.path("previousSql").asString()).isEqualTo(before.sql());
        assertThat(correction.path("selectedChecks").toString()).isEqualTo(f.json.writeValueAsString(List.of(before.businessChecks().get(0),before.businessChecks().get(2))));
        assertThatThrownBy(()->revise.apply(List.of(2))).isInstanceOf(Failure.class);
        assertThatThrownBy(()->service.generate(s,request.token(),false)).isInstanceOf(AiAssistant.Failure.class);
        assertThat(calls).hasValue(1);
        var after=service.generate(s,request.token(),true).sql();
        assertThat(calls).hasValue(2);
        assertThat(after.token()).isNotEqualTo(before.token());
        assertThatThrownBy(()->service.execute(s,before.token(),true)).isInstanceOf(Failure.class);
        assertThatThrownBy(()->service.execute(s,after.token(),false)).isInstanceOf(Failure.class);
        assertThat(after.businessChecks()).extracting(GlossarySqlReview.Check::status).containsExactly("FOUND","FOUND","FOUND","MANUAL");
        assertThatThrownBy(()->revise.apply(List.of(1))).isInstanceOf(Failure.class);
        assertThatThrownBy(()->service.preview(s,id,"SQL","INDEPENDENT",Locale.ENGLISH,after.token(),List.of(1))).isInstanceOf(Failure.class);
        verifyRevisionSave(service,s,before,after);
        assertThat(calls).hasValue(2);
    }}
    private void verifyRevisionSave(OntologyQueryService service,PoolSession s,OntologyInquiry.SqlDraft before,OntologyInquiry.SqlDraft after){
        var saved=new ArrayList<tools.jackson.databind.JsonNode>();
        var transactions=new ArrayList<Integer>();
        var records=new AppRecordRepository(new JdbcTemplate(f.source),f.json){
            boolean link;
            @Override public String status(String schema,String login){
                assertThat(schema).isEqualTo(login).isEqualTo("APP");
                org.springframework.transaction.support.TransactionSynchronizationManager.registerSynchronization(
                    new org.springframework.transaction.support.TransactionSynchronization(){
                        @Override public void afterCompletion(int status){transactions.add(status);}
                    });
                return "READY";
            }
            @Override public void begin(String schema,String id,String type,tools.jackson.databind.JsonNode payload){
                assertThat(payload.path("id").asString()).isEqualTo(id);
                assertThat(type).isEqualTo(List.of(ProblemQuestion.TYPE,ProblemQuestion.ATTEMPT_TYPE,
                        SelectAiResultArchive.TYPE,ProblemQuestion.ATTEMPT_TYPE).get(saved.size()));
                saved.add(payload);
            }
            @Override public boolean finish(String schema,String id,String state,tools.jackson.databind.JsonNode payload){
                return "SUCCEEDED".equals(state);
            }
            @Override public boolean hasArchivedResult(String schema,String id){
                return link&&id.equals(saved.get(2).path("id").asString());
            }
        };
        var problems=new ProblemQuestionService(f.source,records,f.json);
        assertThatThrownBy(()->problems.saveRevision(s,after.token(),"review","321",true)).isInstanceOf(Failure.class);
        var rows=service.execute(s,after.token(),true);
        assertThatThrownBy(()->problems.saveRevision(s,before.token(),"review","321",true)).isInstanceOf(Failure.class);
        assertThatThrownBy(()->problems.saveRevision(s,after.token(),"review","321",false)).isInstanceOf(AiAssistant.Failure.class);
        assertThat(saved).isEmpty();
        assertThatThrownBy(()->problems.saveRevision(s,after.token(),"review","321",true)).isInstanceOf(AiAssistant.Failure.class);
        assertThat(transactions).containsExactly(org.springframework.transaction.support.TransactionSynchronization.STATUS_ROLLED_BACK);
        saved.clear();records.link=true;
        var receipt=problems.saveRevision(s,after.token(),"review","321",true);
        assertThat(transactions.getLast()).isEqualTo(org.springframework.transaction.support.TransactionSynchronization.STATUS_COMMITTED);
        assertThat(saved).hasSize(4);
        assertThat(saved.toString()).doesNotContain(before.token(),after.token());
        assertThat(saved.get(0).path("id").asString()).isEqualTo(receipt.id());
        assertThat(saved.get(0).path("expected").asString()).isEqualTo("321");
        assertThat(saved.get(1).path("sql").asString()).isEqualTo(before.sql());
        assertThat(saved.get(1).path("conditions").asString()).contains("BEFORE").doesNotContain("archiveId");
        assertThat(saved.get(3).path("sql").asString()).isEqualTo(after.sql());
        var snapshot=saved.get(2);var facts=f.json.readTree(saved.get(3).path("conditions").asString());
        assertThat(facts.path("ontologyRevision").asString()).isEqualTo("AFTER");
        assertThat(facts.path("archiveId").asString()).isEqualTo(receipt.archiveId()).isEqualTo(snapshot.path("id").asString());
        assertThat(facts.path("resultId").asString()).isEqualTo(snapshot.at("/data/searchId").asString())
                .isEqualTo(snapshot.path("resultId").asString()).isNotEqualTo(rows.searchId());
        assertThat(snapshot.at("/data/rows/0/0/value").asString()).isEqualTo("321");
        for(int i:List.of(1,3)){
            assertThat(saved.get(i).path("parentId").asString()).isEqualTo(receipt.id());
            assertThat(saved.get(i).path("input").asString()).isEqualTo(snapshot.path("question").asString());
            assertThat(saved.get(i).has("rows")).isFalse();
        }
        assertThatThrownBy(()->problems.saveRevision(s,after.token(),"review","321",true)).isInstanceOf(Failure.class);
        assertThat(transactions).hasSize(2);
    }
    @Test void selectedDraftMetadataFlowsThroughSqlReviewAndExplicitOneUseExecution(){try(var s=f.session()){
        var state=s.metadata().inquiry();var data=state.data();
        var metric=new BusinessGlossary.Term("distinct",7,"standard",List.of("unused-alias"),"Count distinct codes",
                "COUNT(DISTINCT CODE)",true,"now",new GlossaryRdf.Definition("report","codes","active only","one per code",
                List.of("Exclude missing codes"),List.of("unused-citation"),List.of(
                    new GlossaryRdf.Mapping("APP","A","CODE","VALUE","COUNT_DISTINCT"),
                    new GlossaryRdf.Mapping("APP","B","CODE","FILTER",""),
                    new GlossaryRdf.Mapping("OTHER","A","CODE","VALUE",""),
                    new GlossaryRdf.Mapping("APP","A","EMAIL","VALUE",""))));
        var ground=new OntologyQuestionGrounding.Result(state.grounding().original(),"standard and business",List.of(metric));
        state.grounding(ground);
        var rdf=OntologyRdfSearch.search(data,"standard and unreviewed",List.of("standard","unreviewed"),"");
        state.grounded(new OntologyQueryService.GroundedSearch(state.grounded().search(),ground,List.of(),null,rdf,OntologyRdfWorkflow.summary(data,rdf,ground)));
        var profile=new AiAssistant.Profile(new AiAssistant.Selection("APP","LLM"),"oci","test","v1");
        var ai=new AiAssistantRepository(new JdbcTemplate(f.source)){@Override public AiAssistant.Profile profile(AiAssistant.Selection selection){return profile;}};
        var profiles=new ProfileHistoryRepository(new JdbcTemplate(f.source),f.json,null){@Override public String packageOwner(String owner){return "SYS";}};
        var executions=new java.util.concurrent.atomic.AtomicInteger();
        var queries=new OntologyQueryRepository(new JdbcTemplate(f.source),f.json){
            @Override public void profileScope(String name,String schema,List<Entry> entries){assertThat(entries).hasSize(2);}
            @Override public void localTables(List<Entry> entries){}
            @Override public String showsql(String owner,String profile,String prompt,String attributes){
                assertThat(prompt).contains("dictionaryRules","INDEPENDENT","Exclude missing codes","COUNT(DISTINCT CODE)",
                        "one per code","active only","never sum or average").doesNotContain("urn:uuid:","unused-citation","unused-alias");
                return "SELECT 'standard' AS metric, COUNT(DISTINCT a.CODE) AS n FROM A a UNION ALL SELECT 'other' AS metric, COUNT(DISTINCT c.CODE) AS n FROM C c";}
            @Override public OntologyInquiry.Rows execute(OntologyInquiry.Execution v,String actor){executions.incrementAndGet();return new OntologyInquiry.Rows(v.search().id(),v.draft().sql(),v.draft().hash(),actor,"now",List.of("METRIC","N"),List.of(List.of(new OntologyInquiry.Cell("standard",false),new OntologyInquiry.Cell("3",false))),false);}
        };
        var graphs=new PropertyGraphRepository(new JdbcTemplate(f.source)){@Override public void verifyMetadata(List<Entry> entries){}};
        var service=new OntologyQueryService(f.source,f.repository,ai,profiles,queries,graphs,f.json);
        var stale=new java.util.concurrent.atomic.AtomicBoolean();
        var glossary=new BusinessGlossaryService(f.source,null,f.json){
            @Override public void verifyTerms(PoolSession session,List<BusinessGlossary.Term> terms){
                assertThat(terms).containsExactly(metric);
                if(stale.get())throw BusinessGlossary.stale();
            }
        };
        org.springframework.test.util.ReflectionTestUtils.setField(service,"glossary",glossary);s.metadata().assistant().select(profile.selection());
        var selected=service.selectRdf(s,f.id(s),"INDEPENDENT",List.of("A","C"),List.of());
        assertThat(selected.evidence()).noneMatch(e->e.kind().equals("DEFINITION")&&e.source().equals("C"));
        var earlier=service.preview(s,selected.id(),"SQL","INDEPENDENT",Locale.ENGLISH);
        stale.set(true);
        assertThatThrownBy(()->service.generate(s,earlier.request().token(),true)).isInstanceOf(AiAssistant.Failure.class);
        stale.set(false);
        var preview=service.preview(s,selected.id(),"SQL","INDEPENDENT",Locale.ENGLISH);
        assertThat(preview.request().source()).contains("Preserve dictionary comparison predicates exactly");
        var rule=f.json.readTree(preview.request().source()).at("/context/context/dictionaryRules/0");
        assertThat(rule.path("revision").asInt()).isEqualTo(7);
        assertThat(rule.at("/rdf/omittedMappings").asInt()).isEqualTo(3);
        assertThat(rule.at("/rdf/mappings").size()).isEqualTo(1);
        assertThat(rule.at("/rdf/mappings/0/aggregation").asString()).isEqualTo("COUNT_DISTINCT");
        var sql=service.generate(s,preview.request().token(),true).sql();assertThat(sql.executable()).isTrue();assertThat(executions).hasValue(0);
        assertThat(sql.businessChecks()).extracting(GlossarySqlReview.Check::status).containsExactly("MANUAL");
        assertThat(f.json.valueToTree(sql).at("/businessChecks/0/revision").asInt()).isEqualTo(7);
        assertThatThrownBy(()->service.execute(s,sql.token(),false)).isInstanceOf(Failure.class);assertThat(executions).hasValue(0);
        assertThat(service.execute(s,sql.token(),true).rows()).hasSize(1);assertThat(executions).hasValue(1);
        assertThatThrownBy(()->service.execute(s,sql.token(),true)).isInstanceOf(Failure.class);assertThat(executions).hasValue(1);
    }}
    @Test void unknownSourcesUnverifiedJoinsAndIndependentJoinInjectionAreBlocked(){try(var s=f.session()){
        var data=s.metadata().inquiry().data();var rdf=OntologyRdfSearch.search(data,"all",List.of("standard","business","unreviewed"),"");
        var ground=new OntologyQueryService.GroundedSearch(s.metadata().inquiry().grounded().search(),s.metadata().inquiry().grounding(),List.of(),null,rdf,OntologyRdfWorkflow.summary(data,rdf,null));
        assertThatThrownBy(()->OntologyRdfWorkflow.select(data,ground,List.of("FORGED"),List.of(),"INDEPENDENT")).isInstanceOf(Failure.class);
        assertThatThrownBy(()->OntologyRdfWorkflow.select(data,ground,List.of("A","B"),List.of("C1"),"JOIN")).isInstanceOf(Failure.class);
        assertThatThrownBy(()->OntologyRdfWorkflow.select(data,ground,List.of("A","B"),List.of(),"JOIN")).isInstanceOf(Failure.class);
        var selected=OntologyRdfWorkflow.select(data,ground,List.of("A","B"),List.of(),"INDEPENDENT");
        assertThatThrownBy(()->ReviewedSql.check("SELECT a.CODE FROM A a JOIN B b ON a.CODE=b.CODE",ReviewedSql.scope(selected,f.entries))).isInstanceOf(Failure.class);
    }}
}
