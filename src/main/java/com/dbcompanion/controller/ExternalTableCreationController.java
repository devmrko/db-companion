package com.dbcompanion.controller;

import com.dbcompanion.common.db.PoolSession;
import com.dbcompanion.common.i18n.UiMessages;
import com.dbcompanion.model.ExternalSources.Failure;
import com.dbcompanion.model.ExternalTableCreation.Draft;
import com.dbcompanion.repository.ExternalSourcesRepository;
import com.dbcompanion.service.ExternalTableCreationService;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import java.util.function.Supplier;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/** Write path kept apart from the read-only external source controller. */
@RestController
@RequestMapping("/db/external-sources/tables/create")
public class ExternalTableCreationController {
    private final ExternalTableCreationService service;
    public ExternalTableCreationController(ExternalTableCreationService service){this.service=service;}
    public record Confirmation(String token,String confirmation) {}
    @PostMapping("/preview")
    public ResponseEntity<?> preview(@RequestBody Draft body,HttpServletRequest request){
        return respond(request,()->service.preview(session(request),body));
    }
    @PostMapping("/apply")
    public ResponseEntity<?> apply(@RequestBody Confirmation body,HttpServletRequest request){
        return respond(request,()->service.create(session(request),body.token(),body.confirmation()));
    }
    private ResponseEntity<?> respond(HttpServletRequest request,Supplier<?> work){
        if(session(request)==null)return error(401,UiMessages.text("ui.b9c067f345b1","로그인 세션이 만료되었습니다. 다시 로그인해 주세요."));
        try{return ResponseEntity.ok().header("Cache-Control","no-store").body(work.get());}
        catch(Failure ex){return error(ex.status(),ex.getMessage());}
        catch(IllegalArgumentException ex){return error(400,UiMessages.text("externalCreate.invalid","테이블명·URI(https)·컬럼 정의·형식 또는 확인 문구를 확인해 주세요."));}
        catch(RuntimeException ex){return error(503,UiMessages.text("externalCreate.error","External Table 생성 처리 오류")+" · "+ExternalSourcesRepository.error(ex));}
    }
    private ResponseEntity<?> error(int status,String text){return ResponseEntity.status(status).header("Cache-Control","no-store").body(Map.of("error",text));}
    private PoolSession session(HttpServletRequest request){var http=request.getSession(false);return http==null?null:(PoolSession)http.getAttribute(PoolSession.ATTRIBUTE);}
}
