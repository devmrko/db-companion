package com.dbcompanion;

import com.dbcompanion.common.db.*;
import com.dbcompanion.controller.MetadataHistorySetupController;
import com.dbcompanion.model.*;
import com.dbcompanion.model.MetadataEdit.Target;
import com.dbcompanion.repository.HistoryReadinessRepository.Preparation;
import com.dbcompanion.service.MetadataHistoryService;
import com.zaxxer.hikari.HikariDataSource;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import static org.assertj.core.api.Assertions.*;

class MetadataHistorySetupTest {
    final Target target=new Target("APP","T",null);
    Preparation preparation(Set<String> session,Set<String> direct,String error){var access=new HistoryPermissions.Access("APP",session,direct,Set.of(),true,error);var missing=HistorySql.assets(target,"APP");return new Preparation(new MetadataHistory.Configuration(false,false,false,null),"APP",missing,access,HistoryPermissions.evaluate(target,"APP",access,missing,false,true),false,List.of(),false);}
    @Test void commonFullPrivilegesAreNotConfusedWithDatabaseAuditInstallation(){
        var info=MetadataHistoryService.diagnostics(preparation(Set.of("CREATE TABLE","CREATE PROCEDURE","CREATE TRIGGER","CREATE SEQUENCE"),Set.of("CREATE TABLE","CREATE PROCEDURE","CREATE TRIGGER","CREATE SEQUENCE"),null));
        assertThat(info.reason()).isEqualTo("INSTALLATION_PRIVILEGES_MISSING");assertThat(info.requiredAction()).isEqualTo("ADMIN_INSTALL_AND_DELEGATE");assertThat(info.missingSessionPrivileges()).containsExactly("ADMINISTER DATABASE TRIGGER");assertThat(info.missingOwnerDirectPrivileges()).containsExactly("ADMINISTER DATABASE TRIGGER");assertThat(info.missingAssets()).anyMatch(s->s.contains("DBC_METADATA_AUDIT"));assertThat(info.fullSetIncludesInstallation()).isFalse();
    }
    @Test void roleGrantedSessionPrivilegeDoesNotPretendTheOwnerHasADirectGrant(){
        var info=MetadataHistoryService.diagnostics(preparation(Set.of("CREATE TABLE","CREATE PROCEDURE","CREATE TRIGGER","ADMINISTER DATABASE TRIGGER"),Set.of("CREATE TRIGGER"),null));
        assertThat(info.missingSessionPrivileges()).isEmpty();assertThat(info.missingOwnerDirectPrivileges()).containsExactly("ADMINISTER DATABASE TRIGGER");
        var unknown=MetadataHistoryService.diagnostics(preparation(Set.of(),null,"ORA-00942"));assertThat(unknown.reason()).isEqualTo("INSPECTION_UNCONFIRMED");assertThat(unknown.requiredAction()).isEqualTo("REFRESH_INSPECTION");assertThat(unknown.missingOwnerDirectPrivileges()).isEmpty();
    }
    @Test void targetContextAndReturnAreLocalEncodedAndCrossDatabaseStatusDoesNotCallServices(){
        var url=MetadataHistorySetupController.setupUrl("APP","T WITH SPACE","DB","USER_1");assertThat(url).startsWith("/tables/history/setup?").contains("schema=APP","table=T%20WITH%20SPACE","database=DB","delegate=USER_1");assertThat(MetadataHistorySetupController.returnUrl("APP","T")).isEqualTo("/tables/detail?schema=APP&table=T");
        var controller=new MetadataHistorySetupController(null,null,null);var request=new MockHttpServletRequest();
        try(var session=new PoolSession(new HikariDataSource(),"LOW",()->{})){session.initialize(new DatabaseSession(new DatabaseInfo("APP","APP","LOW","DB"),List.of("APP")));request.getSession().setAttribute(PoolSession.ATTRIBUTE,session);assertThat(controller.status("APP","T","OTHER_DB","APP",request).getStatusCode().value()).isEqualTo(409);assertThat(MetadataHistorySetupController.sameDatabase("",session)).isFalse();request.setParameter("database","OTHER_DB");assertThat(new com.dbcompanion.controller.HistoryAccessController(null).preview("APP",null,"T",request).getStatusCode().value()).isEqualTo(409);}
    }
}
