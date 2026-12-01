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
        catch(RuntimeException ex){
            int code=OracleErrorDetails.firstCode(ex);
            boolean interrupted=code==18730;
            int httpStatus=ex instanceof com.dbcompanion.repository.OciProfileCatalogRepository.HttpFailure failure?failure.status():0;
            String requestedRegion=kind==Kind.MODELS?region:homeRegion;
            String safeRegion=requestedRegion!=null&&requestedRegion.matches("[a-z]{2}-[a-z]+-[1-9][0-9]?")?requestedRegion:"INVALID";
            org.slf4j.LoggerFactory.getLogger(OciProfileCatalogController.class).warn("OCI catalogue GET failed: kind={}, region={}, oracleCode={}, httpStatus={}",kind,safeRegion,code,httpStatus);
            String message=interrupted?com.dbcompanion.common.i18n.UiMessages.text("profileCreate.catalogIoError","Database communication was interrupted before the OCI response was received. Check connection/read timeout and retry the catalogue lookup. This error does not establish an IAM failure."):
                com.dbcompanion.common.i18n.UiMessages.text("profileCreate.catalogError","OCI catalogue unavailable; check IAM, region and credential. Partial results are not a complete list.");
            return ResponseEntity.status(ex instanceof IllegalArgumentException?400:502).header("Cache-Control","no-store").body(Map.of("error",message+(code==0?"":" (ORA-"+code+")")+(httpStatus==0?"":" (OCI HTTP "+httpStatus+")"),"oracleCode",code,"ociHttpStatus",httpStatus,"category",interrupted?"DATABASE_IO_INTERRUPTED":httpStatus>0?"OCI_HTTP_ERROR":"CATALOGUE_ERROR"));
        }
    }
}
