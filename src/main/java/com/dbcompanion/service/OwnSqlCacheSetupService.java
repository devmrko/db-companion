package com.dbcompanion.service;

import com.dbcompanion.common.db.*;
import com.dbcompanion.model.AccountSetup;
import com.dbcompanion.model.OwnSqlCacheView;
import com.dbcompanion.model.OwnSqlBindsView;
import com.dbcompanion.repository.OwnSqlCacheSetupRepository;
import java.time.Instant;
import java.util.*;
import java.util.function.Supplier;
import org.springframework.stereotype.Service;

@Service
public class OwnSqlCacheSetupService {
    public record Plan(String token,String name,String confirmation,List<String> statements,boolean existingDirectRawGrant,Instant expires) {
        public Plan { statements=List.copyOf(statements); }
    }
    public record Apply(String token,String confirmation,boolean confirmed,boolean scopeConsent) {}
    private record Pending(Plan plan,OwnSqlCacheSetupRepository.State before) {}
    private final Map<PoolSession,Pending> pending=Collections.synchronizedMap(new WeakHashMap<>());
    private final SessionDataSource source;
    private final OwnSqlCacheSetupRepository repository;
    public OwnSqlCacheSetupService(SessionDataSource source,OwnSqlCacheSetupRepository repository){this.source=source;this.repository=repository;}
    private <T>T admin(PoolSession s,Supplier<T> work){AccountSetupService.admin(s);source.bind(s.pool(),"ADMIN");try{return work.get();}finally{source.clear();}}
    public Plan preview(PoolSession s,String user){synchronized(s){pending.remove(s);return admin(s,()->{
        AccountSetup.validate(new AccountSetup.Input(user,AccountSetup.Preset.LIMITED));var before=repository.inspect(user);
        var sql=new ArrayList<String>();if(!before.exists())sql.add(OwnSqlCacheView.create());if(!before.granted())sql.add(OwnSqlCacheView.grant(user));
        if(!before.binds().exists())sql.add(OwnSqlBindsView.create());if(!before.binds().granted())sql.add(OwnSqlBindsView.grant(user));
        var plan=new Plan(UUID.randomUUID().toString(),user,"OWN SQL CACHE / "+user,sql,before.directRawGrant()||before.binds().directRawGrant(),Instant.now().plusSeconds(300));
        pending.put(s,new Pending(plan,before));return plan;
    });}}
    public Map<String,Object> apply(PoolSession s,Apply value){synchronized(s){
        var held=pending.remove(s);
        return admin(s,()->{
            if(value==null||held==null||!held.plan().token().equals(value.token())||!Instant.now().isBefore(held.plan().expires())||!value.confirmed()||!value.scopeConsent()||!held.plan().confirmation().equals(value.confirmation()))throw new IllegalArgumentException("Expired or unconfirmed scope");
            var plan=held.plan();if(!held.before().equals(repository.inspect(plan.name())))throw new IllegalArgumentException("Setup state changed");
            for(String sql:plan.statements())repository.execute(sql);
            var after=repository.inspect(plan.name());
            if(!after.exists()||!after.valid()||!after.granted()||!OwnSqlCacheView.compatible(after.definition())||after.userId()!=held.before().userId())throw new IllegalStateException("Setup readback differs");
            if(!after.binds().exists()||!after.binds().valid()||!after.binds().granted()||!OwnSqlBindsView.compatible(after.binds().definition()))throw new IllegalStateException("Bind setup readback differs");
            return Map.of("status","CONFIGURED","name",plan.name(),"view",OwnSqlCacheView.QUALIFIED,"bindView",OwnSqlBindsView.QUALIFIED,"existingDirectRawGrant",after.directRawGrant()||after.binds().directRawGrant());
        });
    }}
}
