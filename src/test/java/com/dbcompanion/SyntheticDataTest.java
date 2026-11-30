package com.dbcompanion;

import com.dbcompanion.model.SyntheticData;
import com.dbcompanion.model.SyntheticData.*;
import com.dbcompanion.service.*;
import java.math.BigDecimal;
import java.util.*;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;
import static org.assertj.core.api.Assertions.*;

class SyntheticDataTest {
    Input recipe(){return new Input("주문 예제","유효 주문 수","취소 제외","2026-01-01","2026-01-02","TRY_",42L,List.of(
        new Table("PERSON",3,List.of(new Column("KIND",Kind.CHOICE,List.of("REAL","TEST"),null,null,null))),
        new Table("SALE",6,List.of(new Column("PERSON_ID",Kind.REFERENCE,null,null,null,"PERSON"),new Column("AMOUNT",Kind.DECIMAL,null,10L,50L,null),new Column("DAY",Kind.DATE,null,null,null,null)))));}
    @Test void dataIsReproducibleWithExplicitDatesChoicesAndForeignKeys(){
        var in=recipe();SyntheticData.validate(in);var table=in.tables().get(1);var rows=SyntheticData.rows(in,table);
        assertThat(rows).hasSize(6).isEqualTo(SyntheticData.rows(in,table));
        assertThat(rows.stream().map(r->r.get(1)).toList()).containsExactly(new BigDecimal("1"),new BigDecimal("2"),new BigDecimal("3"),new BigDecimal("1"),new BigDecimal("2"),new BigDecimal("3"));
        assertThat(rows.getFirst().get(3)).hasToString("2026-01-01");assertThat(rows.get(1).get(3)).hasToString("2026-01-02");
        assertThat(SyntheticData.createSql(in,table)).contains("REFERENCES \"TRY_PERSON\"(\"ID\")").doesNotContain("DROP","REPLACE");
        assertThat(SyntheticData.insertSql(in,table)).contains("VALUES (?,?,?,?)").doesNotContain("REAL","TEST");
    }
    @Test void invalidRecipesCannotBecomeDdl(){
        for(String name:List.of("A.B","A\";DROP TABLE X--","lower","A".repeat(31)))assertThatThrownBy(()->SyntheticData.identifier(name)).isInstanceOf(IllegalArgumentException.class);
        var in=recipe();
        for(var table:List.of(new Table("SALE",10001,in.tables().get(1).columns()),new Table("SALE",1,List.of(new Column("ID",Kind.INTEGER,null,1L,2L,null))),new Table("SALE",1,List.of(new Column("P",Kind.REFERENCE,null,null,null,"MISSING")))))assertThatThrownBy(()->SyntheticData.validate(new Input(in.scenario(),in.questions(),in.rules(),in.startDate(),in.endDate(),in.prefix(),in.seed(),List.of(table)))).isInstanceOf(IllegalArgumentException.class);
    }
    @Test void annotatedSpringToolSuppliesItsContractAndOnlyPreparesTheRecipe(){
        var json=new JsonMapper();var contract=SyntheticDataTools.contract();assertThat(contract.name()).isEqualTo("demo_data_prepare");
        assertThat(json.writeValueAsString(contract.inputSchema())).contains("recipe","scenario","tables","REFERENCE");
        var result=SyntheticDataTools.invoke(json.valueToTree(Map.of("recipe",recipe())),value->value);
        assertThat(result.path("databaseChanged").asBoolean()).isFalse();assertThat(result.path("action").asString()).isEqualTo("demo-data");
        assertThat(result.path("arguments").path("recipe").path("tables").size()).isEqualTo(2);
    }
}
