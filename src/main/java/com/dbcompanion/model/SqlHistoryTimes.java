package com.dbcompanion.model;

import com.dbcompanion.model.AiSqlHistory.*;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeFormatterBuilder;
import java.time.temporal.ChronoField;
import java.util.*;

/** Convert display values and day boundaries only; cursor keys remain in source form. */
public final class SqlHistoryTimes {
    private SqlHistoryTimes() {}
    private static final DateTimeFormatter SQL=DateTimeFormatter.ofPattern("uuuu-MM-dd HH:mm:ss");
    private static final DateTimeFormatter OFFSET=DateTimeFormatter.ofPattern("uuuu-MM-dd HH:mm:ss xxx");
    private static final DateTimeFormatter LOCAL=new DateTimeFormatterBuilder().appendPattern("uuuu-MM-dd HH:mm:ss").optionalStart().appendFraction(ChronoField.NANO_OF_SECOND,0,9,true).optionalEnd().toFormatter();
    public static List<Object> bounds(Query q,String dbZone){
        var zone=ZoneId.of(q.timeZone());
        var from=q.from().atStartOfDay(zone);var to=q.to().plusDays(1).atStartOfDay(zone);
        var source=q.source()==Source.cache?ZoneId.of(dbZone):ZoneOffset.UTC;
        var formatter=q.source()==Source.awr?OFFSET:SQL;
        return List.of(formatter.format(from.withZoneSameInstant(source)),formatter.format(to.withZoneSameInstant(source)));
    }
    public static String local(String value,String sourceZone,String displayZone){
        if(value==null||value.isBlank())return value;
        return OFFSET.format(LocalDateTime.parse(value.replace('/',' '),LOCAL).atZone(ZoneId.of(sourceZone)).withZoneSameInstant(ZoneId.of(displayZone)));
    }
    public static String offset(String value,String displayZone){
        if(value==null||value.isBlank())return value;
        return OFFSET.format(OffsetDateTime.parse(value).atZoneSameInstant(ZoneId.of(displayZone)));
    }
    public static Map<String,String> detail(List<Field> fields,Source source,String dbZone,String displayZone){
        var result=new LinkedHashMap<String,String>();
        for(var field:fields){
            if(source==Source.cache&&List.of("FIRST_LOAD_TIME","LAST_ACTIVE_TIME").contains(field.name())&&field.value()!=null)
                result.put(field.name(),local(field.value(),dbZone,displayZone));
            if(source==Source.audit&&"EVENT_TIMESTAMP_UTC".equals(field.name())&&field.value()!=null)
                result.put(field.name(),local(field.value(),"UTC",displayZone));
        }
        return Map.copyOf(result);
    }
}
