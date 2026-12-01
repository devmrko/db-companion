package com.dbcompanion.common.config;

import java.time.ZoneId;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties("app.sql-history")
public record SqlHistoryTimeSettings(String timeZone,String dbTimeZone) {
    public SqlHistoryTimeSettings {
        timeZone=ZoneId.of(timeZone==null||timeZone.isBlank()?"Asia/Seoul":timeZone).getId();
        dbTimeZone=ZoneId.of(dbTimeZone==null||dbTimeZone.isBlank()?"UTC":dbTimeZone).getId();
    }
    public String selected(String zone){return ZoneId.of(zone==null||zone.isBlank()?timeZone:zone).getId();}
}
