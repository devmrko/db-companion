package com.dbcompanion.controller;

import com.dbcompanion.common.db.PoolSession;
import com.dbcompanion.common.i18n.UiMessages;
import com.dbcompanion.service.SqlArchiveRetentionService;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import java.util.function.Function;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/ai-executions/sql/archive/retention")
public class SqlArchiveRetentionController {
    private static final String PLAN = SqlArchiveRetentionController.class.getName()+".preview";
    private final SqlArchiveRetentionService service;
    public SqlArchiveRetentionController(SqlArchiveRetentionService service) { this.service=service; }
    private record Pending(PoolSession connection, SqlArchiveRetentionService.Preview preview) {}
    public record Save(int expectedDays, int days) {}
    public record Confirm(String token, boolean consent) {}
    private ResponseEntity<?> respond(HttpServletRequest request, Function<PoolSession,Object> action) {
        var session=PoolSession.current(request);
        if (session==null) return ResponseEntity.status(401).build();
        synchronized(session) {
            try { return ResponseEntity.ok().header("Cache-Control","no-store").body(action.apply(session)); }
            catch (IllegalArgumentException ex) { return error(409,"archive.invalid"); }
            catch (RuntimeException ex) {
                String code=com.dbcompanion.repository.CredentialCatalogRepository.error(ex);
                return ResponseEntity.status(503).header("Cache-Control","no-store").body(
                        Map.of("error",UiMessages.text("archive.failed","Archive request failed"),"code",code));
            }
        }
    }
    private static ResponseEntity<?> error(int code, String key) {
        return ResponseEntity.status(code).header("Cache-Control","no-store").body(Map.of("error",UiMessages.text(key,key)));
    }
    @GetMapping public ResponseEntity<?> status(HttpServletRequest r) { return respond(r,service::status); }
    @PostMapping("/save") public ResponseEntity<?> save(HttpServletRequest r,@RequestBody Save s) {
        return respond(r, session -> service.save(session,s.expectedDays(),s.days()));
    }
    @PostMapping("/preview") public ResponseEntity<?> preview(HttpServletRequest r) {
        return respond(r, session -> {
            var p=service.preview(session);
            r.getSession().setAttribute(PLAN,new Pending(session,p));
            return Map.of("token",p.token(),"days",p.days(),"owner",p.owner(),"rows",p.rows(),"cutoff",p.cutoff());
        });
    }
    @PostMapping("/apply") public ResponseEntity<?> apply(HttpServletRequest r,@RequestBody Confirm c) {
        return respond(r, session -> {
            var pending=(Pending)r.getSession().getAttribute(PLAN);
            if (!c.consent() || pending==null || pending.connection()!=session || !pending.preview().token().equals(c.token()))
                throw new IllegalArgumentException("Preview and consent required");
            r.getSession().removeAttribute(PLAN);
            return Map.of("deleted",service.purge(session,pending.preview()));
        });
    }
}
