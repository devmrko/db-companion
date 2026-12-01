package com.dbcompanion.service;

import com.dbcompanion.common.db.*;
import com.dbcompanion.model.DdsLogonRole.*;
import com.dbcompanion.model.DdsLogonRole;
import com.dbcompanion.model.DdsManagement;
import com.dbcompanion.repository.DdsLogonRoleRepository;
import java.time.Instant;
import java.util.*;
import java.util.function.Supplier;
import org.springframework.stereotype.Service;

@Service
public class DdsLogonRoleService {
    private record Pending(Preview preview,Draft draft,State before,Instant expires) {}
    private final Map<PoolSession,Pending> pending=Collections.synchronizedMap(new WeakHashMap<>());
    private final SessionDataSource source;private final DdsLogonRoleRepository repository;
    public DdsLogonRoleService(SessionDataSource source,DdsLogonRoleRepository repository){this.source=source;this.repository=repository;}
    private <T>T admin(PoolSession session,Supplier<T> work){
        DdsManagement.require("ADMIN".equals(session.metadata().info().username())&&"ADMIN".equals(session.metadata().selectedSchema()),"adminRole");
        source.bind(session.pool(),"ADMIN");try{return work.get();}finally{source.clear();}
    }
    public Map<String,Object> state(PoolSession session){synchronized(session){return admin(session,()->Map.of("dataRoles",repository.dataRoles()));}}
    public Preview preview(PoolSession session,Draft draft){synchronized(session){pending.remove(session);return admin(session,()->{
        var before=repository.inspect(draft);var sql=DdsLogonRole.statements(draft,before);
        var plan=new Preview(UUID.randomUUID().toString(),"DDS LOGON / "+draft.databaseRole()+" / "+draft.dataRole(),draft.databaseRole(),draft.dataRole(),sql);
        pending.put(session,new Pending(plan,draft,before,Instant.now().plusSeconds(300)));return plan;
    });}}
    public Map<String,Object> apply(PoolSession session,Apply input){synchronized(session){
        var selected=pending.remove(session);return admin(session,()->{
            DdsManagement.require(input!=null&&input.consent()&&selected!=null&&selected.expires().isAfter(Instant.now())&&selected.preview().token().equals(input.token())&&selected.preview().confirmation().equals(input.confirmation()),"expired");
            DdsManagement.require(selected.before().equals(repository.inspect(selected.draft())),"stale");
            for(String sql:selected.preview().statements())repository.execute(sql);
            DdsLogonRole.verify(repository.inspect(selected.draft()));
            return Map.of("status","VERIFIED","databaseRole",selected.draft().databaseRole(),"dataRole",selected.draft().dataRole());
        });
    }}
}
