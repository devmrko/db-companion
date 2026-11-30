package com.dbcompanion.common.db;

import com.dbcompanion.common.exception.MetadataEditException;
import com.dbcompanion.common.i18n.UiMessages;
import java.util.Set;

/** Fixed lifecycle APIs; status is metadata, never a SET_ATTRIBUTE value. */
public final class AiLifecyclePolicy {
    private AiLifecyclePolicy() {}
    public static void validate(String value){
        if(value==null||!Set.of("ENABLED","DISABLED").contains(value))
            throw new MetadataEditException(400,"Invalid AI status",UiMessages.text("profileLifecycle.invalidStatus","ENABLED 또는 DISABLED를 선택하세요."));
    }
    public static String current(String value){
        if(value==null||!Set.of("ENABLED","DISABLED").contains(value))
            throw new MetadataEditException(409,"AI status unavailable",UiMessages.text("aiLifecycle.missing","AI 객체 상태를 확인하지 못했습니다. 새로고침하세요."));
        return value;
    }
    public static String sql(String owner,String kind,String value){
        validate(value);
        if(kind==null||!Set.of("PROFILE","TEAM","AGENT","TASK","TOOL").contains(kind))throw new IllegalArgumentException("Unsupported AI lifecycle kind");
        return "BEGIN "+ProfileHistorySql.object(owner,kind.equals("PROFILE")?"DBMS_CLOUD_AI":"DBMS_CLOUD_AI_AGENT")
            +"."+(value.equals("ENABLED")?"ENABLE_":"DISABLE_")+kind+"("+kind.toLowerCase(java.util.Locale.ROOT)+"_name => ?); END;";
    }
}
