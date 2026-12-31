package com.dbcompanion.repository;

import com.dbcompanion.common.db.BusinessGlossarySql;
import java.util.List;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.assertThat;

class GlossaryTermSqlTest {
    private static final String OWNER = "LAB";
    private static final String TABLE = "\"LAB\".\"DBC_BUSINESS_TERM\"";

    @Test void lookupSqlKeepsTheExistingReadLimitsAndVisibility() {
        assertThat(GlossaryTermSql.page(OWNER)).contains(TABLE, "LIKE ? ESCAPE '!'",
                "ORDER BY TERM_TEXT, TERM_ID", "OFFSET ? ROWS FETCH NEXT 21 ROWS ONLY");
        assertThat(GlossaryTermSql.all(OWNER)).contains(TABLE, "2001 ROWS").doesNotContain("ENABLED_YN");
        for (String query : List.of(GlossaryTermSql.keys(OWNER), GlossaryTermSql.active(OWNER))) {
            assertThat(query).contains(TABLE, "ENABLED_YN='Y'", "ORDER BY TERM_TEXT, TERM_ID", "2001 ROWS");
        }
        assertThat(GlossaryTermSql.written(OWNER, 3)).contains("TERM_ID IN (?,?,?)");
        assertThat(GlossaryTermSql.find("A\"B")).contains("\"A\"\"B\".\"DBC_BUSINESS_TERM\" WHERE TERM_ID=?");
    }

    @Test void termSaveBindsCriteriaAndChecksThePreviousRevisionOnUpdate() {
        String insert = GlossaryTermSql.insert(OWNER);
        String update = GlossaryTermSql.update(OWNER);
        assertThat(insert).startsWith("INSERT INTO " + TABLE).contains("TERM_ID, REVISION");
        assertThat(update).startsWith("UPDATE " + TABLE)
                .contains("REVISION = REVISION + 1", "WHERE TERM_ID = ? AND REVISION = ?");
        assertThat(insert.chars().filter(c -> c == '?').count()).isEqualTo(7);
        assertThat(update.chars().filter(c -> c == '?').count()).isEqualTo(8);
        for (String sql : List.of(insert, update)) {
            assertThat(sql).contains("COALESCE(TO_CLOB(?),EMPTY_CLOB())").doesNotContain("COMMIT");
        }
    }

    @Test void tokenizerUsesTheInstalledPolicyWithOneInputAndOneClobOutput() {
        String tokens = BusinessGlossarySql.policyTokens();
        assertThat(tokens).contains("CTX_DOC.POLICY_TOKENS", "policy_name => 'DBC_BT_KO_POLICY'",
                "tokens.COUNT > 256", "tokens.NEXT(idx)", "'token'", "'offset'", "'length'")
                .containsSubsequence("document => ?", "? := result.to_clob()")
                .doesNotContain("EXECUTE IMMEDIATE", "COMMIT");
    }
}
