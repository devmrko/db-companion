package com.dbcompanion.service;

import com.dbcompanion.common.db.*;
import com.dbcompanion.model.CatalogOperations;
import com.dbcompanion.model.MountedCatalogs;
import com.dbcompanion.model.ExternalSources.Failure;
import com.dbcompanion.repository.CatalogLifecycleRepository;
import java.time.Instant;
import java.util.*;
import java.util.function.Supplier;
import org.springframework.stereotype.Service;

@Service
public class CatalogLifecycleService {
    public record Input(String name,String action) {}
    public record Plan(String token,Input input,String confirmation,String sql,Instant expires) {}
    public record Apply(String token,String confirmation,boolean consent) {}
    private record Pending(Plan plan,MountedCatalogs.Detail before,String api) {}
    private final Map<PoolSession,Pending> pending=Collections.synchronizedMap(new WeakHashMap<>());
    private final SessionDataSource source;
    private final CatalogLifecycleRepository repository;
    public CatalogLifecycleService(SessionDataSource source,CatalogLifecycleRepository repository){this.source=source;this.repository=repository;}
    private <T>T run(PoolSession s,Supplier<T> work){
        String user=s.metadata().info().username();
        if(!user.equals(s.metadata().selectedSchema()))throw new IllegalArgumentException("Select the login schema");
        source.bind(s.pool(),user);try{return work.get();}finally{source.clear();}
    }
    public Plan preview(PoolSession s,Input input){synchronized(s){pending.remove(s);return run(s,()->{
        if(input==null)throw new IllegalArgumentException("Missing catalog");
        String name=CatalogOperations.catalogName(input.name());CatalogLifecycleRepository.method(input.action());
        var before=repository.read(name);var api=repository.api(input.action());
        String executable=CatalogLifecycleRepository.sql(api,input.action());
        String sql=executable.replaceFirst("\\?","'"+name+"'");
        if(!input.action().equals("UNMOUNT"))sql=sql.replaceFirst("\\?",input.action().equals("ENABLE")?"'YES'":"'NO'");
        var plan=new Plan(UUID.randomUUID().toString(),new Input(name,input.action()),input.action()+" "+name,sql,Instant.now().plusSeconds(300));
        pending.put(s,new Pending(plan,before,api.sql()));return plan;
    });}}
    public Map<String,String> apply(PoolSession s,Apply value){synchronized(s){
        var held=pending.remove(s);
        if(value==null||held==null||!held.plan().token().equals(value.token())||!Instant.now().isBefore(held.plan().expires())||!value.consent()||!held.plan().confirmation().equals(value.confirmation()))
            throw new IllegalArgumentException("Expired or unconfirmed catalog change");
        return run(s,()->{
            var in=held.plan().input();var before=repository.read(in.name());var api=repository.api(in.action());
            if(!held.before().equals(before)||!held.api().equals(api.sql()))throw new IllegalArgumentException("Catalog changed; preview again");
            try{repository.change(api,in.action(),in.name());}
            catch(RuntimeException ex){throw new Failure(409,"Catalog change outcome is unconfirmed. Refresh registrations before retrying. · "+com.dbcompanion.repository.ExternalSourcesRepository.error(ex));}
            finally{s.metadata().externalSources().mounted().clear();}
            boolean verified;
            try{verified=repository.verified(in.action(),in.name());}catch(RuntimeException ex){verified=false;}
            return Map.of("status",verified?"VERIFIED":"UNCONFIRMED","catalog",in.name(),"action",in.action());
        });
    }}
}
