package com.dbcompanion.service;

import java.util.Map;
import org.springframework.ai.support.ToolCallbacks;
import org.springframework.ai.tool.annotation.Tool;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Opens the existing prompt handoff menu. Never creates tables or requires a practice login. */
public final class DemoDataPromptTool {
    private static final org.springframework.ai.tool.ToolCallback CALLBACK=ToolCallbacks.from(new DemoDataPromptTool())[0];
    private DemoDataPromptTool(){}
    @Tool(name="demo_data_prompt",description="Default entry for creating practice, sample or synthetic data. Open the existing practice-data menu, where the user enters a scenario, questions and rules, reviews/copies an execution prompt and uses it in Codex. ADMIN may prepare a prompt for an explicitly named ordinary target account. No DB changes, SQL execution or extra AI calls. No account prerequisite for opening this menu. Use demo_data_prepare only if the user explicitly requests the optional in-app bounded generator.",returnDirect=true)
    public Map<String,Object> open(){
        String answer=com.dbcompanion.common.i18n.UiMessages.text("demoData.promptHandoff","실습 데이터 준비 메뉴에서 업무 조건을 입력하고 ‘프롬프트 만들기’를 선택하세요. 생성한 프롬프트를 복사해 Codex에서 사용하면 됩니다. 실제 실행 전에는 지정한 대상 계정과 권한을 준비하세요.");
        return Map.of("prepared",true,"databaseChanged",false,"action","demo-prompt","arguments",Map.of("path","/db/demo-data"),"answer",answer);
    }
    public static boolean matches(String name){return CALLBACK.getToolDefinition().name().equals(name);}
    public static AiConversationService.Tool contract(){
        var d=CALLBACK.getToolDefinition();@SuppressWarnings("unchecked") var schema=(Map<String,Object>)new JsonMapper().readValue(d.inputSchema(),Map.class);
        return new AiConversationService.Tool(d.name(),d.description(),schema,"{prepared:true,databaseChanged:false,action:demo-prompt,arguments:{path:/db/demo-data},answer}; returnDirect=true");
    }
    public static JsonNode invoke(JsonNode args){
        if(args==null||!args.isObject()||args.size()!=0)throw new IllegalArgumentException("CONVERSATION_TOOL_ARGUMENT");
        return new JsonMapper().readTree(CALLBACK.call("{}"));
    }
}
