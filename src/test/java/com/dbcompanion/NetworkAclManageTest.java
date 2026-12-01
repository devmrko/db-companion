package com.dbcompanion;

import com.dbcompanion.model.AiAssistant;
import com.dbcompanion.service.NetworkAclManageService;
import com.dbcompanion.service.NetworkAclManageService.*;
import java.nio.file.*;
import java.util.List;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.*;

class NetworkAclManageTest {
    static Draft add(String host,Integer lo,Integer hi,String user,String... privileges){return new Draft(Action.ADD,host,lo,hi,user,List.of(privileges));}
    static Ace ace(String privilege,String grant,String inverted,String start){return new Ace("h.example.com",null,null,"APP","DATABASE",privilege,grant,inverted,start,null);}
    @Test void draftsAreNormalizedAndBounded(){
        var d=NetworkAclManageService.normalize(add(" H.Example.COM ",443,443,"app","http","connect","http"));
        assertThat(d.host()).isEqualTo("h.example.com");assertThat(d.principal()).isEqualTo("APP");assertThat(d.privileges()).containsExactly("connect","http");
        for(var bad:List.of(add("10.0.0.1",null,null,"APP","http"),add("*.example.com",null,null,"APP","http"),add("h.example.com",null,null,"SYS","http"),add("h.example.com",null,null,"PUBLIC","http"),
                add("h.example.com",443,null,"APP","http"),add("h.example.com",500,400,"APP","http"),add("h.example.com",0,10,"APP","http"),add("h.example.com",80,80,"APP","resolve"),
                add("h.example.com",null,null,"APP","smtp"),add("h.example.com",null,null,"APP"),new Draft(Action.REMOVE,"h.example.com",null,null,"APP",List.of("http","connect"))))
            assertThatThrownBy(()->NetworkAclManageService.normalize(bad)).isInstanceOf(AiAssistant.Failure.class);
    }
    @Test void sqlPreviewMatchesDocumentedSignaturesAndRemoveKeepsEmptyAcl(){
        var d=NetworkAclManageService.normalize(add("h.example.com",443,443,"APP","http"));
        assertThat(NetworkAclManageService.sql(d)).contains("DBMS_NETWORK_ACL_ADMIN.APPEND_HOST_ACE(","host => 'h.example.com'","lower_port => 443","upper_port => 443","XS$NAME_LIST('http')","principal_name => 'APP'","XS_ACL.PTYPE_DB").doesNotContain("remove_empty_acl");
        var r=NetworkAclManageService.normalize(new Draft(Action.REMOVE,"h.example.com",null,null,"APP",List.of("connect")));
        assertThat(NetworkAclManageService.sql(r)).contains("REMOVE_HOST_ACE(","lower_port => NULL","remove_empty_acl => FALSE");
        assertThat(NetworkAclManageService.confirmation(d)).isEqualTo("h.example.com");
        assertThat(NetworkAclManageService.confirmation(r)).isEqualTo("APP connect h.example.com");
    }
    @Test void onlyPlainDirectUserGrantsAreRemovable(){
        assertThat(NetworkAclManageService.removable(ace("HTTP","GRANT","NO",null))).isTrue();
        assertThat(NetworkAclManageService.removable(ace("HTTP","DENY","NO",null))).isFalse();
        assertThat(NetworkAclManageService.removable(ace("HTTP","GRANT","YES",null))).isFalse();
        assertThat(NetworkAclManageService.removable(ace("HTTP","GRANT","NO","2026-01-01"))).isFalse();
        assertThat(NetworkAclManageService.removable(ace("SMTP","GRANT","NO",null))).isFalse();
        assertThat(NetworkAclManageService.removable(new Ace("h",null,null,"R","XS","HTTP","GRANT","NO",null,null))).isFalse();
        var d=NetworkAclManageService.normalize(add("h.example.com",null,null,"APP","http"));
        assertThat(NetworkAclManageService.granted(List.of(ace("HTTP","GRANT","NO",null)),d,"http")).isTrue();
        assertThat(NetworkAclManageService.granted(List.of(new Ace("h.example.com",80,80,"APP","DATABASE","HTTP","GRANT","NO",null,null)),d,"http")).isFalse();
    }
    @Test void executionBindsValuesAndControllerRequiresAdminAndExactConfirmation() throws Exception {
        String service=Files.readString(Path.of("src/main/java/com/dbcompanion/service/NetworkAclManageService.java"));
        assertThat(service).contains("prepareCall(call)","AccountSetupService.admin(s)","plan.before().equals(read(c,d))","c.commit()");
        String controller=Files.readString(Path.of("src/main/java/com/dbcompanion/controller/NetworkAclManageController.java"));
        assertThat(controller).contains("p.plan().confirmation().equals(input.confirmation())","AccountSetupService.admin(s)","invalidateAcl()");
    }
    @Test void aclChangesDoNotCommitExplicitlyOnAutoCommitPoolConnections() throws Exception {
        for(String name:List.of("NetworkAclManageService","AiNetworkSetupService")){
            String source=Files.readString(Path.of("src/main/java/com/dbcompanion/service/"+name+".java"));
            assertThat(source).contains("if(!c.getAutoCommit())c.commit();").doesNotContain("        c.commit();");
        }
    }
}
