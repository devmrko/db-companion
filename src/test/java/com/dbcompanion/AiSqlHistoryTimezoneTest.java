package com.dbcompanion;

import com.dbcompanion.model.AiSqlHistory.*;
import com.dbcompanion.model.SqlHistoryTimes;
import com.dbcompanion.common.config.SqlHistoryTimeSettings;
import com.dbcompanion.repository.AiSqlHistoryRepository;
import java.time.*;
import java.util.List;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.*;

class AiSqlHistoryTimezoneTest {
    Query query(Source source,String date,String zone){return new Query(source,LocalDate.parse(date),LocalDate.parse(date),"","","",1,Match.all,zone);}
    @Test void seoulDayFiltersThePreviousUtcEveningAndKeepsAnExclusiveNextMidnight(){
        assertThat(SqlHistoryTimes.bounds(query(Source.cache,"2026-01-01","Asia/Seoul"),"UTC")).containsExactly("2025-12-31 15:00:00","2026-01-01 15:00:00");
        assertThat(SqlHistoryTimes.bounds(query(Source.audit,"2026-01-01","Asia/Seoul"),"Asia/Seoul")).containsExactly("2025-12-31 15:00:00","2026-01-01 15:00:00");
        assertThat(SqlHistoryTimes.bounds(query(Source.cache,"2026-01-01","Asia/Seoul"),"Asia/Seoul")).containsExactly("2026-01-01 00:00:00","2026-01-02 00:00:00");
    }
    @Test void destinationDstDaysUseTwentyThreeAndTwentyFiveHoursRatherThanFixedOffsets(){
        assertThat(SqlHistoryTimes.bounds(query(Source.cache,"2026-03-08","America/New_York"),"UTC")).containsExactly("2026-03-08 05:00:00","2026-03-09 04:00:00");
        assertThat(SqlHistoryTimes.bounds(query(Source.cache,"2026-11-01","America/New_York"),"UTC")).containsExactly("2026-11-01 04:00:00","2026-11-02 05:00:00");
        assertThat(SqlHistoryTimes.bounds(query(Source.audit,"2026-01-01","Asia/Kathmandu"),"UTC")).containsExactly("2025-12-31 18:15:00","2026-01-01 18:15:00");
    }
    @Test void awrPreservesOriginalTimestampOffsetsAndBindsExplicitUtcInstants(){
        var q=query(Source.awr,"2026-01-01","Asia/Seoul");
        assertThat(SqlHistoryTimes.bounds(q,"America/New_York")).containsExactly("2025-12-31 15:00:00 +00:00","2026-01-01 15:00:00 +00:00");
        var sql=AiSqlHistoryRepository.listStatement(q,"").sql();
        assertThat(sql).contains("TO_TIMESTAMP_TZ(?, 'YYYY-MM-DD HH24:MI:SS TZH:TZM')","DISPLAY_START","DISPLAY_END","TZH:TZM");
        assertThat(SqlHistoryTimes.offset("2026-01-01T00:30:00+09:00","UTC")).isEqualTo("2025-12-31 15:30:00 +00:00");
    }
    @Test void displayedTimesChangeWithoutChangingKeysRawItemTimeOrDetailFields(){
        String raw="2026-01-01 00:00:00";var keys=List.of("id","1","3","address","2026-01-01/00:00:00");
        var item=new Item("record",raw,"sql","APP","SELECT","1","text",keys,SqlHistoryTimes.local(raw,"UTC","Asia/Seoul"));
        assertThat(item.time()).isEqualTo(raw);assertThat(item.keys()).isEqualTo(keys);assertThat(item.displayTime()).isEqualTo("2026-01-01 09:00:00 +09:00");
        var fields=List.of(new Field("FIRST_LOAD_TIME",keys.getLast()),new Field("LAST_ACTIVE_TIME",raw));
        assertThat(SqlHistoryTimes.detail(fields,Source.cache,"UTC","Asia/Seoul")).containsEntry("FIRST_LOAD_TIME","2026-01-01 09:00:00 +09:00");
        assertThat(fields.getFirst().value()).isEqualTo(keys.getLast());
        assertThat(SqlHistoryTimes.detail(List.of(new Field("EVENT_TIMESTAMP_UTC",raw+".123456")),Source.audit,"Asia/Seoul","Asia/Seoul")).containsEntry("EVENT_TIMESTAMP_UTC","2026-01-01 09:00:00 +09:00");
    }
    @Test void configDefaultsAndLegacyConstructorsAreExplicitAndInvalidZonesAreRejected(){
        var settings=new SqlHistoryTimeSettings(null,null);assertThat(settings.timeZone()).isEqualTo("Asia/Seoul");assertThat(settings.dbTimeZone()).isEqualTo("UTC");assertThat(settings.selected("UTC")).isEqualTo("UTC");
        var legacy=Query.parse("cache","","","","","","1",LocalDate.of(2026,1,1));assertThat(legacy.timeZone()).isEqualTo("UTC");
        assertThat(query(Source.cache,"2026-01-01","UTC")).isNotEqualTo(query(Source.cache,"2026-01-01","Asia/Seoul"));
        assertThatThrownBy(()->query(Source.cache,"2026-01-01","not/a-zone")).isInstanceOf(DateTimeException.class);
        var instant=Instant.parse("2026-01-01T20:00:00Z");assertThat(LocalDate.ofInstant(instant,ZoneId.of(settings.timeZone()))).isEqualTo(LocalDate.of(2026,1,2));
    }
    @Test void convertedBoundsStayBoundAndDoNotChangeSourceQualification(){
        for(var source:Source.values()){
            var statement=AiSqlHistoryRepository.listStatement(query(source,"2026-01-01","Asia/Seoul"),"AUDSYS.UNIFIED_AUDIT_TRAIL",true,"UTC");
            assertThat(statement.sql()).doesNotContain("Asia/Seoul","2025-12-31");
            assertThat(statement.sql().chars().filter(c->c=='?').count()).isEqualTo(statement.args().size());
            if(source==Source.cache)assertThat(statement.sql()).contains("\"ADMIN\".\"DBC_OWN_SQL_CACHE\"");
        }
    }
}
