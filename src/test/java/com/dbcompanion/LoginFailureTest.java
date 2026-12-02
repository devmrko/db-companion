package com.dbcompanion;

import com.dbcompanion.common.db.LoginFailure;
import java.sql.SQLException;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.assertThat;

class LoginFailureTest {
    @Test void nestedDriverErrorsSelectSpecificRecoveryWithoutExposingSubmittedValues(){
        for(var entry:java.util.Map.of(1017,"비밀번호",28000,"잠겨",28001,"만료",1045,"CREATE SESSION",18730,"시간",12514,"서비스").entrySet()){
            var wrapper=new SQLException("pool private-user private-password jdbc:private", "08006",0,
                    new SQLException("private server detail","72000",entry.getKey()));
            assertThat(LoginFailure.message(wrapper)).contains(entry.getValue(),"ORA-").doesNotContain("private");
        }
        assertThat(LoginFailure.message(new IllegalStateException("private-secret"))).doesNotContain("private-secret");
    }
}
