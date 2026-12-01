package com.dbcompanion;

import com.dbcompanion.common.db.*;
import com.dbcompanion.model.*;
import com.dbcompanion.model.DdsLogonRole.*;
import com.dbcompanion.repository.DdsLogonRoleRepository;
import com.dbcompanion.service.DdsLogonRoleService;
import com.zaxxer.hikari.HikariDataSource;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import static org.assertj.core.api.Assertions.*;

class DdsLogonRoleTest {
    final Draft draft=new Draft("TEST_CONNECT","TEST_DATA");
    State absent(){return new State(false,true,false,false,true,true,true,true);}
    PoolSession session(String user){var s=new PoolSession(new HikariDataSource(),"TEST",()->{});s.initialize(new DatabaseSession(new DatabaseInfo(user,user,"TEST","TEST"),List.of(user)));return s;}
    @Test void onlySessionPermissionAndExactLocallyManagedDataRoleCanBeLinked(){
        assertThat(DdsLogonRole.statements(draft,absent())).containsExactly("CREATE ROLE \"TEST_CONNECT\"","GRANT CREATE SESSION TO \"TEST_CONNECT\"","GRANT \"TEST_CONNECT\" TO \"TEST_DATA\"");
        assertThat(DdsLogonRole.statements(draft,new State(true,true,true,true,true,false,false,false))).isEmpty();
        assertThat(DdsLogonRole.statements(draft,new State(true,true,true,false,true,false,false,true))).containsExactly("GRANT \"TEST_CONNECT\" TO \"TEST_DATA\"");
        assertThatThrownBy(()->DdsLogonRole.statements(draft,new State(true,false,true,false,true,true,true,true))).hasMessage("logonRoleUnsafe");
        assertThatThrownBy(()->DdsLogonRole.statements(draft,new State(false,true,false,false,false,true,true,true))).hasMessage("logonRoleTarget");
        for(String role:List.of("SYS","DBA","CONNECT","X;DROP","role","TEST_DATA"))assertThatThrownBy(()->DdsLogonRole.statements(new Draft(role,"TEST_DATA"),absent())).isInstanceOf(DdsManagement.Failure.class);
    }
    @Test void existingTemporalOrAmbiguousConnectionGrantsAreNeverChangedToTimeless(){
        assertThat(DdsLogonRole.linked(List.of())).isFalse();
        assertThat(DdsLogonRole.linked(List.of(new ConnectionGrant(null,null)))).isTrue();
        for(var grants:List.of(List.of(new ConnectionGrant("2026-01-01",null)),List.of(new ConnectionGrant(null,"2026-12-31")),List.of(new ConnectionGrant(null,null),new ConnectionGrant(null,null))))
            assertThatThrownBy(()->DdsLogonRole.linked(grants)).hasMessage("unsupported");
    }
    static class Repository extends DdsLogonRoleRepository {
        State state=new State(false,true,false,false,true,true,true,true);final List<String> writes=new ArrayList<>();boolean fail;
        Repository(){super(new JdbcTemplate(new SessionDataSource()));}
        @Override public State inspect(Draft draft){return state;}
        @Override public List<String> dataRoles(){return List.of("TEST_DATA");}
        @Override public void execute(String sql){writes.add(sql);if(fail)throw new IllegalStateException("uncertain");state=new State(true,true,state.sessionGranted()||sql.startsWith("GRANT CREATE SESSION"),state.linked()||sql.equals("GRANT \"TEST_CONNECT\" TO \"TEST_DATA\""),true,true,true,true);}
    }
    @Test void previewNeverWritesAndApplyChecksStateReadbackAndOneUseIdentity(){
        var repository=new Repository();var service=new DdsLogonRoleService(new SessionDataSource(),repository);
        try(var admin=session("ADMIN");var other=session("ADMIN");var ordinary=session("APP")){
            assertThatThrownBy(()->service.preview(ordinary,draft)).hasMessage("adminRole");
            var plan=service.preview(admin,draft);assertThat(repository.writes).isEmpty();
            var consent=new Apply(plan.token(),plan.confirmation(),true);
            assertThatThrownBy(()->service.apply(other,consent)).hasMessage("expired");
            assertThat(service.apply(admin,consent)).containsEntry("status","VERIFIED");assertThat(repository.writes).hasSize(3);
            assertThatThrownBy(()->service.apply(admin,consent)).hasMessage("expired");assertThat(repository.writes).hasSize(3);
        }
    }
    @Test void stalePlanAndUncertainDdlCannotBeReusedOrAutomaticallyRetried(){
        var repository=new Repository();var service=new DdsLogonRoleService(new SessionDataSource(),repository);
        try(var admin=session("ADMIN")){
            var stale=service.preview(admin,draft);repository.state=new State(true,true,true,false,true,true,true,true);
            assertThatThrownBy(()->service.apply(admin,new Apply(stale.token(),stale.confirmation(),true))).hasMessage("stale");assertThat(repository.writes).isEmpty();
            var plan=service.preview(admin,draft);repository.fail=true;var consent=new Apply(plan.token(),plan.confirmation(),true);
            assertThatThrownBy(()->service.apply(admin,consent)).hasMessage("uncertain");
            assertThatThrownBy(()->service.apply(admin,consent)).hasMessage("expired");assertThat(repository.writes).hasSize(1);
        }
    }
}
