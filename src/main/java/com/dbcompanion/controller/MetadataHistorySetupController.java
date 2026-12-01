package com.dbcompanion.controller;

import com.dbcompanion.common.db.MetadataSql;
import com.dbcompanion.common.db.PoolSession;
import com.dbcompanion.common.exception.MetadataEditException;
import com.dbcompanion.common.i18n.UiMessages;
import com.dbcompanion.model.MetadataEdit.Target;
import com.dbcompanion.service.DatabaseService;
import com.dbcompanion.service.HistoryAccessService;
import com.dbcompanion.service.MetadataHistoryService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.util.UriComponentsBuilder;

/** Carries a reviewed target between logins; installation still uses the existing one-use preview API. */
@Controller
@RequestMapping("/tables/history/setup")
public class MetadataHistorySetupController {
    private final DatabaseService database;private final MetadataHistoryService history;private final HistoryAccessService access;
    public MetadataHistorySetupController(DatabaseService database,MetadataHistoryService history,HistoryAccessService access){this.database=database;this.history=history;this.access=access;}
    private PoolSession session(HttpServletRequest request){var h=request.getSession(false);return h==null?null:(PoolSession)h.getAttribute(PoolSession.ATTRIBUTE);}
    private void names(String schema,String table,String delegate){for(String value:List.of(schema,table,delegate)){MetadataSql.identifier(value);if(value.length()>128)throw new IllegalArgumentException("Invalid setup target");}}
    public static boolean sameDatabase(String expected,PoolSession session){return expected!=null&&!expected.isBlank()&&expected.equals(session.metadata().info().database());}
    public static String setupUrl(String schema,String table,String database,String delegate){return UriComponentsBuilder.fromPath("/tables/history/setup").queryParam("schema",schema).queryParam("table",table).queryParam("database",database).queryParam("delegate",delegate).build().encode().toUriString();}
    public static String returnUrl(String schema,String table){return UriComponentsBuilder.fromPath("/tables/detail").queryParam("schema",schema).queryParam("table",table).build().encode().toUriString();}
    @GetMapping public String page(@RequestParam String schema,@RequestParam String table,@RequestParam String database,@RequestParam String delegate,HttpServletRequest request,HttpServletResponse response,Model model){
        var s=session(request);if(s==null)return "redirect:/login";names(schema,table,delegate);
        boolean same=sameDatabase(database,s);if(!same)response.setStatus(409);
        model.addAttribute("info",s.metadata().info());model.addAttribute("activePage","tables");model.addAttribute("targetSchema",schema);model.addAttribute("targetTable",table);model.addAttribute("expectedDatabase",database);model.addAttribute("delegateUser",delegate);model.addAttribute("databaseMatches",same);model.addAttribute("targetSelected",schema.equals(s.metadata().selectedSchema()));model.addAttribute("setupUrl",setupUrl(schema,table,database,delegate));model.addAttribute("returnUrl",returnUrl(schema,table));return "metadata-history-setup";
    }
    @PostMapping("/select") public String select(@RequestParam String schema,@RequestParam String table,@RequestParam String database,@RequestParam String delegate,@RequestParam(defaultValue="setup") String mode,HttpServletRequest request){
        var s=session(request);if(s==null)return "redirect:/login";names(schema,table,delegate);
        if(!sameDatabase(database,s))throw new MetadataEditException(409,"History setup database differs",UiMessages.text("history.setup.databaseMismatch","접속 DB가 대상 DB와 다릅니다. 다른 DB에는 적용하지 않았습니다."));
        this.database.selectSchema(s,schema);
        return "redirect:"+("return".equals(mode)?returnUrl(schema,table):setupUrl(schema,table,database,delegate));
    }
    @GetMapping("/status") @ResponseBody public ResponseEntity<?> status(@RequestParam String schema,@RequestParam String table,@RequestParam String database,@RequestParam String delegate,HttpServletRequest request){
        var s=session(request);if(s==null)return failure(401,"로그인이 필요합니다.");
        try{
            names(schema,table,delegate);if(!sameDatabase(database,s))return failure(409,UiMessages.text("history.setup.databaseMismatch","접속 DB가 대상 DB와 다릅니다. 다른 DB에는 적용하지 않았습니다."));
            synchronized(s){
                var result=new LinkedHashMap<String,Object>();String login=s.metadata().info().username();boolean selected=schema.equals(s.metadata().selectedSchema());
                result.put("loginUser",login);result.put("database",database);result.put("schema",schema);result.put("table",table);result.put("delegate",delegate);result.put("targetSelected",selected);result.put("administrator",false);result.put("delegateVerified",false);result.put("verified",false);
                if(selected){
                    var state=history.state(s,new Target(schema,table,null),true);result.put("state",state);
                    boolean granted=login.equals(delegate)&&state.canManage();
                    try{var preview=access.preview(s,schema,null,table);result.put("administrator",true);granted=preview.items().stream().flatMap(item->item.grants().stream()).anyMatch(g->delegate.equals(g.user())&&g.read()&&g.manage());}
                    catch(MetadataEditException ex){if(ex.status()!=403)throw ex;}
                    result.put("delegateVerified",granted);result.put("verified",state.installed()&&state.enabled()&&state.healthy()&&granted);
                }
                return ResponseEntity.ok().header("Cache-Control","no-store").body(result);
            }
        }catch(MetadataEditException ex){return failure(ex.status(),ex.userMessage());}
        catch(RuntimeException ex){return failure(503,UiMessages.text("history.setup.verifyFailed","이력 설치·위임 상태를 확인하지 못했습니다. 성공으로 표시하지 않았습니다."));}
    }
    private ResponseEntity<?> failure(int status,String text){return ResponseEntity.status(status).header("Cache-Control","no-store").body(Map.of("error",text));}
}
