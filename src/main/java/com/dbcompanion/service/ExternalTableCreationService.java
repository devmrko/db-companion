package com.dbcompanion.service;

import com.dbcompanion.common.db.*;
import com.dbcompanion.common.i18n.UiMessages;
import com.dbcompanion.model.ExternalSources.Failure;
import com.dbcompanion.model.ExternalSources.Kind;
import com.dbcompanion.model.ExternalTableCreation;
import com.dbcompanion.model.ExternalTableCreation.*;
import com.dbcompanion.repository.ExternalSourcesRepository;
import com.dbcompanion.repository.ExternalTableCreationRepository;
import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Supplier;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/** Creates one external table in the signed-in schema after a server-side preview and typed confirmation. */
@Service
public class ExternalTableCreationService {
    private final SessionDataSource source;
    private final ExternalTableCreationRepository repository;
    private final ExternalSourcesService sources;
    private final TransactionTemplate read,write;
    public ExternalTableCreationService(SessionDataSource source,ExternalTableCreationRepository repository,ExternalSourcesService sources){
        this.source=source;this.repository=repository;this.sources=sources;
        var manager=new DataSourceTransactionManager(source);
        read=new TransactionTemplate(manager);read.setReadOnly(true);read.setTimeout(30);
        write=new TransactionTemplate(manager);write.setTimeout(120);
    }
    private <T>T transaction(PoolSession session,boolean writing,Supplier<T> work){
        source.bind(session.pool(),session.metadata().info().username());
        try{return (writing?write:read).execute(status->work.get());}finally{source.clear();}
    }
    private static Failure failure(String key,String fallback){return new Failure(409,UiMessages.text(key,fallback));}
    private void ownSchema(PoolSession session,String schema){
        String user=session.metadata().info().username();
        if(!user.equals(schema)||!session.metadata().selectedSchema().equals(schema))throw failure("externalCreate.ownSchema","로그인 계정 자신의 스키마를 선택해야 생성할 수 있습니다.");
    }
    private void check(String table,String credential){
        if(!repository.apiVisible())throw failure("externalCreate.api","DBMS_CLOUD.CREATE_EXTERNAL_TABLE 실행 권한·지원을 확인해 주세요.");
        if(repository.objectExists(table))throw failure("externalCreate.exists","같은 이름의 객체가 이미 있습니다. 다른 이름을 입력하세요.");
        if(credential!=null&&!repository.credentialExists(credential))throw failure("externalCreate.credentialMissing","로그인 계정 소유 Credential을 찾지 못했습니다. 공개·PAR URI는 Credential 없이 사용하세요.");
    }
    public Preview preview(PoolSession session,Draft draft){
        if(draft==null)throw new IllegalArgumentException("Missing draft");
        String table=ExternalTableCreation.name(draft.table()),credential=ExternalTableCreation.credential(draft.credential());
        var uris=ExternalTableCreation.uris(draft.uris());String columns=ExternalTableCreation.columns(draft.columns());
        String format=ExternalTableCreation.format(draft.format(),draft.delimiter(),draft.skipHeader());
        synchronized(session){
            ownSchema(session,draft.schema());
            transaction(session,false,()->{check(table,credential);return null;});
            var view=new Preview(UUID.randomUUID().toString(),table,table,ExternalTableCreation.previewSql(table,credential,uris,columns,format));
            session.metadata().externalSources().creation().prepare(new Prepared(view,table,credential,String.join(",",uris),columns,format,Instant.now().plusSeconds(300)));
            return view;
        }
    }
    public Receipt create(PoolSession session,String token,String confirmation){
        synchronized(session){
            var plan=session.metadata().externalSources().creation().consume(token,confirmation,Instant.now());
            String schema=session.metadata().info().username();ownSchema(session,schema);var attempted=new AtomicBoolean();
            try{
                transaction(session,true,()->{check(plan.table(),plan.credential());attempted.set(true);repository.create(plan);return null;});
            }catch(RuntimeException ex){
                if(!attempted.get())throw ex;
                throw new Failure(409,UiMessages.text("externalCreate.failed","생성 호출이 실패했거나 결과를 확정하지 못했습니다. 자동 재시도하지 않습니다. 목록을 새로고침해 확인해 주세요.")+" · CREATE_EXTERNAL_TABLE · "+ExternalSourcesRepository.error(ex));
            }
            try{
                boolean exists=transaction(session,false,()->repository.externalTableExists(plan.table()));
                sources.list(session,schema,Kind.tables,true);
                return new Receipt(plan.table(),exists?"VERIFIED":"UNCONFIRMED","");
            }catch(RuntimeException ex){return new Receipt(plan.table(),"UNCONFIRMED",ExternalSourcesRepository.error(ex));}
        }
    }
}
