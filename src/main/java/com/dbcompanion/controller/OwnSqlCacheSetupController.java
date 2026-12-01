package com.dbcompanion.controller;

import com.dbcompanion.common.db.PoolSession;
import com.dbcompanion.common.i18n.UiMessages;
import com.dbcompanion.model.AiAssistant;
import com.dbcompanion.service.OwnSqlCacheSetupService;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import java.util.function.Supplier;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/db/accounts/own-sql-cache")
public class OwnSqlCacheSetupController {
    public record Input(String name) {}
    private final OwnSqlCacheSetupService service;
    public OwnSqlCacheSetupController(OwnSqlCacheSetupService service){this.service=service;}
    private PoolSession session(HttpServletRequest r){var h=r.getSession(false);return h==null?null:(PoolSession)h.getAttribute(PoolSession.ATTRIBUTE);}
    @PostMapping("/preview") public ResponseEntity<?> preview(@RequestBody Input v,HttpServletRequest r){return run(r,()->service.preview(session(r),v.name()));}
    @PostMapping("/apply") public ResponseEntity<?> apply(@RequestBody OwnSqlCacheSetupService.Apply v,HttpServletRequest r){return run(r,()->service.apply(session(r),v));}
    private ResponseEntity<?> run(HttpServletRequest r,Supplier<?> work){
        if(session(r)==null)return error(401,"Login required");
        try{return ResponseEntity.ok().header("Cache-Control","no-store").body(work.get());}
        catch(AiAssistant.Failure ex){return error(ex.status(),ex.getMessage());}
        catch(IllegalArgumentException ex){return error(409,UiMessages.text("ownSqlCache.changed","Verify the target, view definition and confirmation again. Existing objects are not replaced."));}
        catch(RuntimeException ex){return error(503,UiMessages.text("ownSqlCache.failed","Could not confirm prerequisites or outcome. Inspect CREATE VIEW, direct source SELECT WITH GRANT OPTION and existing view before retrying; ORA-01720 can prevent delegation. No automatic retry.")+" · "+com.dbcompanion.repository.CredentialCatalogRepository.error(ex));}
    }
    private ResponseEntity<?> error(int status,String text){return ResponseEntity.status(status).header("Cache-Control","no-store").body(Map.of("error",text));}
}
