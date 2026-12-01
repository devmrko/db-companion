package com.dbcompanion.controller;

import com.dbcompanion.common.db.PoolSession;
import com.dbcompanion.model.ExternalTableCreation.Input;
import com.dbcompanion.model.ExternalSources.Failure;
import com.dbcompanion.service.ExternalTableCreationService;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import java.util.function.Supplier;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/db/external-sources/tables")
public class ExternalTableCreationController {
    private final ExternalTableCreationService service;
    public ExternalTableCreationController(ExternalTableCreationService service){this.service=service;}
    private PoolSession session(HttpServletRequest r){var h=r.getSession(false);return h==null?null:(PoolSession)h.getAttribute(PoolSession.ATTRIBUTE);}
    @GetMapping("/options") public ResponseEntity<?> options(HttpServletRequest r){return run(r,()->service.options(session(r)));}
    @PostMapping("/preview") public ResponseEntity<?> preview(@RequestBody Input input,HttpServletRequest r){return run(r,()->service.preview(session(r),input));}
    @PostMapping("/create") public ResponseEntity<?> create(@RequestBody ExternalTableCreationService.Apply input,HttpServletRequest r){return run(r,()->service.apply(session(r),input));}
    private ResponseEntity<?> run(HttpServletRequest r,Supplier<?> action){
        if(session(r)==null)return error(401,"Login required");
        try{return ResponseEntity.ok().header("Cache-Control","no-store").body(action.get());}
        catch(Failure ex){return error(ex.status(),ex.getMessage());}
        catch(IllegalArgumentException ex){return error(409,"Check the owner, unused table name, credential, unsigned HTTPS URI, columns and confirmation.");}
        catch(UnsupportedOperationException ex){return error(409,"DBMS_CLOUD.CREATE_EXTERNAL_TABLE is unavailable for this login.");}
        catch(RuntimeException ex){return error(503,"External table prerequisites could not be verified. · "+com.dbcompanion.repository.ExternalSourcesRepository.error(ex));}
    }
    private ResponseEntity<?> error(int status,String text){return ResponseEntity.status(status).header("Cache-Control","no-store").body(Map.of("error",text));}
}
