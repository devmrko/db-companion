package com.dbcompanion;

import com.dbcompanion.repository.DdsManagementRepository;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.assertThat;

class DdsMappingContextTest {
    @Test void exposesOnlyTheConfiguredDomainWithoutOtherOAuthFields(){
        var context=DdsManagementRepository.domainContext("{\"domain_url\":\"https://idcs-example.identity.oraclecloud.com:443\",\"app_id\":\"private-app\",\"secret\":\"private-secret\"}");
        assertThat(context).containsEntry("domainStatus","CONFIGURED")
                .containsEntry("configuredDomainUrl","https://idcs-example.identity.oraclecloud.com:443")
                .hasSize(2);
        assertThat(context.toString()).doesNotContain("private-app","private-secret");
    }
    @Test void absentDomainIsDifferentFromAnUnverifiedConfiguration(){
        for(String config:new String[]{null,"","{}","{\"domain_url\":null}","{\"domain_url\":\"\"}"})
            assertThat(DdsManagementRepository.domainContext(config)).containsEntry("domainStatus","MISSING").containsEntry("configuredDomainUrl","");
        for(String config:new String[]{"not-json","[]","{\"domain_url\":12}","{\"domain_url\":\"https://user:secret@example.com\"}","{\"domain_url\":\"http://example.com\"}","{\"domain_url\":\"https://example.com/?secret=x\"}"})
            assertThat(DdsManagementRepository.domainContext(config)).containsEntry("domainStatus","UNVERIFIED").containsEntry("configuredDomainUrl","");
    }
}
