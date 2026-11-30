package com.dbcompanion.controller;

import com.dbcompanion.common.db.*;
import com.dbcompanion.model.OciProfileCatalog.*;
import com.dbcompanion.service.OciProfileCatalogService;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/ai-create/oci-catalog")
public class OciProfileCatalogController {
    private final OciProfileCatalogService service;
    public OciProfileCatalogController(OciProfileCatalogService service){this.service=service;}
    @GetMapping("/context") public ResponseEntity<?> context(HttpServletRequest request){
        var http=request.getSession(false);var session=http==null?null:(PoolSession)http.getAttribute(PoolSession.ATTRIBUTE);
        if(session==null)return ResponseEntity.status(401).body(Map.of("error","Login required"));
        try{return ResponseEntity.ok().header("Cache-Control","no-store").body(service.context(session));}
        catch(com.dbcompanion.common.exception.MetadataEditException ex){return ResponseEntity.status(ex.status()).body(Map.of("error",ex.userMessage()));}
    }
    @GetMapping public ResponseEntity<?> list(@RequestParam String schema,@RequestParam String credential,@RequestParam String tenancy,@RequestParam String homeRegion,@RequestParam Kind kind,
            @RequestParam(defaultValue="") String region,@RequestParam(defaultValue="") String compartment,@RequestParam(defaultValue="") String page,HttpServletRequest request){
        var http=request.getSession(false);var session=http==null?null:(PoolSession)http.getAttribute(PoolSession.ATTRIBUTE);
        if(session==null)return ResponseEntity.status(401).body(Map.of("error","Login required"));
        try{return ResponseEntity.ok().header("Cache-Control","no-store").body(service.list(session,new Query(schema,credential,tenancy,homeRegion,kind,region,compartment,page)));}
        catch(com.dbcompanion.common.exception.MetadataEditException ex){return ResponseEntity.status(ex.status()).header("Cache-Control","no-store").body(Map.of("error",ex.userMessage()));}
        catch(RuntimeException ex){int code=OracleErrorDetails.firstCode(ex);return ResponseEntity.status(ex instanceof IllegalArgumentException?400:502).header("Cache-Control","no-store").body(Map.of("error",com.dbcompanion.common.i18n.UiMessages.text("profileCreate.catalogError","OCI catalogue unavailable; check IAM, region and credential. Partial results are not a complete list.")+ (code==0?"":" (ORA-"+code+")"),"oracleCode",code));}
    }
}
