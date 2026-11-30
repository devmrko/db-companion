package com.dbcompanion.model;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.List;

/** Read-only OCI catalogue routes. No arbitrary URLs, keys or inference requests. */
public final class OciProfileCatalog {
    private OciProfileCatalog() {}
    public enum Kind { REGIONS, COMPARTMENTS, MODELS, DISCOVERY }
    public record Query(String schema,String credential,String tenancy,String homeRegion,Kind kind,String region,String compartment,String page) {}
    public record Option(String value,String label,String vendor,List<String> regions) {
        public Option(String value,String label,String vendor){this(value,label,vendor,List.of());}
        public Option{regions=List.copyOf(regions);}
    }
    public record Page(List<Option> items,String nextPage) {public Page{items=List.copyOf(items);}}
    private static String encode(String value){return URLEncoder.encode(value,StandardCharsets.UTF_8);}
    public static String region(String value){if(value==null||!value.matches("[a-z]{2}-[a-z]+-[1-9][0-9]?"))throw new IllegalArgumentException("Invalid OCI region");return value;}
    public static String uri(Query q){
        if(q==null||q.kind()==null)throw new IllegalArgumentException("Catalog kind required");
        AiCreation.name(q.schema());AiCreation.name(q.credential());region(q.homeRegion());
        if(q.tenancy()==null||!q.tenancy().matches("ocid1\\.tenancy\\.oc1\\.[A-Za-z0-9.-]{1,240}"))throw new IllegalArgumentException("Tenancy OCID required");
        String base="https://identity."+q.homeRegion()+".oci.oraclecloud.com/20160918/";
        String uri=switch(q.kind()){
            case REGIONS->base+"tenancies/"+encode(q.tenancy())+"/regionSubscriptions";
            case COMPARTMENTS->base+"compartments?compartmentId="+encode(q.tenancy())+"&compartmentIdInSubtree=true&accessLevel=ACCESSIBLE&lifecycleState=ACTIVE&limit=100";
            case MODELS,DISCOVERY->{
                if(q.kind()==Kind.MODELS)region(q.region());
                if(q.compartment()==null||!q.compartment().matches("ocid1\\.(compartment|tenancy)\\.oc1\\.[A-Za-z0-9.-]{1,240}"))throw new IllegalArgumentException("Compartment OCID required");
                yield q.kind()==Kind.DISCOVERY?"https://generativeai."+q.homeRegion()+".oci.oraclecloud.com/20231130/modelDiscovery?compartmentId="+encode(q.compartment())+"&capability=CHAT&servingMode=ON_DEMAND&isDeprecated=false&isOnDemandRetired=false":"https://generativeai."+q.region()+".oci.oraclecloud.com/20231130/models?compartmentId="+encode(q.compartment())+"&capability=CHAT&lifecycleState=ACTIVE&limit=100";
            }
        };
        if(q.page()!=null&&!q.page().isEmpty()){
            if(q.page().length()>4096||q.page().chars().anyMatch(c->c<32||c==127))throw new IllegalArgumentException("Invalid catalogue page");
            uri+=(uri.contains("?")?"&":"?")+"page="+encode(q.page());
        }
        return uri;
    }
}
