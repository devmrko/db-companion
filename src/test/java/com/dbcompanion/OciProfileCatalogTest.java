package com.dbcompanion;

import com.dbcompanion.model.OciProfileCatalog;
import com.dbcompanion.model.OciProfileCatalog.*;
import com.dbcompanion.repository.OciProfileCatalogRepository;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;
import static org.assertj.core.api.Assertions.*;

class OciProfileCatalogTest {
    Query q(Kind kind,String region,String page){return new Query("APP","OCI$RESOURCE_PRINCIPAL","ocid1.tenancy.oc1..demo","us-ashburn-1",kind,region,"ocid1.compartment.oc1..demo",page);}
    @Test void onlyFixedReadOnlyOciRoutesCanBeBuilt(){
        assertThat(OciProfileCatalog.uri(q(Kind.MODELS,"us-ashburn-1","x&redirect=https://bad.invalid"))).startsWith("https://generativeai.us-ashburn-1.oci.oraclecloud.com/20231130/models?").contains("capability=CHAT","page=x%26redirect%3Dhttps%3A%2F%2Fbad.invalid");
        // OCI Identity ListRegionSubscriptions uses tenancy as a path segment, not a query parameter.
        assertThat(OciProfileCatalog.uri(q(Kind.REGIONS,"",""))).isEqualTo("https://identity.us-ashburn-1.oci.oraclecloud.com/20160918/tenancies/ocid1.tenancy.oc1..demo/regionSubscriptions");
        for(String region:java.util.List.of("localhost","us-ashburn-1.evil.invalid","https://localhost","us-ashburn-1/../../x"))assertThatThrownBy(()->OciProfileCatalog.uri(q(Kind.MODELS,region,""))).isInstanceOf(IllegalArgumentException.class);
        assertThat(OciProfileCatalogRepository.sql("\"SYS\".\"DBMS_CLOUD\"","\"SYS\".\"DBMS_CLOUD_TYPES\"")).contains("method=>'GET'","credential_name=>?","uri=>?").doesNotContain("CREATE","GRANT","POST");
    }
    @Test void subscriptionsMustBeReadyAndModelIdentifiersComeFromOciRatherThanLabels(){
        var mapper=new JsonMapper();
        var regions=OciProfileCatalogRepository.parse(Kind.REGIONS,"[{\"regionName\":\"us-ashburn-1\",\"status\":\"READY\"},{\"regionName\":\"us-chicago-1\",\"status\":\"IN_PROGRESS\"}]","",mapper);
        assertThat(regions.items()).extracting(Option::value).containsExactly("us-ashburn-1");
        var models=OciProfileCatalogRepository.parse(Kind.MODELS,"{\"items\":[{\"id\":\"ocid1.generativeaimodel.oc1.iad.demo\",\"displayName\":\"Friendly model label\",\"vendor\":\"Example\",\"lifecycleState\":\"ACTIVE\",\"type\":\"BASE\",\"capabilities\":[\"CHAT\"]},{\"id\":\"ocid1.generativeaimodel.oc1.iad.other\",\"lifecycleState\":\"ACTIVE\",\"type\":\"BASE\",\"capabilities\":[\"TEXT_EMBEDDINGS\"]}]}","next",mapper);
        assertThat(models.items()).containsExactly(new Option("ocid1.generativeaimodel.oc1.iad.demo","Friendly model label","Example"));assertThat(models.nextPage()).isEqualTo("next");
        assertThatThrownBy(()->OciProfileCatalogRepository.parse(Kind.REGIONS,"{}","",mapper)).isInstanceOf(IllegalArgumentException.class);
    }
    @Test void discoverySuppliesCanonicalModelNamesAndOnDemandRegionalAvailability(){
        var result=OciProfileCatalogRepository.parse(Kind.DISCOVERY,"""
                {"items":[{"modelId":"google.example-model","vendor":"google","capabilities":["CHAT"],"availability":[
                  {"realm":"oc1","region":"us-ashburn-1","servingModes":["ON_DEMAND"],"timeOnDemandRetired":null},
                  {"realm":"oc1","region":"us-chicago-1","servingModes":["DEDICATED"]},
                  {"realm":"oc1","region":"ap-osaka-1","servingModes":["ON_DEMAND"],"timeOnDemandRetired":"2020-01-01T00:00:00Z"}]}]}
                ""","",new JsonMapper());
        assertThat(result.items()).containsExactly(new Option("google.example-model","google.example-model","google",java.util.List.of("us-ashburn-1")));
        assertThat(OciProfileCatalog.uri(q(Kind.DISCOVERY,"",""))).contains("/modelDiscovery?","isOnDemandRetired=false");
    }
}
