package com.dbcompanion;

import com.dbcompanion.common.db.*;
import com.dbcompanion.model.*;
import com.dbcompanion.repository.*;
import com.dbcompanion.service.*;
import com.zaxxer.hikari.HikariDataSource;
import java.lang.reflect.Proxy;
import java.sql.Connection;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;

class AiConversationServiceTest {
    private int privilegeReads;
    private boolean failRead;
    private int calls,timeout=15000;private String version="version-1",answer="{\"type\":\"final\",\"answer\":\"NEW_PROFILE를 추천합니다\",\"action\":\"\",\"arguments\":{}}";
    private final List<String> prompts=new ArrayList<>();private final JsonMapper json=new JsonMapper();
    private final Deque<String> replies=new ArrayDeque<>();
    private final SessionDataSource source=new SessionDataSource(){
        @Override public Connection getConnection(){return (Connection)Proxy.newProxyInstance(Connection.class.getClassLoader(),new Class[]{Connection.class},(p,m,a)->switch(m.getName()){
            case "getAutoCommit"->true;case "getNetworkTimeout"->timeout;case "setNetworkTimeout"->{timeout=(int)a[1];yield null;}
            case "getTransactionIsolation"->Connection.TRANSACTION_READ_COMMITTED;case "equals"->p==a[0];case "hashCode"->System.identityHashCode(p);
            default->m.getReturnType()==boolean.class?false:m.getReturnType()==int.class?0:null;
        });}
    };
    private final JdbcTemplate jdbc=new JdbcTemplate(source);
    private final AiAssistantRepository ai=new AiAssistantRepository(jdbc){
        @Override public List<String> sessionPrivileges(){
            privilegeReads++;
            if(failRead)throw new IllegalStateException("private DB diagnostic");
            return List.of("CREATE SESSION","CREATE TABLE");
        }
        @Override public AiAssistant.Profile profile(AiAssistant.Selection selected){return new AiAssistant.Profile(selected,"oci","MODEL",version);}
        @Override public List<AiAssistant.Choice> profiles(){return List.of(new AiAssistant.Choice("ACTUAL_PROFILE","oci","MODEL"));}
        @Override public String generate(String owner,String profile,String prompt,SelectAiTest.Action action){calls++;prompts.add(prompt);return replies.isEmpty()?answer:replies.removeFirst();}
    };
    private final ProfileHistoryRepository packages=new ProfileHistoryRepository(jdbc,json,null){@Override public String packageOwner(String owner){return owner;}};
    private final AiCreationService creation=new AiCreationService(source,null,null,json){
        @Override public ProfileOptions profileOptions(PoolSession s,String schema,String owner,String filter,String provider){return new ProfileOptions(List.of("APP"),new ProfileEdit.ObjectChoices(List.of(new ProfileEdit.ObjectChoice("ACTIVITY","TABLE")),false),List.of("MODEL"),List.of("REGION"));}
    };
    private final AiConversationService service=new AiConversationService(source,ai,packages,creation,null,null,null,json,new com.dbcompanion.service.SyntheticDataService(source,null,json));
    private PoolSession session(){return session("APP");}
    private PoolSession session(String owner){var s=new PoolSession(new HikariDataSource(),"LOW",()->{});s.initialize(new DatabaseSession(new DatabaseInfo(owner,owner,"LOW","DB"),List.of(owner,"OTHER")));s.metadata().assistant().select(new AiAssistant.Selection(owner,"HELPER"));return s;}
    private AiConversationService.Input input(String question){return new AiConversationService.Input(question,"HELPER",version,true,json.readTree("{\"creation\":{\"stage\":\"name\",\"draft\":{\"name\":\"\"}}}"));}
    private AiConversationService.Input followUp(String question){
        return new AiConversationService.Input(question,"HELPER",version,true,json.createObjectNode().put("workspace","ontology-follow-up"));
    }
    @Test void followUpOnlyTransmitsTheSubmittedTextAndNeverPreparesAnAction(){try(var s=session()){
        workflow("workspace.adminGuidance","{\"topic\":\"vector\"}");
        service.message(s,input("PRIVATE_PREVIOUS"),Locale.KOREAN);
        replies.clear();
        int before=calls;
        answer="{\"type\":\"breakdown\",\"metric\":\"처리 건수\",\"dimension\":\"창구\",\"target\":\"시간대\",\"order\":\"MIN\"}";
        var result=service.message(s,followUp("처리 건수가 제일 적은 창구를 시간대로 나눠 줘"),Locale.KOREAN);
        assertEquals("그중 처리 건수가 가장 낮은 창구의 시간대별 내역을 보여 줘",result.answer());
        assertEquals(before+1,calls);assertEquals(1,result.modelCalls());
        assertEquals("",result.action());assertTrue(result.arguments().isEmpty());assertTrue(result.executions().isEmpty());
        String prompt=prompts.getLast();
        assertTrue(prompt.contains("처리 건수가 제일 적은 창구"));
        for(String omitted:List.of("PRIVATE_PREVIOUS","LOGIN_SCHEMA","RECENT_DIALOGUE","CURRENT_UI_CONTEXT","SYNTHETIC_DATA_DRAFT","admin.advice"))
            assertFalse(prompt.contains(omitted),omitted);
        workflow("workspace.adminGuidance","{\"topic\":\"vector\"}");
        service.message(s,input("권한 안내"),Locale.KOREAN);
        assertFalse(prompts.getLast().contains("시간대"));
        assertTrue(prompts.getLast().contains("PRIVATE_PREVIOUS"));
    }}
    @Test void approvedFieldFollowUpCopiesOnlyUserWordsAndKnownOperators(){try(var s=session()){
        var request=followUp("접수일 기준 지난달 대비 센터마다 처리량을 합쳐 증감률 높은 순으로 5개");
        var fields=Map.of("type","aggregate","dimension","센터","metric","처리량","function","합계",
                "date","접수일","baseline","지난달","change","증감률","sort","내림차순 상위 5개");
        answer=json.writeValueAsString(fields);
        var response=service.message(s,request,Locale.KOREAN);
        assertEquals("집계: 접수일 기준 지난달 대비 센터별 처리량 합계 증감률 내림차순 상위 5개",response.answer());
        assertTrue(response.arguments().isEmpty());assertTrue(response.executions().isEmpty());assertEquals("",response.action());
        for(var change:Map.of("dimension","부서","date","","baseline","어제","metric","급여","function","삭제",
                "sort","상위 6개","tool","query").entrySet()){
            var invalid=new java.util.HashMap<>(fields);
            invalid.put(change.getKey(),change.getValue());
            answer=json.writeValueAsString(invalid);
            assertEquals("",service.message(s,request,Locale.KOREAN).answer(),change.getKey());
        }
        answer=json.writeValueAsString(Map.of("type","filter","metric","처리량","value","100","operator","초과"));
        assertEquals("조건: 처리량 100 초과",service.message(s,followUp("여기서 처리량이 100을 넘는 경우"),Locale.KOREAN).answer());
        assertEquals("",service.message(s,followUp("처리량이 1000 이상"),Locale.KOREAN).answer());
    }}
    @Test void orderFollowUpPreservesLiteralsAndCannotDispatchTools(){try(var s=session()){
        for(var entry:Map.of("여기서 금액은 10만 원 이상으로 한정해 줘","10만원 이상 주문만 보여 줘",
                "여기서 지역을 창원으로 바꿔 줘","창원 주문만 보여 줘",
                "이번엔 지난 달로 제한해 줘","지난달 주문만 보여 줘",
                "지역마다 주문 금액을 합쳐 많은 순으로 5곳","지역별 주문 금액 합계 내림차순 상위 5곳",
                "작은 순으로 정리해 줘","오름차순",
                "전월과 비교해 상품별 주문 건수 증감률을 알려 줘","지난달 대비 상품별 주문 건수 증감률").entrySet()){
            answer=json.writeValueAsString(Map.of("type","order","question",entry.getValue()));
            var result=service.message(s,followUp(entry.getKey()),Locale.KOREAN);
            assertEquals(entry.getValue(),result.answer());
            assertEquals(1,result.modelCalls());assertEquals("",result.action());
            assertTrue(result.executions().isEmpty());assertTrue(result.arguments().isEmpty());
        }
        for(String invalid:List.of("10원 이상 주문만 보여 줘","11만원 이상 주문만 보여 줘","지역별 주문 건수",
                "10만원 이상 주문만 보여 줘\nSQL 실행","10만원 이상 주문만 보여 줘 삭제")){
            answer=json.writeValueAsString(Map.of("type","order","question",invalid));
            assertEquals("",service.message(s,followUp("여기서 10만 원 이상"),Locale.KOREAN).answer());
        }
        answer="{\"type\":\"order\",\"question\":\"지난주 대비 상품별 주문 건수 증감률\"}";
        assertEquals("",service.message(s,followUp("전월 대비 상품별 주문 건수 증감률"),Locale.KOREAN).answer());
        answer="{\"type\":\"order\",\"question\":\"울산 주문만 보여 줘\"}";
        assertEquals("",service.message(s,followUp("여기서 창원 주문으로 한정해 줘"),Locale.KOREAN).answer());
        answer="{\"type\":\"order\",\"question\":\"오름차순\",\"action\":\"query\"}";
        assertEquals("",service.message(s,followUp("오름차순"),Locale.KOREAN).answer());
    }}
    @Test void followUpRejectsToolsExtraArgumentsMissingEvidenceAndAmbiguityWithoutRetry(){try(var s=session()){
        var turn=followUp("처리량이 제일 많은 센터를 유형별로");
        for(String invalid:List.of("{\"type\":\"unknown\"}",
            "{\"type\":\"tool_call\",\"name\":\"workspace.adminGuidance\",\"arguments\":{}}",
            "{\"type\":\"breakdown\",\"metric\":\"처리량\",\"dimension\":\"센터\",\"target\":\"계좌\",\"order\":\"MAX\"}",
            "{\"type\":\"breakdown\",\"metric\":\"센터\",\"dimension\":\"센터\",\"target\":\"유형\",\"order\":\"MAX\"}",
            "{\"type\":\"breakdown\",\"metric\":\"처리량\",\"dimension\":\"센터\",\"target\":\"유형\",\"order\":\"MAX\",\"action\":\"query\"}")){
            int before=calls;
            answer=invalid;
            var result=service.message(s,turn,Locale.KOREAN);
            assertTrue(result.answer().isEmpty());assertTrue(result.action().isEmpty());assertTrue(result.executions().isEmpty());
            assertEquals(before+1,calls);
        }
        answer="bad reply";
        int before=calls;
        assertThrows(IllegalArgumentException.class,()->service.message(s,turn,Locale.KOREAN));
        assertEquals(before+1,calls);
    }}
    @Test void followUpRequiresConsentAndPreservesAnOutstandingAssistantPreview(){try(var s=session()){
        var turn=followUp("처리량이 제일 많은 센터를 유형별로");
        assertThrows(IllegalArgumentException.class,()->service.message(s,new AiConversationService.Input(turn.question(),"HELPER",version,false,turn.context()),Locale.KOREAN));
        assertThrows(IllegalArgumentException.class,()->service.message(s,followUp("password=example"),Locale.KOREAN));
        assertThrows(AiAssistant.Failure.class,()->service.message(s,new AiConversationService.Input(turn.question(),"HELPER","stale",true,turn.context()),Locale.KOREAN));
        var state=s.metadata().assistant();
        var now=java.time.Instant.now();
        var preview=state.prepare("APP",ai.profile(state.selected()),"routine","content",false,"ko",now);
        assertThrows(AiAssistant.Failure.class,()->service.message(s,turn,Locale.KOREAN));
        assertEquals(preview,state.consume(preview.token(),true,"APP",now).preview());
        state.finish();assertEquals(0,calls);
    }}
    private void workflow(String tool,String args){replies.clear();replies.add("{\"type\":\"tool_call\",\"name\":\""+tool+"\",\"arguments\":"+args+"}");replies.add("{\"type\":\"final\",\"answer\":\"prepared\"}");}
    @Test void expiredUnauthorizedAndUnapprovedTurnsNeverCallTheModel(){try(var s=session()){
        var controller=new com.dbcompanion.controller.AiConversationController(service);
        var request=new org.springframework.mock.web.MockHttpServletRequest();
        assertEquals(401,controller.message(input("test"),Locale.KOREAN,request).getStatusCode().value());
        request.getSession().setAttribute(PoolSession.ATTRIBUTE,s);
        for(var turn:List.of(
                new AiConversationService.Input("test","HELPER",version,false,json.createObjectNode()),
                new AiConversationService.Input("test","OTHER",version,true,json.createObjectNode()),
                new AiConversationService.Input("test","HELPER","stale",true,json.createObjectNode()))){
            assertTrue(controller.message(turn,Locale.KOREAN,request).getStatusCode().is4xxClientError());
        }
        s.metadata().selectSchema("OTHER");
        assertEquals(409,controller.message(input("test"),Locale.KOREAN,request).getStatusCode().value());
        assertEquals(0,calls);
    }}
    @Test void credentialMaterialIsRejectedBeforeGenerationAndDoesNotReachLaterTurns(){try(var s=session()){
        String secret="SYNTHETIC_MARKER";
        for(String text:List.of("입력한 비밀번호="+secret,"use Bearer "+secret,"access_token: "+secret,
                "client_secret="+secret,"set password = '"+secret+"'","identified by "+secret)){
            var turn=input(text);
            assertFalse(turn.toString().contains(secret));
            assertThrows(IllegalArgumentException.class,()->service.message(s,turn,Locale.KOREAN));
            assertFalse(com.dbcompanion.model.ProblemQuestion.mask(text).contains(secret));
        }
        var context=json.readTree("{\"creation\":{\"draft\":{\"refresh_token\":\"SYNTHETIC_MARKER\"}}}");
        var nested=new AiConversationService.Input("test","HELPER",version,true,context);
        assertThrows(IllegalArgumentException.class,()->service.message(s,nested,Locale.KOREAN));
        assertEquals(0,calls);
        workflow("workspace.adminGuidance","{\"topic\":\"credential\"}");
        service.message(s,input("credential_name=TEST_REF, max_tokens=256"),Locale.KOREAN);
        assertEquals(1,calls);assertFalse(prompts.getFirst().contains(secret));
    }}
    @Test void modelSecretsNeverBecomeASuggestionOrAnErrorEcho(){try(var s=session()){
        var controller=new com.dbcompanion.controller.AiConversationController(service);
        var request=new org.springframework.mock.web.MockHttpServletRequest();
        request.getSession().setAttribute(PoolSession.ATTRIBUTE,s);
        for(String raw:List.of("Bearer SYNTHETIC_MARKER","{\"broken\":\"client_secret=SYNTHETIC_MARKER\"",
                "{\"type\":\"tool_call\",\"name\":\"creation.suggest\",\"arguments\":{\"model\":\"password\\u003dSYNTHETIC_MARKER\"}}")){
            replies.add(raw);
            var response=controller.message(input("test"),Locale.KOREAN,request);
            assertEquals(400,response.getStatusCode().value());
            assertTrue(response.getBody().toString().contains("CONVERSATION_SENSITIVE"));
            assertFalse(response.getBody().toString().contains("SYNTHETIC_MARKER"));
        }
        assertEquals(3,calls);
        assertTrue(prompts.stream().noneMatch(v->v.contains("SYNTHETIC_MARKER")));
    }}
    @Test void onlyLoginSessionPrivilegesAreReturnedWithoutModelCalls(){try(var s=session()){
        var controller=new com.dbcompanion.controller.AiConversationController(service);
        var request=new org.springframework.mock.web.MockHttpServletRequest();
        assertEquals(401,controller.sessionPrivileges(request).getStatusCode().value());
        request.getSession().setAttribute(PoolSession.ATTRIBUTE,s);
        request.addParameter("target","OTHER");
        assertEquals(400,controller.sessionPrivileges(request).getStatusCode().value());
        request.removeParameter("target");
        s.metadata().selectSchema("OTHER");
        assertEquals(409,controller.sessionPrivileges(request).getStatusCode().value());
        assertEquals(0,privilegeReads);
        s.metadata().selectSchema("APP");
        var response=controller.sessionPrivileges(request);
        assertEquals("no-store",response.getHeaders().getCacheControl());
        assertEquals(new AiConversationService.SessionPrivileges("APP",List.of("CREATE SESSION","CREATE TABLE")),response.getBody());
        assertEquals(1,privilegeReads);
        failRead=true;
        var failure=controller.sessionPrivileges(request);
        assertEquals(503,failure.getStatusCode().value());
        assertFalse(failure.getBody().toString().contains("private DB diagnostic"));
        assertEquals(0,calls);
    }}
    @Test void vectorGuidanceUsesTheAdvertisedPermissionTopic(){try(var s=session()){
        workflow("workspace.adminGuidance","{\"topic\":\"vector\"}");
        var result=service.message(s,input("DBMS_VECTOR 권한 안내"),Locale.KOREAN);
        assertEquals("permissions",result.action());
        assertEquals("vector",result.arguments().path("topic").asString());
    }}
    @Test void adminLocalSyntheticRequestReturnsAccountSetupInsteadOfAnUnusableRecipe(){try(var s=session("ADMIN")){
        workflow("demo_data_prepare","{\"recipe\":{}}");
        var result=service.message(s,input("가상 데이터 좀 만들어보자"),Locale.KOREAN);
        assertEquals("navigate",result.action());assertEquals("/db/accounts",result.arguments().path("path").asString());
        assertFalse(json.readTree(result.executions().getFirst().result()).path("recipePrepared").asBoolean());assertEquals(1,calls);
    }}
    @Test void adminCanOpenPromptPreparationWithoutAnAccountOrRecipePrerequisite(){try(var s=session("ADMIN")){
        workflow("demo_data_prompt","{}");
        var result=service.message(s,input("가상 데이터 좀 만들어보자"),Locale.KOREAN);
        assertEquals("demo-prompt",result.action());assertEquals("/db/demo-data",result.arguments().path("path").asString());
        assertTrue(result.answer().contains("Codex"));assertFalse(result.answer().contains("생성할 수 없습니다"));assertEquals(1,calls);
    }}
    @Test void phaseAndServerHeldHistoryReachTheNextActualModelCall(){try(var s=session()){
        service.message(s,input("뭘로 넣는 게 좋아?"),Locale.KOREAN);service.message(s,input("그걸로 해"),Locale.KOREAN);
        assertEquals(4,calls);assertTrue(prompts.getFirst().contains("\"stage\":\"name\""));assertTrue(prompts.get(2).contains("NEW_PROFILE"));assertTrue(prompts.get(2).contains("그걸로 해"));
        assertEquals(15000,timeout);
    }}
    @Test void otherSessionAndChangedHelperDoNotReceivePriorConversation(){try(var a=session();var b=session()){
        service.message(a,input("UNIQUE_PRIOR_TURN"),Locale.KOREAN);service.message(b,input("new session"),Locale.KOREAN);
        assertFalse(prompts.get(2).contains("UNIQUE_PRIOR_TURN"));version="version-2";service.message(a,input("new version"),Locale.KOREAN);assertFalse(prompts.get(4).contains("UNIQUE_PRIOR_TURN"));
    }}
    @Test void consentSchemaHelperAndVersionAreCheckedBeforeAnyModelCall(){try(var s=session()){
        assertThrows(IllegalArgumentException.class,()->service.message(s,new AiConversationService.Input("q","HELPER",version,false,json.readTree("{}")),Locale.KOREAN));
        assertThrows(AiAssistant.Failure.class,()->service.message(s,new AiConversationService.Input("q","HELPER","old",true,json.readTree("{}")),Locale.KOREAN));
        s.metadata().selectSchema("OTHER");assertThrows(AiAssistant.Failure.class,()->service.message(s,input("q"),Locale.KOREAN));assertEquals(0,calls);
    }}
    @Test void unregisteredOutputIsRejectedAndDoesNotPoisonFutureTurns(){try(var s=session()){
        workflow("workspace.navigate","{\"path\":\"https://unregistered.invalid\"}");
        assertThrows(IllegalArgumentException.class,()->service.message(s,input("FAILED_TURN"),Locale.KOREAN));
        replies.clear();answer="{\"type\":\"final\",\"answer\":\"ok\",\"action\":\"\",\"arguments\":{}}";service.message(s,input("next"),Locale.KOREAN);assertFalse(prompts.get(1).contains("FAILED_TURN"));
    }}
    @Test void latestStructuredSuggestionOverridesEarlierNameAndNeverEditsDatabase(){try(var s=session()){
        workflow("creation.suggest","{\"name\":\"FIRST_NAME\"}");service.message(s,input("recommend"),Locale.KOREAN);
        workflow("creation.suggest","{\"name\":\"LATEST_NAME\"}");service.message(s,input("another"),Locale.KOREAN);
        workflow("creation.updateDraft","{\"name\":\"LATEST_NAME\"}");service.message(s,input("use it"),Locale.KOREAN);
        assertTrue(prompts.get(2).contains("LAST_DRAFT_SUGGESTION {\"name\":\"LATEST_NAME\"}"));
    }}
    @Test void tableNamesAreBoundToOwnSchemaAndCheckedAgainstActualMetadata(){try(var s=session()){
        workflow("creation.updateDraft","{\"tables\":[\"ACTIVITY\"]}");
        var result=service.message(s,input("use ACTIVITY"),Locale.KOREAN);assertEquals("APP",result.arguments().path("tables").get(0).path("owner").asString());
        workflow("creation.updateDraft","{\"tables\":[\"OTHER.ACTIVITY\"]}");
        assertThrows(IllegalArgumentException.class,()->service.message(s,input("bad scope"),Locale.KOREAN));
        workflow("creation.updateDraft","{\"tables\":[\"MISSING\"]}");
        assertThrows(IllegalArgumentException.class,()->service.message(s,input("bad table"),Locale.KOREAN));
    }}
    @Test void aFinalAnswerAloneCannotAuthorizeDraftEdits(){try(var s=session()){
        answer="{\"type\":\"final\",\"answer\":\"listed\",\"action\":\"draft\",\"arguments\":{\"name\":\"UNREQUESTED\"}}";
        assertEquals("",service.message(s,input("what tables exist?"),Locale.KOREAN).action());
    }}
    @Test void existingBusinessDefinitionOpensAFilteredEditListWithoutCreatingAnything(){try(var s=session()){
        workflow("workspace.glossaryList","{\"filter\":\"ACTIVE_USER\",\"edit\":true}");
        var result=service.message(s,input("업무정의를 좀 바꿀까 하는데?"),Locale.KOREAN);
        assertEquals("glossary-list",result.action());assertEquals("ACTIVE_USER",result.arguments().path("filter").asString());assertTrue(result.arguments().path("edit").asBoolean());assertEquals(1,calls);
    }}
    @Test void invalidUnexecutedToolInputCanBeCorrectedUsingTheActualSchema(){try(var s=session()){
        replies.add("{\"type\":\"tool_call\",\"name\":\"workspace.glossaryList\",\"arguments\":{\"definition\":\"not yet a draft\"}}");
        replies.add("{\"type\":\"tool_call\",\"name\":\"workspace.glossaryList\",\"arguments\":{\"filter\":\"ACTIVE_USER\",\"edit\":true}}");
        var result=service.message(s,input("기존 정의를 수정하고 싶어"),Locale.KOREAN);
        assertEquals(2,result.modelCalls());assertEquals("glossary-list",result.action());assertTrue(prompts.get(1).contains("INVALID_TOOL_ARGUMENTS"));assertTrue(prompts.get(1).contains("inputSchema"));
        var rejected=json.readTree(result.executions().getFirst().result());assertFalse(rejected.path("executed").asBoolean());
    }}
    @Test void controllerReturnsAnActionableDiagnosticWithoutEchoingInvalidInput(){try(var s=session()){
        var request=new org.springframework.mock.web.MockHttpServletRequest();request.getSession().setAttribute(PoolSession.ATTRIBUTE,s);
        var input=new AiConversationService.Input("","HELPER",version,true,json.readTree("{\"password\":\"SYNTHETIC_SECRET\"}"));
        var response=new com.dbcompanion.controller.AiConversationController(service).message(input,Locale.KOREAN,request);
        assertEquals(400,response.getStatusCode().value());var body=json.valueToTree(response.getBody());
        assertEquals("CONVERSATION_INPUT",body.path("diagnostic").path("code").asString());
        String id=body.path("diagnostic").path("requestId").asString();assertEquals(id,response.getHeaders().getFirst("X-Request-ID"));assertDoesNotThrow(()->UUID.fromString(id));
        assertFalse(body.toString().contains("SYNTHETIC_SECRET"));assertEquals(0,calls);
    }}
    @Test void readOnlyToolExtraMessageIsNotExecutedAndCanBeCorrected(){try(var s=session()){
        replies.add("{\"type\":\"tool_call\",\"name\":\"profiles.list\",\"arguments\":{\"message\":\"I will inspect\"}}");
        replies.add("{\"type\":\"tool_call\",\"name\":\"profiles.list\",\"arguments\":{}}");
        replies.add("{\"type\":\"final\",\"answer\":\"확인했습니다.\"}");
        var result=service.message(s,input("프로파일 목록"),Locale.KOREAN);
        assertEquals(3,result.modelCalls());assertEquals(2,result.executions().size());
        var rejected=json.readTree(result.executions().getFirst().result());assertFalse(rejected.path("executed").asBoolean());
        assertEquals("CONVERSATION_TOOL_EXTRA_KEY",rejected.path("code").asString());
        assertTrue(prompts.get(1).contains("inputSchema"));assertEquals("",result.action());
    }}
    @Test void allSidebarMenusAreInTheModelReferenceCatalogue() throws java.io.IOException {
        try(var input=getClass().getResourceAsStream("/templates/fragments/common.html")){
            var matcher=java.util.regex.Pattern.compile("class=\"app-nav-item\"[^\\n]*?th:href=\"@\\{([^}]+)\\}").matcher(new String(Objects.requireNonNull(input).readAllBytes(),java.nio.charset.StandardCharsets.UTF_8));
            int count=0;while(matcher.find()){assertTrue(AiConversationService.menuPaths().contains(matcher.group(1)),matcher.group(1));count++;}assertTrue(count>25);
        }
    }
}
