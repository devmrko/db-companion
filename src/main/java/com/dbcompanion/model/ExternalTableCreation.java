package com.dbcompanion.model;

import com.dbcompanion.service.AiNetworkSetupService;
import java.net.URI;
import java.util.*;

/** One new CSV external table. No arbitrary DDL, credential values or signed URLs. */
public final class ExternalTableCreation {
    private ExternalTableCreation() {}
    public record Column(String name,String type,int length) {}
    public record Input(String schema,String name,String credential,String uri,List<Column> columns,boolean header) {
        public Input { columns=columns==null?null:Collections.unmodifiableList(new ArrayList<>(columns)); }
    }
    public static String identifier(String value){
        if(value==null||!value.matches("[A-Z][A-Z0-9_]{0,127}")||Set.of("SYS","SYSTEM","PUBLIC").contains(value))throw new IllegalArgumentException("Invalid external table identifier");
        return value;
    }
    public static String host(Input input){
        if(input==null||input.uri()==null||input.uri().length()>2048||!input.uri().equals(input.uri().strip())||input.uri().chars().anyMatch(c->c<33||c>126||c=='\''||c=='\\'))throw new IllegalArgumentException("Invalid object URI");
        URI uri=URI.create(input.uri());
        if(!"https".equals(uri.getScheme())||uri.getHost()==null||uri.getUserInfo()!=null||uri.getQuery()!=null||uri.getFragment()!=null||(uri.getPort()!=-1&&uri.getPort()!=443)||uri.getRawPath()==null||uri.getRawPath().isEmpty()||uri.getRawPath().contains("%")||uri.getRawPath().contains("*")||uri.getRawPath().contains("//")||uri.getRawPath().matches("(?i).*/(?:p|token|signature)/.*"))
            throw new IllegalArgumentException("Use a credential and an unsigned HTTPS object URI");
        return AiNetworkSetupService.host(new AiNetworkSetupService.Input("APP_USER","CUSTOM",uri.getHost()));
    }
    public static String columns(Input input){
        if(input.columns()==null||input.columns().isEmpty()||input.columns().size()>50)throw new IllegalArgumentException("Use 1 to 50 columns");
        var names=new HashSet<String>();var result=new ArrayList<String>();
        for(var column:input.columns()){
            if(column==null||!names.add(identifier(column.name())))throw new IllegalArgumentException("Duplicate or invalid column");
            String type;
            if("NUMBER".equals(column.type())&&column.length()==0)type="NUMBER";
            else if("VARCHAR2".equals(column.type())&&column.length()>0&&column.length()<=4000)type="VARCHAR2("+column.length()+" CHAR)";
            else throw new IllegalArgumentException("Use NUMBER or bounded VARCHAR2 columns");
            result.add("\""+column.name()+"\" "+type);
        }
        return String.join(", ",result);
    }
    public static void validate(Input input,String owner){
        if(input==null||!Objects.equals(owner,input.schema())||Set.of("ADMIN","SYS","SYSTEM").contains(owner))throw new IllegalArgumentException("Use an ordinary table owner session");
        identifier(input.schema());identifier(input.name());
        if(input.credential()==null||!input.credential().matches("[A-Z][A-Z0-9_$#]{0,127}"))throw new IllegalArgumentException("Select an existing credential");
        host(input);columns(input);
    }
    public static String format(Input input){return "{\"type\":\"csv\",\"skipheaders\":"+(input.header()?1:0)+",\"delimiter\":\",\",\"ignoreblanklines\":true,\"blankasnull\":true}";}
}
