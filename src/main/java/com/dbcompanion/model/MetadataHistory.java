package com.dbcompanion.model;

import java.util.List;
import com.dbcompanion.common.i18n.UiNotice;
import com.fasterxml.jackson.annotation.JsonIgnore;

public final class MetadataHistory {
    private MetadataHistory() {}
    public enum SetupStep { AUDIT_UPDATE, TRIGGER_UPDATE, INSTALL, ENABLE, INSPECT, NONE }
    public enum SetupAccess { ALLOWED, REQUIRED, UNCONFIRMED }
    /** Display guidance only; mutation endpoints still perform their own authorization. */
    public record SetupDiagnostics(String reason,String requiredAction,String triggerScope,List<String> missingSessionPrivileges,List<String> missingOwnerDirectPrivileges,List<String> missingAssets,List<String> missingPrivileges,boolean fullSetIncludesInstallation) {
        public SetupDiagnostics {missingSessionPrivileges=List.copyOf(missingSessionPrivileges);missingOwnerDirectPrivileges=List.copyOf(missingOwnerDirectPrivileges);missingAssets=List.copyOf(missingAssets);missingPrivileges=List.copyOf(missingPrivileges);}
    }
    public record Setup(SetupStep nextStep, SetupAccess access,SetupDiagnostics diagnostics) {public Setup(SetupStep nextStep,SetupAccess access){this(nextStep,access,null);}}
    public record State(boolean installed, boolean enabled, boolean healthy, String message,
                        String beforeTrigger, String afterTrigger, String triggerOwner,
                        boolean canManage, String managementMessage,
                        @JsonIgnore UiNotice messageNotice, @JsonIgnore UiNotice managementNotice, Setup setup) {
        public State(boolean installed,boolean enabled,boolean healthy,String message,String beforeTrigger,
                     String afterTrigger,String triggerOwner,boolean canManage,String managementMessage,
                     UiNotice messageNotice,UiNotice managementNotice) {
            this(installed,enabled,healthy,message,beforeTrigger,afterTrigger,triggerOwner,canManage,managementMessage,messageNotice,managementNotice,null);
        }
        public State(boolean installed,boolean enabled,boolean healthy,String message,String beforeTrigger,
                     String afterTrigger,String triggerOwner,boolean canManage,String managementMessage) {
            this(installed,enabled,healthy,message,beforeTrigger,afterTrigger,triggerOwner,canManage,managementMessage,null,null);
        }
        public State(boolean installed,boolean enabled,boolean healthy,UiNotice message,String beforeTrigger,
                     String afterTrigger,String triggerOwner,boolean canManage,String managementMessage) {
            this(installed,enabled,healthy,"",beforeTrigger,afterTrigger,triggerOwner,canManage,managementMessage,message,null);
        }
        @Override public String message() { return messageNotice==null?message:messageNotice.render(); }
        @Override public String managementMessage() { return managementNotice==null?managementMessage:managementNotice.render(); }
        public State withAccess(boolean allowed, String reason) {
            return new State(installed, enabled, healthy, message, beforeTrigger, afterTrigger, triggerOwner, allowed, reason,messageNotice,null,setup);
        }
        public State withAccess(boolean allowed, UiNotice reason) {
            return new State(installed, enabled, healthy, message, beforeTrigger, afterTrigger, triggerOwner, allowed, "",messageNotice,reason,setup);
        }
        public State withSetup(SetupStep nextStep, SetupAccess access) {
            return new State(installed,enabled,healthy,message,beforeTrigger,afterTrigger,triggerOwner,canManage,managementMessage,messageNotice,managementNotice,new Setup(nextStep,access));
        }
        public State withDiagnostics(SetupDiagnostics diagnostics){return new State(installed,enabled,healthy,message,beforeTrigger,afterTrigger,triggerOwner,canManage,managementMessage,messageNotice,managementNotice,new Setup(setup.nextStep(),setup.access(),diagnostics));}
    }
    public record Configuration(boolean installed, boolean needsUpgrade, boolean enabled, String triggerOwner) {}
    public record Change(String seq, String eventId, String changedAt, String changedBy, String schema,
                         String table, String column, String kind, String annotationName, String beforeJson, String afterJson) {}
    public record Page(List<Change> entries, int page, boolean hasNext) {}
    public record Toggle(String schema, String table, boolean enabled) {}
}
