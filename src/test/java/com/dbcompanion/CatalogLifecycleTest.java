package com.dbcompanion;

import com.dbcompanion.common.db.*;
import com.dbcompanion.model.*;
import com.dbcompanion.repository.*;
import com.dbcompanion.service.CatalogLifecycleService;
import com.zaxxer.hikari.HikariDataSource;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import static org.assertj.core.api.Assertions.*;

class CatalogLifecycleTest {
    static final MountedCatalogsRepository.Target API=new MountedCatalogsRepository.Target("CLOUD_SERVICE","DBMS_CATALOG");
    static MountedCatalogs.Detail catalog(String id){return new MountedCatalogs.Detail(new MountedCatalogs.Entry("DEMO_CAT","DBLINK","YES"),List.of(new MountedCatalogs.Field("CATALOG_ID",id)),"USER_MOUNTED_CATALOGS");}
    static class Fixture implements AutoCloseable {
        final SessionDataSource source=new SessionDataSource();
        final PoolSession session=new PoolSession(new HikariDataSource(),"DEMO",()->{});
        MountedCatalogs.Detail current=catalog("one");int writes;boolean fail,verified=true;
        final CatalogLifecycleRepository repository=new CatalogLifecycleRepository(new JdbcTemplate(source),null){
            @Override public MountedCatalogs.Detail read(String name){return current;}
            @Override public MountedCatalogsRepository.Target api(String action){return API;}
            @Override public void change(MountedCatalogsRepository.Target api,String action,String name){writes++;if(fail)throw new IllegalStateException("private endpoint");}
            @Override public boolean verified(String action,String name){return verified;}
        };
        final CatalogLifecycleService service=new CatalogLifecycleService(source,repository);
        Fixture(){session.initialize(new DatabaseSession(new DatabaseInfo("APP","APP","LOW","DB"),List.of("APP","OTHER")));}
        CatalogLifecycleService.Plan preview(){return service.preview(session,new CatalogLifecycleService.Input("DEMO_CAT","UNMOUNT"));}
        CatalogLifecycleService.Apply apply(CatalogLifecycleService.Plan p){return new CatalogLifecycleService.Apply(p.token(),p.confirmation(),true);}
        @Override public void close(){session.close();}
    }
    @Test void boundOperationsOnlyChangeRegistration(){
        assertThat(CatalogLifecycleRepository.sql(API,"UNMOUNT")).contains(".UNMOUNT(catalog_name => ?)").doesNotContain("DROP","DB_LINK");
        assertThat(CatalogLifecycleRepository.sql(API,"ENABLE")).contains("UPDATE_CATALOG_PROPERTY","'IS_ENABLED'","new_value => ?");
        assertThatThrownBy(()->CatalogLifecycleRepository.sql(API,"RAW_SQL")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(()->CatalogLifecycleRepository.method(null)).isInstanceOf(IllegalArgumentException.class);
    }
    @Test void confirmationIsLoginScopedSingleUseAndReadBack(){try(var f=new Fixture();var other=new Fixture()){
        var p=f.preview();assertThat(f.writes).isZero();
        assertThatThrownBy(()->other.service.apply(other.session,f.apply(p))).isInstanceOf(IllegalArgumentException.class);
        assertThat(f.service.apply(f.session,f.apply(p))).containsEntry("status","VERIFIED");
        assertThatThrownBy(()->f.service.apply(f.session,f.apply(p))).isInstanceOf(IllegalArgumentException.class);
        assertThat(f.writes).isEqualTo(1);
    }}
    @Test void changedIdentitySchemaOrMissingConsentCannotExecute(){try(var f=new Fixture()){
        var p=f.preview();f.current=catalog("recreated");
        assertThatThrownBy(()->f.service.apply(f.session,f.apply(p))).isInstanceOf(IllegalArgumentException.class);
        var p2=f.preview();f.session.metadata().selectSchema("OTHER");var apply=f.apply(p2);
        assertThatThrownBy(()->f.service.apply(f.session,apply)).isInstanceOf(IllegalArgumentException.class);
        f.session.metadata().selectSchema("APP");var p3=f.preview();var no=new CatalogLifecycleService.Apply(p3.token(),p3.confirmation(),false);
        assertThatThrownBy(()->f.service.apply(f.session,no)).isInstanceOf(IllegalArgumentException.class);assertThat(f.writes).isZero();
    }}
    @Test void uncertainWriteCannotReplayAndMissingReadbackIsNotSuccess(){try(var f=new Fixture()){
        var p=f.preview();f.fail=true;var apply=f.apply(p);
        assertThatThrownBy(()->f.service.apply(f.session,apply)).hasMessageNotContaining("private endpoint");
        assertThatThrownBy(()->f.service.apply(f.session,apply)).isInstanceOf(IllegalArgumentException.class);assertThat(f.writes).isEqualTo(1);
        f.fail=false;f.verified=false;var p2=f.preview();assertThat(f.service.apply(f.session,f.apply(p2))).containsEntry("status","UNCONFIRMED");
    }}
}
