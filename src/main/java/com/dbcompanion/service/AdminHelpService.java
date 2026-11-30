package com.dbcompanion.service;

import com.dbcompanion.common.db.MetadataSql;
import com.dbcompanion.common.i18n.UiMessages;
import java.util.*;

/** Shared read-only role guidance; no database or grant executor. */
public final class AdminHelpService {
    private AdminHelpService() {}
    public record Instruction(String key,String sql) {}
    public static List<Instruction> instructions(String owner){
        String target=MetadataSql.identifier(owner);
        return List.of(
            new Instruction("table","GRANT CREATE TABLE TO "+target+";"),
            new Instruction("function","GRANT CREATE PROCEDURE TO "+target+";"),
            new Instruction("text","GRANT EXECUTE ON CTXSYS.CTX_DDL TO "+target+";"),
            new Instruction("credential","GRANT EXECUTE ON DBMS_CLOUD TO "+target+";"),
            new Instruction("vector","GRANT CREATE CREDENTIAL TO "+target+";"),
            new Instruction("profile","GRANT EXECUTE ON DBMS_CLOUD_AI TO "+target+";\nGRANT CREATE SEQUENCE TO "+target+";"),
            new Instruction("agent","GRANT EXECUTE ON DBMS_CLOUD_AI_AGENT TO "+target+";"),
            new Instruction("job","GRANT CREATE JOB TO "+target+";"),
            new Instruction("graph","GRANT CREATE PROPERTY GRAPH, CREATE VIEW TO "+target+";"),
            new Instruction("rdf","GRANT CREATE TABLE, CREATE VIEW, CREATE PROCEDURE, CREATE SEQUENCE, CREATE TRIGGER, CREATE TYPE TO "+target+";"));
    }
    public record Advice(String target,String actor,String privilegeStatus,String purpose,String steps,List<Instruction> instructions,List<String> verification,String link) {}
    public static Advice advice(String login,String target,String topic){
        if(target==null||!target.matches("[A-Z][A-Z0-9_$#]{0,124}"))throw new IllegalArgumentException("Invalid target");
        if(!login.equals("ADMIN")&&!login.equals(target))throw new SecurityException("Own account only");
        var requirements=Map.of("profile",List.of("profile"),"credential",List.of("credential"),"text",List.of("table","function","text"),
                "semantic",List.<String>of(),"metadata-history",List.<String>of(),"profile-history",List.of("table","profile"),
                "network",List.<String>of(),"dds",List.<String>of(),"agent",List.of("agent"),"table",List.of("table"));
        var keys=topic.equals("vector")?List.of("vector"):requirements.get(topic);if(keys==null)throw new IllegalArgumentException("Unknown help topic");
        String title=switch(topic){case "semantic"->"semanticTitle";case "metadata-history"->"historyTitle";case "profile-history"->"profileHistoryTitle";
            case "network","dds"->"adminOnly";default->topic;};
        String steps=switch(topic){case "semantic"->"semanticSteps";case "metadata-history"->"historySteps";case "profile-history"->"profileHistorySteps";default->"steps";};
        boolean accountGrant=Set.of("profile","credential","vector","text","agent","table","profile-history").contains(topic);
        String link=switch(topic){case "semantic"->"/db/accounts#semantic-access";case "metadata-history"->"/tables";
            case "network"->"/db/accounts#ai-network";case "dds"->"/db/security";default->"/db/accounts#companion-grants";};
        return new Advice(target,"ADMIN","NOT_CHECKED",UiMessages.text("adminHelp."+title,title),
                topic.equals("network")?UiMessages.text("aiNetwork.remedy","aiNetwork.remedy"):
                topic.equals("dds")?UiMessages.text("adminAdvice.dds","DDS의 계정·정책·권한 상태를 ADMIN으로 확인한 뒤 필요한 권한의 미리보기를 사용하세요."):
                topic.equals("semantic")?UiMessages.text("adminAdvice.semanticSteps","ADMIN으로 계정 생성·권한 설정의 의미 소스 패키지 권한에서 대상 사용자를 선택하세요. 현재 DB에서 발견한 패키지와 권한을 확인하고 SQL 미리보기를 검토·적용한 뒤, 대상 사용자로 다시 로그인해 소스와 콜백 연결을 확인하세요."):
                accountGrant?UiMessages.text("adminAdvice.grantSteps","권한 상태는 미확인입니다. ADMIN으로 계정 생성·권한 설정의 기존 계정 권한 설정에서 대상 계정과 필요한 기능을 선택하고, SQL을 검토한 뒤 적용하세요. 대상 계정으로 다시 로그인해 원래 기능을 확인하세요."):
                UiMessages.text("adminHelp."+steps,steps),instructions(target).stream().filter(v->keys.contains(v.key())).toList(),List.of(
                    "SELECT GRANTEE, PRIVILEGE FROM DBA_SYS_PRIVS WHERE GRANTEE = '"+target+"' ORDER BY PRIVILEGE;",
                    "SELECT GRANTEE, OWNER, TABLE_NAME, PRIVILEGE FROM DBA_TAB_PRIVS WHERE GRANTEE = '"+target+"' ORDER BY OWNER, TABLE_NAME, PRIVILEGE;"),link);
    }
}
