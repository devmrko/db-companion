package com.dbcompanion;

import com.dbcompanion.common.db.*;
import com.dbcompanion.model.*;
import com.dbcompanion.model.ExternalTableCreation.*;
import com.dbcompanion.repository.ExternalTableCreationRepository;
import com.dbcompanion.service.ExternalTableCreationService;
import com.zaxxer.hikari.HikariDataSource;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import static org.assertj.core.api.Assertions.*;

class ExternalTableCreationTest {
    static Input input(String uri){return new Input("APP","EXT_SHIPMENTS","OCI$RESOURCE_PRINCIPAL",uri,List.of(new Column("ID","NUMBER",0),new Column("ASSIGNED_USER","VARCHAR2",128)),true);}
    static Input input(){return input("https://objectstorage.example.test/n/demo/b/bucket/o/shipments.csv");}
    @Test void structuredColumnsAndUnsignedHttpsUriAreBounded(){
        ExternalTableCreation.validate(input(),"APP");
        assertThat(ExternalTableCreation.host(input())).isEqualTo("objectstorage.example.test");
        assertThat(ExternalTableCreation.columns(input())).isEqualTo("\"ID\" NUMBER, \"ASSIGNED_USER\" VARCHAR2(128 CHAR)");
        for(String uri:List.of("http://example.test/data.csv","https://user:pass@example.test/data.csv","https://example.test/data.csv?token=secret","https://example.test/p/private/n/demo/b/b/o/a.csv","https://127.0.0.1/a.csv","https://example.test/a*.csv","https://example.test/a%2fb.csv","https://example.test/a.csv#secret"))
            assertThatThrownBy(()->ExternalTableCreation.validate(input(uri),"APP")).isInstanceOf(RuntimeException.class);
        assertThatThrownBy(()->ExternalTableCreation.validate(input(),"OTHER")).isInstanceOf(IllegalArgumentException.class);
        for(Column column:List.of(new Column("X;DROP","NUMBER",0),new Column("X","VARCHAR2",4001),new Column("X","RAW_SQL",0)))
            assertThatThrownBy(()->ExternalTableCreation.columns(new Input("APP","EXT","CRED",input().uri(),List.of(column),false))).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(()->ExternalTableCreation.columns(new Input("APP","EXT","CRED",input().uri(),List.of(new Column("X","NUMBER",0),new Column("X","NUMBER",0)),false))).isInstanceOf(IllegalArgumentException.class);
    }
    static class Fixture implements AutoCloseable {
        final SessionDataSource source=new SessionDataSource();
        final PoolSession session=new PoolSession(new HikariDataSource(),"DEMO",()->{});
        ExternalTableCreationRepository.State state=new ExternalTableCreationRepository.State("APP","DB","1","\"SYS\".\"DBMS_CLOUD\"");
        int writes;boolean fail,exists=true;
        final ExternalTableCreationRepository repository=new ExternalTableCreationRepository(new JdbcTemplate(source),null){
            @Override public State check(Input in){return state;}
            @Override public void create(Input in,State before){writes++;if(fail)throw new IllegalStateException("private request");}
            @Override public boolean exists(String name){return exists;}
        };
        final ExternalTableCreationService service=new ExternalTableCreationService(source,repository);
        Fixture(){session.initialize(new DatabaseSession(new DatabaseInfo("APP","APP","LOW","DB"),List.of("APP","OTHER")));}
        ExternalTableCreationService.Apply apply(ExternalTableCreationService.Plan p){return new ExternalTableCreationService.Apply(p.token(),p.confirmation(),true);}
        @Override public void close(){session.close();}
    }
    @Test void creationIsConfirmedReadBackAndNeverReplayed(){try(var f=new Fixture()){
        var p=f.service.preview(f.session,input());assertThat(f.writes).isZero();
        assertThat(p.sql()).contains("CREATE_EXTERNAL_TABLE","ASSIGNED_USER","skipheaders").doesNotContain("DROP ","GRANT ");
        assertThat(f.service.apply(f.session,f.apply(p))).containsEntry("status","CREATED");
        assertThatThrownBy(()->f.service.apply(f.session,f.apply(p))).isInstanceOf(IllegalArgumentException.class);assertThat(f.writes).isEqualTo(1);
    }}
    @Test void recreatedOwnerCrossLoginAndSchemaChangeBlockWrites(){try(var f=new Fixture();var other=new Fixture()){
        var p=f.service.preview(f.session,input());
        assertThatThrownBy(()->other.service.apply(other.session,f.apply(p))).isInstanceOf(IllegalArgumentException.class);
        f.state=new ExternalTableCreationRepository.State("APP","DB","recreated","\"SYS\".\"DBMS_CLOUD\"");
        assertThatThrownBy(()->f.service.apply(f.session,f.apply(p))).isInstanceOf(IllegalArgumentException.class);
        var p2=f.service.preview(f.session,input());f.session.metadata().selectSchema("OTHER");var apply=f.apply(p2);
        assertThatThrownBy(()->f.service.apply(f.session,apply)).isInstanceOf(IllegalArgumentException.class);assertThat(f.writes).isZero();
    }}
    @Test void readbackFailureAndUncertainDdlCannotLookLikeVerifiedSuccess(){try(var f=new Fixture()){
        var p=f.service.preview(f.session,input());f.exists=false;
        assertThat(f.service.apply(f.session,f.apply(p))).containsEntry("status","UNCONFIRMED");
        var p2=f.service.preview(f.session,input());f.fail=true;var apply=f.apply(p2);
        assertThatThrownBy(()->f.service.apply(f.session,apply)).hasMessageNotContaining("private request");
        assertThatThrownBy(()->f.service.apply(f.session,apply)).isInstanceOf(IllegalArgumentException.class);assertThat(f.writes).isEqualTo(2);
    }}
}
