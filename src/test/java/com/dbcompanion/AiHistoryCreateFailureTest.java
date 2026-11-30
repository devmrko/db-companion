package com.dbcompanion;

import com.dbcompanion.repository.AiHistoryRepository;
import com.dbcompanion.common.exception.MetadataEditException;
import java.sql.SQLException;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import static org.assertj.core.api.Assertions.*;

class AiHistoryCreateFailureTest {
    @Test void tableFailureIdentifiesStageWithoutExposingSqlOrSuggestingFunctionGrants() {
        var jdbc=new JdbcTemplate(new org.springframework.jdbc.datasource.AbstractDataSource() {
            @Override public java.sql.Connection getConnection() throws SQLException {throw new SQLException("secret bind","42000",1031);}
            @Override public java.sql.Connection getConnection(String user,String password) throws SQLException {return getConnection();}
        });
        var repository=new AiHistoryRepository(jdbc) {
            @Override public String status(String schema){return null;}
            @Override public boolean legacy(String schema,String name){return false;}
        };
        assertThatThrownBy(()->repository.install("APP")).isInstanceOfSatisfying(MetadataEditException.class,
            e->assertThat(e.userMessage()).contains("HISTORY_CREATE_TABLE","DBC_AI_HISTORY","ORA-01031")
                .doesNotContain("secret","CREATE PROCEDURE","Credential"));
    }
}
