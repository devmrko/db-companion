package com.dbcompanion.model;

import java.util.*;

/** Only the ordinary CREATE SESSION role for direct logon via local or IAM-mapped data roles. */
public final class DdsLogonRole {
    private DdsLogonRole() {}
    public record Draft(String databaseRole,String dataRole) {}
    public record State(boolean exists,boolean safe,boolean sessionGranted,boolean linked,
                        boolean targetEnabled,boolean canCreate,boolean canGrantSession,boolean canGrantRole) {}
    public record Preview(String token,String confirmation,String databaseRole,String dataRole,List<String> statements) {
        public Preview { statements=List.copyOf(statements); }
    }
    public record Apply(String token,String confirmation,boolean consent) {}
    public record ConnectionGrant(String startTime,String endTime) {}
    public static boolean linked(List<ConnectionGrant> grants){
        DdsManagement.require(grants.size()<=1&&grants.stream().allMatch(grant->grant.startTime()==null&&grant.endTime()==null),"unsupported");
        return !grants.isEmpty();
    }
    public static List<String> statements(Draft draft,State state){
        DdsManagement.require(draft!=null,"invalid");
        String role=DdsManagement.id(draft.databaseRole()),dataRole=DdsManagement.id(draft.dataRole());
        DdsManagement.require(!Set.of("ADMIN","SYS","SYSTEM","PUBLIC","CONNECT","RESOURCE","DBA").contains(draft.databaseRole())&&!draft.databaseRole().equals(draft.dataRole()),"invalid");
        DdsManagement.require(state.targetEnabled(),"logonRoleTarget");
        DdsManagement.require(!state.exists()||state.safe(),"logonRoleUnsafe");
        var sql=new ArrayList<String>();
        if(!state.exists()){DdsManagement.require(state.canCreate(),"logonRolePrivilege");sql.add("CREATE ROLE "+role);}
        if(!state.sessionGranted()){DdsManagement.require(state.canGrantSession(),"logonRolePrivilege");sql.add("GRANT CREATE SESSION TO "+role);}
        if(!state.linked()){DdsManagement.require(!state.exists()||state.canGrantRole(),"assignmentPrivilege");sql.add("GRANT "+role+" TO "+dataRole);}
        return List.copyOf(sql);
    }
    public static void verify(State after){DdsManagement.require(after.exists()&&after.safe()&&after.sessionGranted()&&after.linked()&&after.targetEnabled(),"verifyFailed");}
}
