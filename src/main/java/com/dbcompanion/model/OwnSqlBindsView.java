package com.dbcompanion.model;

import java.util.List;
import java.util.Locale;

/** Captured scalar binds for the authenticated DB parsing user, never an execution ledger. */
public final class OwnSqlBindsView {
    private OwnSqlBindsView() {}
    public static final String NAME="DBC_OWN_SQL_BINDS",QUALIFIED="\"ADMIN\".\"DBC_OWN_SQL_BINDS\"";
    public static final List<String> SOURCE_COLUMNS=List.of("SQL_ID","CHILD_NUMBER","CON_ID","CHILD_ADDRESS","NAME","POSITION","DATATYPE_STRING","WAS_CAPTURED","LAST_CAPTURED","VALUE_STRING");
    public static final String PROJECTION="b.SQL_ID, b.CHILD_NUMBER, b.CON_ID, b.CHILD_ADDRESS, s.FIRST_LOAD_TIME, b.NAME, b.POSITION, b.DATATYPE_STRING, b.WAS_CAPTURED, b.LAST_CAPTURED, b.VALUE_STRING";
    public static final String JOIN="SYS.V_$SQL_BIND_CAPTURE b JOIN SYS.V_$SQL s ON s.SQL_ID=b.SQL_ID AND s.CHILD_NUMBER=b.CHILD_NUMBER AND s.CHILD_ADDRESS=b.CHILD_ADDRESS AND s.CON_ID=b.CON_ID";
    public static String select(){return "SELECT "+PROJECTION+" FROM "+JOIN+" WHERE s.PARSING_USER_ID = TO_NUMBER(SYS_CONTEXT('USERENV','SESSION_USERID')) AND s.PARSING_SCHEMA_NAME = SYS_CONTEXT('USERENV','SESSION_USER')";}
    public static String create(){return "CREATE VIEW "+QUALIFIED+" AS "+select();}
    public static String grant(String user){AccountSetup.validate(new AccountSetup.Input(user,AccountSetup.Preset.LIMITED));return "GRANT SELECT ON "+QUALIFIED+" TO \""+user+"\"";}
    public static boolean compatible(String definition){return definition!=null&&normalize(definition).equals(normalize(select()));}
    private static String normalize(String sql){return sql.strip().replaceAll(";+$","").replaceAll("\"([A-Z][A-Z0-9_$#]*)\"","$1").replaceAll("\\s+","").toUpperCase(Locale.ROOT);}
}
