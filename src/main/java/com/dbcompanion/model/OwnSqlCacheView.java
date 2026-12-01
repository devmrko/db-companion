package com.dbcompanion.model;

import java.util.List;
import java.util.Locale;

/** DB-account parsing scope, not an application-end-user execution ledger. */
public final class OwnSqlCacheView {
    private OwnSqlCacheView() {}
    public static final String OWNER="ADMIN",NAME="DBC_OWN_SQL_CACHE",QUALIFIED="\"ADMIN\".\"DBC_OWN_SQL_CACHE\"";
    public static final List<String> COLUMNS=List.of("SQL_ID","CHILD_NUMBER","CON_ID","CHILD_ADDRESS","FIRST_LOAD_TIME","LAST_ACTIVE_TIME",
        "PARSING_USER_ID","PARSING_SCHEMA_NAME","SQL_TEXT","SQL_FULLTEXT","EXECUTIONS","ROWS_PROCESSED","ELAPSED_TIME","CPU_TIME","PLSQL_EXEC_TIME");
    public static String select(){return "SELECT "+String.join(", ",COLUMNS)+" FROM SYS.V_$SQL WHERE PARSING_USER_ID = TO_NUMBER(SYS_CONTEXT('USERENV','SESSION_USERID')) AND PARSING_SCHEMA_NAME = SYS_CONTEXT('USERENV','SESSION_USER')";}
    public static String create(){return "CREATE VIEW "+QUALIFIED+" AS "+select();}
    public static String grant(String user){AccountSetup.validate(new AccountSetup.Input(user,AccountSetup.Preset.LIMITED));return "GRANT SELECT ON "+QUALIFIED+" TO \""+user+"\"";}
    public static boolean compatible(String definition){return definition!=null&&normalize(definition).equals(normalize(select()));}
    private static String normalize(String sql){return sql.strip().replaceAll(";+$","").replaceAll("\"([A-Z][A-Z0-9_$#]*)\"","$1").replaceAll("\\s+","").toUpperCase(Locale.ROOT);}
    public static String probe(){return "SELECT "+String.join(",",COLUMNS)+" FROM "+QUALIFIED+" WHERE 1=0";}
}
