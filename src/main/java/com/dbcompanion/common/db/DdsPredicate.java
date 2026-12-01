package com.dbcompanion.common.db;

import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;
import net.sf.jsqlparser.expression.Function;
import net.sf.jsqlparser.parser.CCJSqlParserUtil;
import net.sf.jsqlparser.statement.select.PlainSelect;
import net.sf.jsqlparser.util.TablesNamesFinder;

/** A bounded single SQL condition, never a statement or subquery. */
public final class DdsPredicate {
    private DdsPredicate() {}
    private static final Pattern LITERALS=Pattern.compile("'(?:[^']|'')*'|\"(?:[^\"]|\"\")*\"");
    private static final Pattern WORDS=Pattern.compile("[A-Za-z_][A-Za-z0-9_$#]*");
    private static final Set<String> FORBIDDEN=Set.of("SELECT","WITH","FROM","TO","GRANT","REVOKE","CREATE","ALTER","DROP","INSERT","UPDATE","DELETE","MERGE","BEGIN","END","EXECUTE","CALL","UNION","INTERSECT","MINUS","CONNECT","START","INTO","RETURNING","MODEL","ORDER","GROUP","HAVING","OFFSET","FETCH");
    private static final Set<String> FUNCTIONS=Set.of("UPPER","LOWER","NVL","NVL2","COALESCE","TRIM","LTRIM","RTRIM","LENGTH","SUBSTR","ABS","ROUND","TRUNC","TO_DATE","TO_TIMESTAMP","SYS_CONTEXT");
    public static String validate(String value){
        if(value==null||value.isBlank()||value.length()>4000
                ||value.codePoints().anyMatch(c->Character.isISOControl(c)&&!Character.isWhitespace(c)))throw invalid();
        String lexical=LITERALS.matcher(value).replaceAll(" ");
        if(lexical.indexOf(';')>=0||lexical.contains("--")||lexical.contains("/*")||lexical.contains("*/")
                ||lexical.indexOf('\'')>=0||lexical.indexOf('"')>=0||lexical.indexOf('@')>=0||lexical.indexOf(':')>=0||lexical.indexOf('?')>=0)throw invalid();
        var words=WORDS.matcher(lexical);while(words.find())if(FORBIDDEN.contains(words.group().toUpperCase(Locale.ROOT)))throw invalid();
        int depth=0;for(char c:lexical.toCharArray()){if(c=='('&&++depth>32)throw invalid();if(c==')'&&--depth<0)throw invalid();}if(depth!=0)throw invalid();
        try{
            var statements=CCJSqlParserUtil.parseStatements("SELECT 1 FROM DUAL WHERE ("+value+")",p->p.withTimeOut(1000));
            if(statements.size()!=1||!(statements.getFirst() instanceof PlainSelect select)||select.getWhere()==null)throw invalid();
            new Functions().getTables((net.sf.jsqlparser.statement.Statement)select);
            return value.strip();
        }catch(Exception ex){throw invalid();}
    }
    public static String canonical(String value){
        validate(value);
        try{
            var select=(PlainSelect)CCJSqlParserUtil.parse("SELECT 1 FROM DUAL WHERE ("+value+")",p->p.withTimeOut(1000));
            String text=select.getWhere().toString();
            while(text.startsWith("(")&&text.endsWith(")")){
                String lexical=LITERALS.matcher(text).replaceAll(match->" ".repeat(match.group().length()));
                int depth=0;boolean whole=true;
                for(int i=0;i<lexical.length()-1;i++){char c=lexical.charAt(i);if(c=='(')depth++;else if(c==')')depth--;if(depth==0){whole=false;break;}}
                if(!whole)break;text=text.substring(1,text.length()-1).strip();
            }
            return text;
        }catch(Exception ex){throw invalid();}
    }
    private static IllegalArgumentException invalid(){return new IllegalArgumentException("predicateInvalid");}
    private static final class Functions extends TablesNamesFinder<Void> {
        @Override public <S> Void visit(Function function,S context){
            if(!FUNCTIONS.contains(function.getName().toUpperCase(Locale.ROOT)))throw invalid();
            return super.visit(function,context);
        }
    }
}
