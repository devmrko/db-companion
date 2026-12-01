package com.dbcompanion.controller;

import com.dbcompanion.common.db.PoolSession;
import com.dbcompanion.model.ExternalSources.Failure;
import com.dbcompanion.service.CatalogLifecycleService;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import java.util.function.Supplier;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/db/external-sources/catalogs")
public class CatalogLifecycleController {
    private final CatalogLifecycleService service;
    public CatalogLifecycleController(CatalogLifecycleService service){this.service=service;}
    private PoolSession session(HttpServletRequest r){var h=r.getSession(false);return h==null?null:(PoolSession)h.getAttribute(PoolSession.ATTRIBUTE);}
    @PostMapping("/change-preview") public ResponseEntity<?> preview(@RequestBody CatalogLifecycleService.Input input,HttpServletRequest r){return run(r,()->service.preview(session(r),input));}
    @PostMapping("/change") public ResponseEntity<?> apply(@RequestBody CatalogLifecycleService.Apply input,HttpServletRequest r){return run(r,()->service.apply(session(r),input));}
    private ResponseEntity<?> run(HttpServletRequest r,Supplier<?> work){
        if(session(r)==null)return error(401,"Login required");
        try{return ResponseEntity.ok().header("Cache-Control","no-store").body(work.get());}
        catch(Failure ex){return error(ex.status(),ex.getMessage());}
        catch(IllegalArgumentException ex){return error(409,"Refresh the catalog and review the target and confirmation again.");}
        catch(UnsupportedOperationException ex){return error(409,"Catalog change requires a visible lifecycle API and stable registration identity.");}
        catch(RuntimeException ex){return error(503,"Catalog lookup failed. Refresh registrations before any retry. · "+com.dbcompanion.repository.ExternalSourcesRepository.error(ex));}
    }
    private ResponseEntity<?> error(int status,String text){return ResponseEntity.status(status).header("Cache-Control","no-store").body(Map.of("error",text));}
}
