package com.dbcompanion;

import com.dbcompanion.common.db.*;
import com.dbcompanion.model.*;
import com.dbcompanion.repository.DdsManagementRepository;
import com.dbcompanion.service.DdsManagementService;
import com.zaxxer.hikari.HikariDataSource;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import static org.assertj.core.api.Assertions.*;

class DdsProbeTargetsTest {
    PoolSession session(String user){var s=new PoolSession(new HikariDataSource(),"TEST",()->{});s.initialize(new DatabaseSession(new DatabaseInfo(user,user,"TEST","TEST"),List.of(user)));return s;}
    @Test void ordinaryOwnerAndExactTableAreSelectedWithoutChangingAdminSchema(){
        var repository=new DdsManagementRepository(new JdbcTemplate(new SessionDataSource())){
            @Override public List<String> probeOwners(){return List.of("APP","OTHER");}
            @Override public List<String> probeTables(String owner){return owner.equals("APP")?List.of("SHIPMENT"):List.of("OTHER_TABLE");}
        };
        var service=new DdsManagementService(new SessionDataSource(),repository);
        try(var admin=session("ADMIN");var ordinary=session("APP")){
            assertThat(service.identityProbeTargets(admin,null)).containsEntry("owner","").containsEntry("tables",List.of());
            assertThat(service.identityProbeTargets(admin,"APP")).containsEntry("tables",List.of("SHIPMENT"));
            assertThat(service.identityProbeTarget(admin,"APP","SHIPMENT")).isEqualTo("\"APP\".\"SHIPMENT\"");
            assertThat(admin.metadata().selectedSchema()).isEqualTo("ADMIN");
            assertThatThrownBy(()->service.identityProbeTarget(admin,"APP","OTHER_TABLE")).hasMessage("columnType");
            for(String owner:List.of("SYS","ADMIN","APP\";DROP"))assertThatThrownBy(()->service.identityProbeTargets(admin,owner)).isInstanceOf(DdsManagement.Failure.class);
            assertThatThrownBy(()->service.identityProbeTargets(ordinary,"APP")).hasMessage("adminRole");
        }
    }
}
