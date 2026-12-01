package com.dbcompanion.model;

import com.dbcompanion.common.db.ExternalAddress;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;

/** Bounded DBMS_CLOUD.CREATE_EXTERNAL_TABLE input for the signed-in schema: HTTPS object URIs, simple columns, CSV or Parquet. */
public final class ExternalTableCreation {
    private ExternalTableCreation() {}
    public enum Format { CSV, PARQUET }
    public record Draft(String schema,String table,String credential,String uris,String columns,Format format,String delimiter,boolean skipHeader) {}
    public record Preview(String token,String table,String confirmation,String sql) {}
    public record Prepared(Preview view,String table,String credential,String uris,String columns,String format,Instant expires) {}
    public record Receipt(String table,String status,String error) {}
    public static final int MAX_URIS=20;
    private static final Pattern NAME=Pattern.compile("[A-Z][A-Z0-9_$#]{0,127}");
    private static final Pattern TYPE=Pattern.compile("(?:VARCHAR2|NVARCHAR2|CHAR|NCHAR)\\(\\d{1,5}(?: (?:BYTE|CHAR))?\\)|NUMBER(?:\\(\\d{1,2}(?:,-?\\d{1,3})?\\))?|DATE|TIMESTAMP(?:\\(\\d\\))?|BINARY_FLOAT|BINARY_DOUBLE|CLOB");
    private static final Map<String,String> DELIMITERS=Map.of("COMMA",",","PIPE","|","SEMICOLON",";","TAB","X'9'");
    public static String name(String value){
        String name=value==null?"":value.strip().toUpperCase(Locale.ROOT);
        if(!NAME.matcher(name).matches())throw new IllegalArgumentException("Invalid name");
        return name;
    }
    public static String credential(String value){return value==null||value.isBlank()?null:name(value);}
    /** Comma or newline separated HTTPS URIs. DBMS_CLOUD requires HTTPS for cloud URIs. */
    public static List<String> uris(String value){
        if(value==null)throw new IllegalArgumentException("Missing URI");
        var result=new ArrayList<String>();
        for(String part:value.split("[,\\r\\n]+")){
            String uri=part.strip();if(uri.isEmpty())continue;
            if(uri.length()>4000||!uri.matches("https://[^\\s'\"<>\\\\]+")||uri.codePoints().anyMatch(Character::isISOControl))throw new IllegalArgumentException("Invalid URI");
            try{if(java.net.URI.create(uri).getHost()==null)throw new IllegalArgumentException("Invalid URI");}catch(IllegalArgumentException ex){throw new IllegalArgumentException("Invalid URI",ex);}
            result.add(uri);
        }
        if(result.isEmpty()||result.size()>MAX_URIS)throw new IllegalArgumentException("Invalid URI");
        return List.copyOf(result);
    }
    /** "NAME TYPE" entries separated by commas or new lines; normalized to one canonical string. */
    public static String columns(String value){
        if(value==null||value.length()>20000)throw new IllegalArgumentException("Invalid columns");
        var result=new ArrayList<String>();var seen=new HashSet<String>();
        for(String line:value.split("\\r?\\n|,(?![^()]*\\))")){
            String entry=line.strip().replaceAll("\\s+"," ");if(entry.isEmpty())continue;
            int space=entry.indexOf(' ');if(space<0)throw new IllegalArgumentException("Invalid columns");
            String column=name(entry.substring(0,space)),type=entry.substring(space+1).toUpperCase(Locale.ROOT).replaceAll("\\s*([(),])\\s*","$1");
            if(!TYPE.matcher(type).matches()||!seen.add(column))throw new IllegalArgumentException("Invalid columns");
            result.add(column+" "+type);
        }
        if(result.isEmpty()||result.size()>1000)throw new IllegalArgumentException("Invalid columns");
        return String.join(", ",result);
    }
    public static String format(Format format,String delimiter,boolean skipHeader){
        if(format==Format.PARQUET)return "{\"type\":\"parquet\"}";
        if(format!=Format.CSV)throw new IllegalArgumentException("Invalid format");
        String d=DELIMITERS.get(delimiter==null?"COMMA":delimiter);if(d==null)throw new IllegalArgumentException("Invalid delimiter");
        return "{\"type\":\"csv\",\"delimiter\":\""+d+"\""+(skipHeader?",\"skipheaders\":\"1\"":"")+"}";
    }
    /** First Oracle message line of a failed call, with every URL reduced to its host (paths can be PAR tokens). */
    public static String failure(Throwable ex){
        for(Throwable t=ex;t!=null;t=t.getCause())if(t instanceof java.sql.SQLException sql){
            String text=Objects.toString(sql.getMessage(),"").replaceAll("\\s+"," ").replaceAll("https://docs\\.oracle\\.com/\\S*","");
            var m=Pattern.compile("(?i)https?://[^\\s'\"]+").matcher(text);var out=new StringBuilder();
            while(m.find())m.appendReplacement(out,java.util.regex.Matcher.quoteReplacement(ExternalAddress.location(m.group())));
            m.appendTail(out);text=out.toString().strip();
            int next=text.indexOf(" ORA-06512");if(next>0)text=text.substring(0,next);
            return text.length()>300?text.substring(0,300)+"…":text;
        }
        return "";
    }
    private static String literal(String value){return value==null?"NULL":"'"+value.replace("'","''")+"'";}
    /** URI paths can be credentials (PAR); the preview shows host only, while the call binds the entered value. */
    public static String previewSql(String table,String credential,List<String> uris,String columns,String format){
        String shown=String.join(",",uris.stream().map(ExternalAddress::location).toList());
        return "BEGIN\n  DBMS_CLOUD.CREATE_EXTERNAL_TABLE(\n    table_name => "+literal(table)+",\n    credential_name => "+literal(credential)
            +",\n    file_uri_list => "+literal(shown)+",\n    column_list => "+literal(columns)+",\n    format => "+literal(format)+"\n  );\nEND;\n/";
    }
    public static final String CALL="BEGIN DBMS_CLOUD.CREATE_EXTERNAL_TABLE(table_name => ?, credential_name => ?, file_uri_list => ?, column_list => ?, format => ?); END;";
    public static final class State {
        private Prepared prepared;
        public synchronized void prepare(Prepared value){prepared=value;}
        public synchronized Prepared consume(String token,String confirmation,Instant now){
            if(prepared==null||token==null||!prepared.view().token().equals(token))throw new IllegalArgumentException("Invalid confirmation");
            Prepared result=prepared;prepared=null;
            if(!now.isBefore(result.expires())||!result.view().confirmation().equals(confirmation))throw new IllegalArgumentException("Expired or mismatched confirmation");
            return result;
        }
        public synchronized void clear(){prepared=null;}
    }
}
