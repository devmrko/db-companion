package com.dbcompanion.controller;

import com.dbcompanion.common.db.PoolSession;
import com.dbcompanion.model.AiAssistant;
import com.dbcompanion.service.AccountSetupService;
import com.dbcompanion.service.NetworkAclManageService;
import com.dbcompanion.service.NetworkAclManageService.*;
import jakarta.servlet.http.HttpServletRequest;
import java.time.Instant;
import java.util.Map;
import java.util.function.Supplier;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/db/external-sources/acl/manage")
public class NetworkAclManageController {
    private static final String PENDING=NetworkAclManageController.class.getName()+".pending";
    private record Pending(PoolSession session,Plan plan) {}
    public record Apply(String token,String confirmation) {}
    private final NetworkAclManageService service;
    public NetworkAclManageController(NetworkAclManageService service){this.service=service;}
    private PoolSession session(HttpServletRequest r){var h=r.getSession(false);return h==null?null:(PoolSession)h.getAttribute(PoolSession.ATTRIBUTE);}
    @PostMapping("/preview") public ResponseEntity<?> preview(@RequestBody Draft input,HttpServletRequest r){return run(r,()->{
        r.getSession().removeAttribute(PENDING);var p=service.preview(session(r),input);r.getSession().setAttribute(PENDING,new Pending(session(r),p));return service.view(p);
    });}
    @PostMapping("/apply") public ResponseEntity<?> apply(@RequestBody Apply input,HttpServletRequest r){return run(r,()->{
        var p=(Pending)r.getSession().getAttribute(PENDING);r.getSession().removeAttribute(PENDING);
        if(p==null||p.session()!=session(r)||input==null||!p.plan().token().equals(input.token())||!p.plan().confirmation().equals(input.confirmation())||!Instant.now().isBefore(p.plan().expires()))
            throw NetworkAclManageService.error(409,"expired");
        var result=service.apply(session(r),p.plan());
        session(r).metadata().externalSources().invalidateAcl();
        return result;
    });}
    private ResponseEntity<?> run(HttpServletRequest r,Supplier<?> work){
        var s=session(r);if(s==null)return error(401,"Session expired");
        synchronized(s){
            try{AccountSetupService.admin(s);return ResponseEntity.ok().header("Cache-Control","no-store").body(work.get());}
            catch(AiAssistant.Failure ex){return error(ex.status(),ex.getMessage());}
        }
    }
    private ResponseEntity<?> error(int code,String message){return ResponseEntity.status(code).header("Cache-Control","no-store").body(Map.of("error",message));}
    @ExceptionHandler(org.springframework.http.converter.HttpMessageNotReadableException.class) public ResponseEntity<?> invalid(){return error(400,NetworkAclManageService.error(400,"invalid").getMessage());}
}
