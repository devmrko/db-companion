package com.dbcompanion.repository;

import static com.dbcompanion.common.db.BusinessGlossarySql.table;
import java.util.Collections;

/** Schema identifiers are quoted by table(). All term data is bound by JDBC. */
final class GlossaryTermSql {
    private GlossaryTermSql() {}

    static String page(String owner) {
        return """
            SELECT * FROM %s
             WHERE UPPER(TERM_TEXT) LIKE ? ESCAPE '!'
             ORDER BY TERM_TEXT, TERM_ID
             OFFSET ? ROWS FETCH NEXT 21 ROWS ONLY
            """.formatted(table(owner));
    }

    static String all(String owner) {
        return "SELECT * FROM " + table(owner) + " ORDER BY TERM_TEXT, TERM_ID FETCH FIRST 2001 ROWS ONLY";
    }

    static String active(String owner) {
        return "SELECT * FROM " + table(owner) + activeOrder();
    }

    static String keys(String owner) {
        return "SELECT TERM_ID, REVISION, TERM_TEXT, ALIASES_JSON FROM " + table(owner) + activeOrder();
    }

    private static String activeOrder() {
        return " WHERE ENABLED_YN='Y' ORDER BY TERM_TEXT, TERM_ID FETCH FIRST 2001 ROWS ONLY";
    }

    static String find(String owner) {
        return "SELECT * FROM " + table(owner) + " WHERE TERM_ID=?";
    }

    static String written(String owner, int count) {
        String parameters = String.join(",", Collections.nCopies(count, "?"));
        return "SELECT * FROM " + table(owner) + " WHERE TERM_ID IN (" + parameters + ")";
    }

    static String insert(String owner) {
        return """
            INSERT INTO %s
                (TERM_TEXT, ALIASES_JSON, DEFINITION_TEXT, SQL_CRITERIA,
                 ENABLED_YN, SEARCH_TEXT, TERM_ID, REVISION)
            VALUES (?, ?, ?, COALESCE(TO_CLOB(?),EMPTY_CLOB()), ?, ?, ?, 1)
            """.formatted(table(owner));
    }

    static String update(String owner) {
        return """
            UPDATE %s
               SET TERM_TEXT = ?,
                   ALIASES_JSON = ?,
                   DEFINITION_TEXT = ?,
                   SQL_CRITERIA = COALESCE(TO_CLOB(?),EMPTY_CLOB()),
                   ENABLED_YN = ?,
                   SEARCH_TEXT = ?,
                   REVISION = REVISION + 1,
                   UPDATED_AT = SYSTIMESTAMP
             WHERE TERM_ID = ? AND REVISION = ?
            """.formatted(table(owner));
    }
}
