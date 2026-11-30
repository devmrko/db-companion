package com.dbcompanion.service;

import com.dbcompanion.model.SyntheticData;
import java.util.*;
import org.springframework.ai.chat.model.ToolContext;
import org.springframework.ai.support.ToolCallbacks;
import org.springframework.ai.tool.ToolCallback;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import tools.jackson.databind.json.JsonMapper;

/** Spring AI derives the tool name, description and JSON schema from this annotated service adapter. */
public final class SyntheticDataTools {
    private static final ToolCallback CALLBACK=ToolCallbacks.from(new SyntheticDataTools())[0];
    private SyntheticDataTools() {}
    @Tool(name="demo_data_prepare",description="Open/update a local synthetic-data recipe for practice or missing sample tables. No SQL execution or DB changes. Ask for missing business purpose, representative questions, rules, dates, row counts, prefix and seed. Input is the complete current recipe, preserving existing values when only one changes. Each table gets automatic numeric ID; omit ID from columns. Up to 3 tables, total 10000 rows, 1-12 columns per table. Kinds: INTEGER/DECIMAL require minimum/maximum; CHOICE requires 1-20 values (cycles evenly); TEXT uses optional values[0] prefix; DATE cycles inclusive startDate..endDate; REFERENCE references an earlier table name's ID. Use only uppercase simple identifiers; no SQL. Dates are DATE only, no timestamps. No NULLs, weighted distributions, append, cleanup or business-rule proof is supported. Explain these limits if asked. Partial input may use nulls and empty tables to open the screen before clarifying. Never invent user approval. Menu and chat use the same recipe; user separately reviews and applies on the page.",returnDirect=true)
    public Map<String,Object> prepare(@ToolParam(description="Complete current structured recipe, or partial recipe with missing fields null. No real customer data or secrets.") SyntheticData.Input recipe,
            @ToolParam(required=false,description="Concise reply in the user's language. Ask the most important missing condition if incomplete, or summarize the requested change. Never claim DB creation or verification.") String message,ToolContext context){
        Object target=context.getContext().get("prepareSyntheticData");
        if(!(target instanceof java.util.function.Function<?,?>))throw new IllegalArgumentException("CONVERSATION_TOOL_CONTEXT");
        @SuppressWarnings("unchecked") var invoke=(java.util.function.Function<SyntheticData.Input,SyntheticData.Input>)target;
        if(message!=null&&message.length()>2000)throw new IllegalArgumentException("CONVERSATION_MESSAGE_LENGTH");
        var draft=invoke.apply(recipe);
        return Map.of("prepared",true,"databaseChanged",false,"action","demo-data","arguments",Map.of("recipe",draft),"answer","생성안을 작업 화면에 표시했습니다. 아직 DB에 생성하지 않았습니다.\n"+(message==null||message.isBlank()?"부족한 업무 조건과 테이블 구성을 입력하거나 대화로 알려주세요.":message));
    }
    public static AiConversationService.Tool contract(){var d=CALLBACK.getToolDefinition();var json=new JsonMapper();@SuppressWarnings("unchecked") var schema=(Map<String,Object>)json.readValue(d.inputSchema(),Map.class);return new AiConversationService.Tool(d.name(),d.description(),schema,"{prepared:true,databaseChanged:false,action:demo-data,arguments:{recipe},answer}; returnDirect=true");}
    public static boolean matches(String name){return CALLBACK.getToolDefinition().name().equals(name);}
    public static tools.jackson.databind.JsonNode invoke(tools.jackson.databind.JsonNode args,java.util.function.Function<SyntheticData.Input,SyntheticData.Input> action){
        var json=new JsonMapper();if(args==null||!args.isObject()||!Set.of("recipe","message").containsAll(args.propertyNames())||!args.path("recipe").isObject()||(args.has("message")&&!args.path("message").isString()))throw new IllegalArgumentException("CONVERSATION_TOOL_ARGUMENT");
        return json.readTree(CALLBACK.call(json.writeValueAsString(args),new ToolContext(Map.of("prepareSyntheticData",action))));
    }
}
