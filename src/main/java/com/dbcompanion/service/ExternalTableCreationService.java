package com.dbcompanion.service;

import com.dbcompanion.common.db.*;
import com.dbcompanion.model.ExternalTableCreation;
import com.dbcompanion.model.ExternalTableCreation.Input;
import com.dbcompanion.model.ExternalSources.Failure;
import com.dbcompanion.repository.ExternalTableCreationRepository;
import java.time.Instant;
import java.util.*;
import java.util.function.Supplier;
import org.springframework.stereotype.Service;

@Service
public class ExternalTableCreationService {
    public record Plan(String token,Input input,String host,String confirmation,String sql,Instant expires) {}
    public record Apply(String token,String confirmation,boolean consent) {}
    private record Pending(Plan plan,ExternalTableCreationRepository.State before) {}
    private final Map<PoolSession,Pending> pending=Collections.synchronizedMap(new WeakHashMap<>());
    private final SessionDataSource source;
    private final ExternalTableCreationRepository repository;
    public ExternalTableCreationService(SessionDataSource source,ExternalTableCreationRepository repository){this.source=source;this.repository=repository;}
    private <T>T run(PoolSession s,Supplier<T> work){String owner=s.metadata().info().username();
        if(!owner.equals(s.metadata().selectedSchema()))throw new IllegalArgumentException("Select the login schema");
        source.bind(s.pool(),owner);try{return work.get();}finally{source.clear();}
    }
    public Map<String,Object> options(PoolSession s){synchronized(s){return run(s,()->Map.of("schema",s.metadata().info().username(),"credentials",repository.credentials()));}}
    public Plan preview(PoolSession s,Input input){synchronized(s){pending.remove(s);return run(s,()->{
        ExternalTableCreation.validate(input,s.metadata().info().username());var before=repository.check(input);
        String sql=ExternalTableCreationRepository.sql(before.api());
        for(String value:List.of(input.name(),input.credential(),input.uri(),ExternalTableCreation.format(input),ExternalTableCreation.columns(input)))
            sql=sql.replaceFirst("\\?",java.util.regex.Matcher.quoteReplacement("'"+value.replace("'","''")+"'"));
        var plan=new Plan(UUID.randomUUID().toString(),input,ExternalTableCreation.host(input),"CREATE "+input.schema()+"."+input.name(),sql,Instant.now().plusSeconds(300));
        pending.put(s,new Pending(plan,before));return plan;
    });}}
    public Map<String,String> apply(PoolSession s,Apply request){synchronized(s){
        var held=pending.remove(s);
        if(request==null||held==null||!request.consent()||!held.plan().token().equals(request.token())||!held.plan().confirmation().equals(request.confirmation())||!Instant.now().isBefore(held.plan().expires()))throw new IllegalArgumentException("Preview expired or unconfirmed");
        return run(s,()->{
            var input=held.plan().input();ExternalTableCreation.validate(input,s.metadata().info().username());
            if(!held.before().equals(repository.check(input)))throw new IllegalArgumentException("Target or credential changed");
            try{repository.create(input,held.before());}
            catch(RuntimeException ex){throw new Failure(409,"External table registration outcome is unconfirmed. Refresh external tables before retrying. · "+com.dbcompanion.repository.ExternalSourcesRepository.error(ex));}
            finally{s.metadata().externalSources().list(input.schema(),com.dbcompanion.model.ExternalSources.Kind.tables,true,()->new com.dbcompanion.model.ExternalSources.Catalog(List.of(),"","ERROR",""));}
            boolean exists;try{exists=repository.exists(input.name());}catch(RuntimeException ex){exists=false;}
            return Map.of("status",exists?"CREATED":"UNCONFIRMED","table",input.name(),"host",held.plan().host());
        });
    }}
}
