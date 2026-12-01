package com.dbcompanion;

import com.dbcompanion.common.config.AiOutputTokens;
import com.dbcompanion.repository.AiAssistantRepository;
import java.sql.*;
import java.util.*;
import javax.sql.rowset.serial.SerialClob;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.AbstractDataSource;
import static com.dbcompanion.OntologyCatalogRepositoryTest.*;
import static org.assertj.core.api.Assertions.*;

class AiOutputTokensTest {
    private List<List<String>> attributes = List.of(List.of("provider","oci"),List.of("model","openai.gpt-5-mini"));
    private final Map<Integer,String> parameters = new HashMap<>();
    private int seconds, calls;
    private final AbstractDataSource source = new AbstractDataSource() {
        @Override public Connection getConnection() {
            return proxy(Connection.class,(p,m,a)->switch(m.getName()) {
                case "prepareStatement" -> proxy(PreparedStatement.class,(s,n,b)->n.getName().equals("executeQuery")
                        ? new OntologyCatalogRepositoryTest().result(attributes,2) : empty(n.getReturnType()));
                case "prepareCall" -> proxy(CallableStatement.class,(s,n,b)->switch(n.getName()) {
                    case "setString" -> {parameters.put((int)b[0],(String)b[1]);yield null;}
                    case "setQueryTimeout" -> {seconds=(int)b[0];yield null;}
                    case "execute" -> {calls++;yield false;}
                    case "getClob" -> new SerialClob("synthetic result".toCharArray());
                    default -> empty(n.getReturnType());
                });
                default -> empty(m.getReturnType());
            });
        }
        @Override public Connection getConnection(String user,String password){throw new AssertionError();}
    };
    @Test void actualGenerateBindsHundredThousandTokensAndThreeMinuteTimeout() {
        var repository=new AiAssistantRepository(new JdbcTemplate(source));
        assertThat(repository.explain("CLOUD","PROFILE","synthetic prompt")).isEqualTo("synthetic result");
        assertThat(seconds).isEqualTo(180);
        assertThat(parameters.get(4)).contains("\"max_tokens\":100000");
        assertThat(calls).isEqualTo(1);
    }
    @Test void explicitSmallerProfileLimitIsPreserved() {
        attributes=List.of(List.of("provider","oci"),List.of("model","openai.gpt-5-mini"),List.of("max_tokens","4096"));
        assertThat(new AiAssistantRepository(new JdbcTemplate(source)).defaultMaxTokens("PROFILE")).isEqualTo(4096);
    }
    @Test void unknownModelsDoNotReceiveAnUnsupportedHundredThousandTokenOverride() {
        assertThat(AiOutputTokens.defaultFor("oci","small-unknown-model")).isNull();
        assertThat(AiOutputTokens.defaultFor("oci","openai.gpt-5-mini-2025-08-07")).isEqualTo(100_000);
        assertThat(AiOutputTokens.defaultFor("other-provider","gpt-5-mini")).isNull();
    }
}
