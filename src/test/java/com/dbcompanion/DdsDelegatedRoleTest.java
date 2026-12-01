package com.dbcompanion;

import com.dbcompanion.model.DdsManagement;
import com.dbcompanion.model.DdsManagement.*;
import com.dbcompanion.model.OrdsManagement;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.*;

class DdsDelegatedRoleTest {
    @Test void delegatedOwnSchemaAccountCanPreviewIamRoleWithoutAdminName(){
        try(var fixture=new DdsManagementTest.Fixture()){
            fixture.current=new State(List.of(),List.of(),List.of(),Set.of("CREATE DATA ROLE"));
            assertThat(fixture.service.capabilities(fixture.session)).containsEntry("canCreateRole",true)
                    .containsEntry("canCreateGrant",false).containsEntry("canAdministerGrant",false);
            for(String mapping:List.of("IAM_OAUTH_GROUP=Warehouse","IAM_GROUP_NAME=Business/Warehouse")){
                var draft=new Draft("APP","ROLE","CREATE","BUSINESS_ROLE","","","","","",false,mapping);
                var plan=fixture.service.preview(fixture.session,new PreviewRequest(draft,OrdsManagement.digest(fixture.current)));
                assertThat(plan.sql()).contains("CREATE DATA ROLE \"BUSINESS_ROLE\" MAPPED TO '"+mapping+"'");
                assertThat(fixture.writes).isZero();
            }
            fixture.session.metadata().selectSchema("OTHER");
            assertThatThrownBy(()->fixture.service.preview(fixture.session,new PreviewRequest(new Draft("OTHER","ROLE","CREATE","R","","","","","",false),"stale"))).hasMessage("ownSchema");
        }
    }
    @Test void missingPrivilegeAndOtherAdminOperationsRemainBlocked(){
        var state=new State(List.of(),List.of(),List.of(),Set.of("CREATE DATA ROLE","CREATE APPLICATION IDENTITY"));
        var role=new Draft("APP","ROLE","CREATE","R","","","","","",false,"IAM_OAUTH_GROUP=Warehouse");
        assertThatThrownBy(()->DdsManagement.sql(role,new State(List.of(),List.of(),List.of(),Set.of()),"APP")).hasMessage("rolePrivilege");
        var app=new Draft("APP","APPLICATION","CREATE","A","","","","","",false,"IAM_OAUTH_CLIENT_ID=client");
        assertThatThrownBy(()->DdsManagement.sql(app,state,"APP")).hasMessage("adminRole");
        try(var fixture=new DdsManagementTest.Fixture()){
            assertThatThrownBy(()->fixture.service.runtimeReadiness(fixture.session)).hasMessage("adminRole");
            assertThatThrownBy(()->fixture.service.identities(fixture.session)).hasMessage("adminRole");
        }
    }
}
