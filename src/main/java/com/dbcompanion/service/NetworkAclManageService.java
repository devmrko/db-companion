package com.dbcompanion.service;

import com.dbcompanion.common.db.PoolSession;
import com.dbcompanion.common.i18n.UiMessages;
import com.dbcompanion.model.AiAssistant;
import java.sql.*;
import java.time.Instant;
import java.util.*;

/**
 * ADMIN-only host ACE changes for outbound access (for example external table hosts).
 * Adds connect/resolve/http for one exact DNS host and optional port range, or removes one privilege of a
 * plain ACE (GRANT, not inverted, no time window) of a local non-Oracle-maintained user. The database does not
 * record which tool created an ACE, so removal is limited to the shape this screen creates.
 */
@org.springframework.stereotype.Service
public class NetworkAclManageService {
    public static final List<String> PRIVILEGES=List.of("connect","resolve","http");
    public enum Action { ADD, REMOVE }
    public record Draft(Action action,String host,Integer lowerPort,Integer upperPort,String principal,List<String> privileges) {}
    public record Ace(String host,Integer lowerPort,Integer upperPort,String principal,String principalType,String privilege,String grantType,String inverted,String start,String end) {}
    public record Plan(String token,String confirmation,String sql,Draft draft,List<Ace> before,Instant expires) {}
    public record View(String token,String confirmation,String sql,List<Ace> before) {}
    public record Result(String status,List<Ace> after) {}
    public static AiAssistant.Failure error(int status,String key){return new AiAssistant.Failure(status,"aclManage."+key,UiMessages.text("aclManage."+key,key));}
    public static Draft normalize(Draft d){
        if(d==null||d.action()==null||d.privileges()==null||d.privileges().isEmpty())throw error(400,"invalid");
        String host=AiNetworkSetupService.dnsHost(d.host());
        String principal=d.principal()==null?"":d.principal().strip().toUpperCase(Locale.ROOT);
        if(!principal.matches("[A-Z][A-Z0-9_$#]{0,127}")||Set.of("SYS","SYSTEM","PUBLIC","XS$NULL").contains(principal))throw error(400,"principalInvalid");
        var privileges=d.privileges().stream().map(p->p==null?"":p.strip().toLowerCase(Locale.ROOT)).distinct().sorted(Comparator.comparingInt(PRIVILEGES::indexOf)).toList();
        if(!PRIVILEGES.containsAll(privileges))throw error(400,"invalid");
        if(d.action()==Action.REMOVE&&privileges.size()!=1)throw error(400,"invalid");
        Integer lower=d.lowerPort(),upper=d.upperPort();
        if(lower==null^upper==null)throw error(400,"ports");
        if(lower!=null&&(lower<1||upper>65535||lower>upper))throw error(400,"ports");
        if(lower!=null&&privileges.contains("resolve"))throw error(400,"resolvePorts");
        return new Draft(d.action(),host,lower,upper,principal,privileges);
    }
    private static String port(Integer value){return value==null?"NULL":String.valueOf(value);}
    public static String sql(Draft d){
        String ace="XS$ACE_TYPE(privilege_list => XS$NAME_LIST("+String.join(", ",d.privileges().stream().map(p->"'"+p+"'").toList())+"),\n      principal_name => '"+d.principal()+"', principal_type => XS_ACL.PTYPE_DB)";
        String head=d.action()==Action.ADD?"APPEND_HOST_ACE":"REMOVE_HOST_ACE";
        return "BEGIN\n  DBMS_NETWORK_ACL_ADMIN."+head+"(\n    host => '"+d.host()+"',\n    lower_port => "+port(d.lowerPort())+",\n    upper_port => "+port(d.upperPort())+",\n    ace => "+ace
            +(d.action()==Action.REMOVE?",\n    remove_empty_acl => FALSE":"")+");\nEND;";
    }
    public static String confirmation(Draft d){return d.action()==Action.ADD?d.host():d.principal()+" "+d.privileges().getFirst()+" "+d.host();}
    static boolean samePorts(Ace a,Draft d){return Objects.equals(a.lowerPort(),d.lowerPort())&&Objects.equals(a.upperPort(),d.upperPort());}
    /** Plain direct grant that this screen can create and therefore remove. */
    public static boolean removable(Ace a){
        return "GRANT".equals(a.grantType())&&"NO".equals(a.inverted())&&a.start()==null&&a.end()==null
            &&("DATABASE".equals(a.principalType())||"DATABASE USER".equals(a.principalType()))&&PRIVILEGES.contains(a.privilege().toLowerCase(Locale.ROOT));
    }
    public static boolean granted(List<Ace> rows,Draft d,String privilege){
        return rows.stream().anyMatch(a->samePorts(a,d)&&removable(a)&&a.privilege().equalsIgnoreCase(privilege));
    }
    @FunctionalInterface private interface Work<T>{T run(Connection c)throws SQLException;}
    private <T>T run(PoolSession s,Work<T> work){
        AccountSetupService.admin(s);
        synchronized(s){try(var c=s.pool().getConnection()){return work.run(c);}catch(SQLException ex){throw new AiAssistant.Failure(503,"aclManage.failed",error(503,"failed").getMessage()+" · ORA-"+ex.getErrorCode());}}
    }
    private static void principal(Connection c,String name)throws SQLException{
        try(var q=c.prepareStatement("SELECT 1 FROM DBA_USERS WHERE USERNAME=? AND (USERNAME='ADMIN' OR (ORACLE_MAINTAINED='N' AND COMMON='NO'))")){
            q.setQueryTimeout(15);q.setString(1,name);try(var r=q.executeQuery()){if(!r.next())throw error(409,"principalInvalid");}
        }
    }
    private static List<Ace> read(Connection c,Draft d)throws SQLException{
        var rows=new ArrayList<Ace>();
        try(var q=c.prepareStatement("SELECT HOST,LOWER_PORT,UPPER_PORT,PRINCIPAL,PRINCIPAL_TYPE,PRIVILEGE,GRANT_TYPE,INVERTED_PRINCIPAL,TO_CHAR(START_DATE),TO_CHAR(END_DATE) FROM DBA_HOST_ACES WHERE LOWER(HOST)=? AND PRINCIPAL=? ORDER BY LOWER_PORT NULLS FIRST,UPPER_PORT NULLS FIRST,ACE_ORDER,PRIVILEGE")){
            q.setQueryTimeout(15);q.setString(1,d.host());q.setString(2,d.principal());
            try(var r=q.executeQuery()){while(r.next()){if(rows.size()>=1000)throw error(409,"changed");
                rows.add(new Ace(r.getString(1),r.getObject(2,Integer.class),r.getObject(3,Integer.class),r.getString(4),r.getString(5),r.getString(6),r.getString(7),r.getString(8),r.getString(9),r.getString(10)));}}
        }
        return List.copyOf(rows);
    }
    public View view(Plan p){return new View(p.token(),p.confirmation(),p.sql(),p.before());}
    public Plan preview(PoolSession s,Draft input){
        Draft d=normalize(input);String sql=sql(d);
        return run(s,c->{
            principal(c,d.principal());var before=read(c,d);
            if(d.action()==Action.ADD&&d.privileges().stream().allMatch(p->granted(before,d,p)))throw error(409,"exists");
            if(d.action()==Action.REMOVE&&!granted(before,d,d.privileges().getFirst()))throw error(409,"notRemovable");
            return new Plan(UUID.randomUUID().toString(),confirmation(d),sql,d,before,Instant.now().plusSeconds(300));
        });
    }
    public Result apply(PoolSession s,Plan plan){return run(s,c->{
        Draft d=plan.draft();
        if(!Instant.now().isBefore(plan.expires())||!plan.sql().equals(sql(d))||!plan.before().equals(read(c,d)))throw error(409,"changed");
        String ace="XS$ACE_TYPE(privilege_list => XS$NAME_LIST("+String.join(",",Collections.nCopies(d.privileges().size(),"?"))+"), principal_name => ?, principal_type => XS_ACL.PTYPE_DB)";
        String call=d.action()==Action.ADD?"BEGIN DBMS_NETWORK_ACL_ADMIN.APPEND_HOST_ACE(host => ?, lower_port => ?, upper_port => ?, ace => "+ace+"); END;"
            :"BEGIN DBMS_NETWORK_ACL_ADMIN.REMOVE_HOST_ACE(host => ?, lower_port => ?, upper_port => ?, ace => "+ace+", remove_empty_acl => FALSE); END;";
        try(var q=c.prepareCall(call)){
            q.setQueryTimeout(30);int i=1;q.setString(i++,d.host());q.setObject(i++,d.lowerPort(),Types.INTEGER);q.setObject(i++,d.upperPort(),Types.INTEGER);
            for(String p:d.privileges())q.setString(i++,p);q.setString(i,d.principal());q.execute();
        }
        if(!c.getAutoCommit())c.commit(); // pooled connections auto-commit; ojdbc rejects an explicit commit then
        var after=read(c,d);
        boolean ok=d.action()==Action.ADD?d.privileges().stream().allMatch(p->granted(after,d,p)):!granted(after,d,d.privileges().getFirst());
        return new Result(ok?"VERIFIED":"UNCONFIRMED",after);
    });}
}
