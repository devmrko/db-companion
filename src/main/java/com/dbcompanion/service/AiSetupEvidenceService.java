package com.dbcompanion.service;

import com.dbcompanion.common.db.OracleErrorDetails;
import com.dbcompanion.common.db.PoolSession;
import com.dbcompanion.model.AiAssistant;
import com.dbcompanion.model.SetupEvidence;
import java.util.List;
import java.util.function.Supplier;
import org.springframework.stereotype.Service;

@Service
public class AiSetupEvidenceService {
    private final AiExecutionHistoryService conversations;
    private final ProblemQuestionService problems;
    private final AiAssistantService assistant;
    public AiSetupEvidenceService(AiExecutionHistoryService conversations, ProblemQuestionService problems) {
        this(conversations,problems,null);
    }
    @org.springframework.beans.factory.annotation.Autowired
    public AiSetupEvidenceService(AiExecutionHistoryService conversations,ProblemQuestionService problems,AiAssistantService assistant){
        this.conversations=conversations;this.problems=problems;this.assistant=assistant;
    }
    public List<SetupEvidence.Group> read(PoolSession session, String profile) {
        if (!session.metadata().info().username().equals(session.metadata().selectedSchema()))
            throw new IllegalArgumentException("Saved evidence requires owner schema");
        if (profile == null || profile.isBlank() || profile.length() > 128) throw new IllegalArgumentException("Invalid profile");
        return List.of(group("conversation", () -> conversations.recentMetadata(session, profile), null),
                group("problem", () -> problems.recentMetadata(session, profile), () -> problems.status(session)));
    }
    private SetupEvidence.Group group(String name, Supplier<List<SetupEvidence.Item>> read, Supplier<String> storage) {
        try {
            var items = read.get();
            return new SetupEvidence.Group(name, items.isEmpty() ? "EMPTY" : "RECORDED", items);
        } catch (RuntimeException ex) {
            return new SetupEvidence.Group(name, failedRead(ex, storage), List.of());
        }
    }
    public com.dbcompanion.model.SetupHistoryReview.Result review(PoolSession session,String profile,
            List<com.dbcompanion.model.AiProfileAttribute> attributes){
        if(!session.metadata().info().username().equals(session.metadata().selectedSchema()))
            throw new IllegalArgumentException("Saved evidence requires owner schema");
        try {
            String version=null;
            try{if(assistant!=null)version=assistant.profileVersion(session,profile);}catch(RuntimeException ex){version=null;}
            var rows=problems.setupHistory(session,profile,attributes,version);
            return new com.dbcompanion.model.SetupHistoryReview.Result(rows.isEmpty()?"EMPTY":"RECORDED",rows);
        } catch (RuntimeException ex) {
            return new com.dbcompanion.model.SetupHistoryReview.Result(failedRead(ex, () -> problems.status(session)), List.of());
        }
    }

    private static String failedRead(RuntimeException failure, Supplier<String> storage) {
        if (storage != null && failure instanceof AiAssistant.Failure condition
                && ProblemQuestionService.STORAGE_MISSING.equals(condition.key())) return "NOT_INSTALLED";
        int code = Math.abs(OracleErrorDetails.firstCode(failure));
        if (code == 1031) return "PERMISSION_DENIED";
        // ORA-00942 alone is ambiguous: missing object and denied visibility can look identical.
        if (code == 942 && storage != null) {
            try {
                if ("MISSING".equals(storage.get())) return "NOT_INSTALLED";
            } catch (RuntimeException readinessFailure) {
                if (Math.abs(OracleErrorDetails.firstCode(readinessFailure)) == 1031) return "PERMISSION_DENIED";
            }
        }
        return "READ_FAILED";
    }
}
