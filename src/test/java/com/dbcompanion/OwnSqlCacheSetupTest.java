package com.dbcompanion;

import com.dbcompanion.common.db.*;
import com.dbcompanion.model.*;
import com.dbcompanion.repository.OwnSqlCacheSetupRepository;
import com.dbcompanion.service.OwnSqlCacheSetupService;
import com.zaxxer.hikari.HikariDataSource;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import static org.assertj.core.api.Assertions.*;

class OwnSqlCacheSetupTest {
    PoolSession session(String user){var s=new PoolSession(new HikariDataSource(),"LOW",()->{});s.initialize(new DatabaseSession(new DatabaseInfo(user,user,"LOW","DB"),List.of(user)));return s;}
    static class Repository extends OwnSqlCacheSetupRepository {
        State state=new State("DB",42,false,"",false,false,false);
        List<String> writes=new ArrayList<>();boolean fail;
        Repository(){super(new JdbcTemplate(new SessionDataSource()));}
        @Override public State inspect(String user){return state;}
        @Override public void execute(String sql){
            writes.add(sql);if(fail)throw new IllegalStateException("uncertain");
            if(sql.contains(OwnSqlBindsView.QUALIFIED))state=new State("DB",42,state.exists(),state.definition(),state.valid(),state.granted(),false,new BindState(true,OwnSqlBindsView.select(),true,sql.startsWith("GRANT")||state.binds().granted(),false));
            else state=new State("DB",42,true,OwnSqlCacheView.select(),true,sql.startsWith("GRANT")||state.granted(),false,state.binds());
        }
    }
    OwnSqlCacheSetupService.Apply consent(OwnSqlCacheSetupService.Plan p){return new OwnSqlCacheSetupService.Apply(p.token(),p.confirmation(),true,true);}
    @Test void fixedProjectionFiltersAndGrantNeverDelegateRawSource(){
        assertThat(OwnSqlCacheView.create()).contains("CREATE VIEW \"ADMIN\".\"DBC_OWN_SQL_CACHE\"","PARSING_USER_ID = TO_NUMBER(SYS_CONTEXT('USERENV','SESSION_USERID'))","PARSING_SCHEMA_NAME = SYS_CONTEXT('USERENV','SESSION_USER')").doesNotContain("SELECT *","CURRENT_SCHEMA","CURRENT_USER","OR REPLACE");
        assertThat(OwnSqlCacheView.grant("APP_TEST")).isEqualTo("GRANT SELECT ON \"ADMIN\".\"DBC_OWN_SQL_CACHE\" TO \"APP_TEST\"");
        for(String user:List.of("ADMIN","SYS","X\"; DROP USER Y","PUBLIC"))assertThatThrownBy(()->OwnSqlCacheView.grant(user)).isInstanceOf(RuntimeException.class);
    }
    @Test void compatibilityRejectsWidenedOrShadowedDefinitions(){
        assertThat(OwnSqlCacheView.compatible(OwnSqlCacheView.select())).isTrue();
        for(String sql:List.of(OwnSqlCacheView.select()+" OR 1=1",OwnSqlCacheView.select().replace("SESSION_USER","CURRENT_SCHEMA"),OwnSqlCacheView.select().replace("SYS.V_$SQL","OTHER.V_$SQL"),OwnSqlCacheView.select().replace("SYS.V_$SQL","\"SYS.V_$SQL\""),"SELECT * FROM SYS.V_$SQL"))assertThat(OwnSqlCacheView.compatible(sql)).isFalse();
    }
    @Test void previewIsReadOnlyApplyReadsBackAndTokenCannotReplay(){
        var r=new Repository();var service=new OwnSqlCacheSetupService(new SessionDataSource(),r);
        try(var admin=session("ADMIN")){
            var p=service.preview(admin,"APP_TEST");assertThat(r.writes).isEmpty();assertThat(p.statements()).hasSize(4);
            assertThat(service.apply(admin,consent(p))).containsEntry("status","CONFIGURED");
            assertThat(r.writes).containsExactly(OwnSqlCacheView.create(),OwnSqlCacheView.grant("APP_TEST"),OwnSqlBindsView.create(),OwnSqlBindsView.grant("APP_TEST"));
            assertThatThrownBy(()->service.apply(admin,consent(p))).isInstanceOf(IllegalArgumentException.class);assertThat(r.writes).hasSize(4);
        }
    }
    @Test void accountReplacementOrCrossSessionTokenCannotWrite(){
        var r=new Repository();var service=new OwnSqlCacheSetupService(new SessionDataSource(),r);
        try(var first=session("ADMIN");var other=session("ADMIN")){
            var p=service.preview(first,"APP_TEST");assertThatThrownBy(()->service.apply(other,consent(p))).isInstanceOf(IllegalArgumentException.class);
            r.state=new OwnSqlCacheSetupRepository.State("DB",43,false,"",false,false,false);
            assertThatThrownBy(()->service.apply(first,consent(p))).isInstanceOf(IllegalArgumentException.class);assertThat(r.writes).isEmpty();
        }
    }
    @Test void exactConfirmationAndSeparateScopeConsentAreRequired(){
        var r=new Repository();var service=new OwnSqlCacheSetupService(new SessionDataSource(),r);
        try(var admin=session("ADMIN")){
            var p=service.preview(admin,"APP_TEST");assertThatThrownBy(()->service.apply(admin,new OwnSqlCacheSetupService.Apply(p.token(),p.confirmation(),true,false))).isInstanceOf(IllegalArgumentException.class);
            var next=service.preview(admin,"APP_TEST");var bad=new OwnSqlCacheSetupService.Apply(next.token(),"APP_TEST",true,true);assertThatThrownBy(()->service.apply(admin,bad)).isInstanceOf(IllegalArgumentException.class);assertThat(r.writes).isEmpty();
        }
    }
    @Test void uncertainDdlIsNotRetriedAndOrdinaryUserCannotPrepare(){
        var r=new Repository();var service=new OwnSqlCacheSetupService(new SessionDataSource(),r);
        try(var admin=session("ADMIN");var app=session("APP_TEST")){
            assertThatThrownBy(()->service.preview(app,"APP_TEST")).isInstanceOf(AiAssistant.Failure.class);
            var p=service.preview(admin,"APP_TEST");r.fail=true;assertThatThrownBy(()->service.apply(admin,consent(p))).isInstanceOf(IllegalStateException.class);
            assertThatThrownBy(()->service.apply(admin,consent(p))).isInstanceOf(IllegalArgumentException.class);assertThat(r.writes).hasSize(1);
        }
    }
    @Test void compatibleExistingViewIsNeverReplaced(){
        var r=new Repository();r.state=new OwnSqlCacheSetupRepository.State("DB",42,true,OwnSqlCacheView.select(),true,false,false);var service=new OwnSqlCacheSetupService(new SessionDataSource(),r);
        try(var admin=session("ADMIN")){var p=service.preview(admin,"APP_TEST");assertThat(p.statements()).containsExactly(OwnSqlCacheView.grant("APP_TEST"),OwnSqlBindsView.create(),OwnSqlBindsView.grant("APP_TEST"));}
    }
    @Test void existingGrantedCacheOnlyPlansNewBindViewWithoutReplacingEitherDefinition(){
        var r=new Repository();r.state=new OwnSqlCacheSetupRepository.State("DB",42,true,OwnSqlCacheView.select(),true,true,false);var service=new OwnSqlCacheSetupService(new SessionDataSource(),r);
        try(var admin=session("ADMIN")){var p=service.preview(admin,"APP_TEST");assertThat(p.statements()).containsExactly(OwnSqlBindsView.create(),OwnSqlBindsView.grant("APP_TEST"));assertThat(service.apply(admin,consent(p))).containsEntry("bindView",OwnSqlBindsView.QUALIFIED);}
    }
}
