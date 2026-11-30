package com.dbcompanion;

import com.dbcompanion.common.db.*;
import com.dbcompanion.model.*;
import com.dbcompanion.model.OciProfileCatalog.*;
import com.dbcompanion.repository.*;
import com.dbcompanion.service.OciProfileCatalogService;
import com.zaxxer.hikari.HikariDataSource;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import static org.assertj.core.api.Assertions.*;

class OciProfileContextTest {
    private PoolSession session(){var s=new PoolSession(new HikariDataSource(),"LOW",()->{});s.initialize(new DatabaseSession(new DatabaseInfo("APP_TEST","APP_TEST","LOW","DB"),List.of("APP_TEST")));return s;}
    @Test void onlySuccessfulPublicLookupContextIsReusedAndItNeverCrossesLoginSessions(){
        var source=new SessionDataSource();var jdbc=new JdbcTemplate(source);
        var repository=new OciProfileCatalogRepository(jdbc,new tools.jackson.databind.json.JsonMapper()){@Override public Page list(Query query){if(query.credential().equals("OTHER_CRED"))throw new IllegalStateException("denied");return new Page(List.of(),"");}};
        var profiles=new ProfileEditRepository(jdbc){@Override public boolean credentialAvailable(String name){return true;}};
        var service=new OciProfileCatalogService(source,repository,profiles);
        var first=new Query("APP_TEST","OCI_CRED","ocid1.tenancy.oc1..demo","us-ashburn-1",Kind.COMPARTMENTS,"","","");
        var failed=new Query("APP_TEST","OTHER_CRED","ocid1.tenancy.oc1..other","us-chicago-1",Kind.COMPARTMENTS,"","","");
        try(var a=session();var b=session()){
            assertThat(service.context(a)).isEmpty();service.list(a,first);
            assertThat(service.context(a)).containsEntry("tenancy",first.tenancy()).containsEntry("homeRegion",first.homeRegion()).containsEntry("credential",first.credential()).hasSize(3);
            assertThat(service.context(b)).isEmpty();assertThatThrownBy(()->service.list(a,failed)).isInstanceOf(IllegalStateException.class);
            assertThat(service.context(a)).containsEntry("credential",first.credential());
            a.metadata().refreshSchemas(List.of("APP_TEST","OTHER_TEST"));
            a.metadata().selectSchema("OTHER_TEST");
            assertThatThrownBy(()->service.context(a)).isInstanceOf(RuntimeException.class);
            a.metadata().selectSchema("APP_TEST");
            assertThat(service.context(a)).containsEntry("tenancy",first.tenancy());
            a.close();
            assertThatThrownBy(()->service.context(a)).isInstanceOf(IllegalStateException.class);
            assertThat(service.context(b)).isEmpty();
        }
    }
}
