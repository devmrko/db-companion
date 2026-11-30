package com.dbcompanion.service;

import com.dbcompanion.common.db.*;
import com.dbcompanion.model.AiCreation;
import com.dbcompanion.model.OciProfileCatalog;
import com.dbcompanion.model.OciProfileCatalog.*;
import com.dbcompanion.repository.*;
import org.springframework.stereotype.Service;

@Service
public class OciProfileCatalogService {
    private final SessionDataSource source;private final OciProfileCatalogRepository repository;private final ProfileEditRepository profiles;
    private final java.util.Map<PoolSession,java.util.Map<String,String>> contexts=java.util.Collections.synchronizedMap(new java.util.WeakHashMap<>());
    public OciProfileCatalogService(SessionDataSource source,OciProfileCatalogRepository repository,ProfileEditRepository profiles){this.source=source;this.repository=repository;this.profiles=profiles;}
    public Page list(PoolSession session,Query query){
        OciProfileCatalog.uri(query);
        synchronized(session){AiCreation.scope(session.metadata().info().username(),session.metadata().selectedSchema(),query.schema());source.bind(session.pool(),query.schema());
            try{if(!profiles.credentialAvailable(query.credential()))throw AiCreation.error(409,"credentialUnavailable");var result=repository.list(query);contexts.put(session,java.util.Map.of("credential",query.credential(),"tenancy",query.tenancy(),"homeRegion",query.homeRegion()));return result;}finally{source.clear();}
        }
    }
    public java.util.Map<String,String> context(PoolSession session){synchronized(session){var state=session.metadata();AiCreation.scope(state.info().username(),state.selectedSchema(),state.info().username());return contexts.getOrDefault(session,java.util.Map.of());}}
}
