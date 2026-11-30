package com.dbcompanion;

import com.dbcompanion.common.db.AiLifecyclePolicy;
import com.dbcompanion.common.exception.MetadataEditException;
import java.util.List;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.*;

class AiLifecyclePolicyTest {
    @Test void usesOnlyBoundDedicatedLifecycleCalls(){
        for(String kind:List.of("PROFILE","TEAM","AGENT","TASK","TOOL"))for(String state:List.of("ENABLED","DISABLED")){
            String sql=AiLifecyclePolicy.sql("C##CLOUD$SERVICE",kind,state);
            assertThat(sql).contains((state.equals("ENABLED")?"ENABLE_":"DISABLE_")+kind)
                .contains(kind.toLowerCase(java.util.Locale.ROOT)+"_name => ?").doesNotContain("SET_ATTRIBUTE","EXECUTE IMMEDIATE","COMMIT");
            assertThat(sql.chars().filter(c->c=='?').count()).isEqualTo(1);
        }
        assertThatThrownBy(()->AiLifecyclePolicy.sql("SYS","TEAM);DROP X","ENABLED")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(()->AiLifecyclePolicy.sql("SYS","TEAM","enabled")).isInstanceOf(MetadataEditException.class);
    }
}
