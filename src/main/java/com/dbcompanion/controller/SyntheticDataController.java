package com.dbcompanion.controller;

import com.dbcompanion.common.db.PoolSession;
import com.dbcompanion.common.exception.ObjectCreationException;
import com.dbcompanion.model.SyntheticData;
import com.dbcompanion.service.SyntheticDataService;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import java.util.function.Function;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/db/demo-data/local")
public class SyntheticDataController {
    private final SyntheticDataService service;
    public SyntheticDataController(SyntheticDataService service){this.service=service;}
    private ResponseEntity<?> respond(HttpServletRequest r,Function<PoolSession,Object> work){
        var s = PoolSession.current(r);
        if(s==null)return ResponseEntity.status(401).body(Map.of("error","로그인 세션이 만료되었습니다."));
        synchronized(s){try{return ResponseEntity.ok().header("Cache-Control","no-store").body(work.apply(s));}
            catch(IllegalArgumentException ex){return ResponseEntity.badRequest().header("Cache-Control","no-store").body(Map.of("error",ex.getMessage()));}
            catch(ObjectCreationException ex){return ResponseEntity.status(ex.status()).header("Cache-Control","no-store").body(ex.response());}
            catch(RuntimeException ex){return ResponseEntity.status(503).header("Cache-Control","no-store").body(Map.of("error","상태를 확인하지 못했습니다. 권한·이력 저장소·연결 상태를 확인하세요. 자동 재시도하지 않았습니다."));}
        }
    }
    @GetMapping public ResponseEntity<?> status(HttpServletRequest r){return respond(r,service::status);}
    @GetMapping("/draft") public ResponseEntity<?> draft(HttpServletRequest r){return respond(r,s->{var in=service.draft(s);return in==null?Map.of():in;});}
    @PostMapping("/draft") public ResponseEntity<?> draft(@RequestBody SyntheticData.Input in,HttpServletRequest r){return respond(r,s->service.prepare(s,in));}
    @PostMapping("/preview") public ResponseEntity<?> preview(@RequestBody SyntheticData.Input in,HttpServletRequest r){return respond(r,s->service.preview(s,in));}
    public record Cancel(String token) {}
    @PostMapping("/cancel")
    public ResponseEntity<?> cancel(@RequestBody Cancel in,HttpServletRequest request){
        return respond(request,s->Map.of("cancelled",service.cancelPreview(s,in.token())));
    }
    @PostMapping("/apply") public ResponseEntity<?> apply(@RequestBody SyntheticDataService.Apply in,HttpServletRequest r){return respond(r,s->service.apply(s,in));}
    @PostMapping("/storage-preview") public ResponseEntity<?> storagePreview(HttpServletRequest r){return respond(r,service::storagePreview);}
    @PostMapping("/storage") public ResponseEntity<?> storage(@RequestBody SyntheticDataService.Apply in,HttpServletRequest r){return respond(r,s->service.install(s,in));}
    @GetMapping("/history") public ResponseEntity<?> history(HttpServletRequest r){return respond(r,service::history);}
}
