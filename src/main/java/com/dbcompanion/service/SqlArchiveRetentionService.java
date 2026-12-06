package com.dbcompanion.service;

import com.dbcompanion.common.db.AppRecordSql;
import com.dbcompanion.common.db.PoolSession;
import com.dbcompanion.common.db.SessionDataSource;
import com.dbcompanion.repository.AppRecordRepository;
import com.dbcompanion.repository.SqlCacheArchiveRepository;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;
import java.util.function.Function;

@Service
public class SqlArchiveRetentionService {
    private static final String POLICY_ID = "0d446860-738a-40b1-ad44-b95926a77073";
    private static final String TYPE = "SQL_ARCHIVE_RETENTION";
    private static final String ARCHIVE = SqlCacheArchiveRepository.TABLE;
    private final AppRecordRepository records;
    private final SqlCacheArchiveRepository archive;
    private final SessionDataSource source;
    private final JdbcTemplate jdbc;
    private final TransactionTemplate transaction;

    public SqlArchiveRetentionService(AppRecordRepository records, SqlCacheArchiveRepository archive, SessionDataSource source) {
        this.records = records;
        this.archive = archive;
        this.source = source;
        this.jdbc = new JdbcTemplate(source);
        this.jdbc.setQueryTimeout(20);
        this.transaction = new TransactionTemplate(new DataSourceTransactionManager(source));
        this.transaction.setTimeout(25);
    }
    public record Policy(int days, boolean needsStorage) {}
    public record Candidate(String key, OffsetDateTime lastSeen) {}
    public record Preview(String token, String owner, int days, OffsetDateTime cutoff, Instant expires, List<Candidate> rows) {}
    private <T> T bound(PoolSession session, Function<String,T> work) {
        synchronized (session) {
            String owner = session.metadata().info().username();
            source.bind(session.pool(), owner);
            try {
                if (!"READY".equals(archive.tableState())) throw new IllegalArgumentException("Archive table unavailable");
                return work.apply(owner);
            } finally { source.clear(); }
        }
    }
    private int days(String owner, boolean lock) {
        String sql = "SELECT JSON_VALUE(PAYLOAD,'$.days' RETURNING NUMBER ERROR ON ERROR) FROM "
                + AppRecordSql.table(owner) + " WHERE RECORD_ID=? AND RECORD_TYPE=? AND STATE='SUCCEEDED'";
        List<Integer> values = jdbc.queryForList(sql + (lock ? " FOR UPDATE" : ""), Integer.class, POLICY_ID, TYPE);
        return values.isEmpty() ? 0 : validateDays(values.getFirst());
    }
    static int validateDays(int value) {
        if (value < 1 || value > 3650) throw new IllegalArgumentException("Invalid retention period");
        return value;
    }
    public Policy status(PoolSession session) {
        return bound(session, owner -> {
            String state = records.status(owner,owner);
            if ("MISSING".equals(state)) return new Policy(0,true);
            if (!"READY".equals(state)) throw new IllegalArgumentException("Policy storage conflict");
            return new Policy(days(owner,false),false);
        });
    }
    public Policy save(PoolSession session, int expected, int requested) {
        validateDays(requested);
        return bound(session, owner -> {
            records.install(owner,owner);
            return transaction.execute(tx -> {
                int before = days(owner,true);
                if (before != expected) throw new IllegalArgumentException("Policy changed");
                String json = "{\"days\":" + requested + "}";
                String table = AppRecordSql.table(owner);
                if (before == 0) {
                    jdbc.update("INSERT INTO " + table + " (RECORD_ID, RECORD_TYPE, STATE, PAYLOAD) VALUES (?,?,'SUCCEEDED',?)",POLICY_ID, TYPE, json);
                } else {
                    jdbc.update("UPDATE " + table + " SET PAYLOAD=?, UPDATED_AT=SYSTIMESTAMP WHERE RECORD_ID=? AND RECORD_TYPE=?",json,POLICY_ID,TYPE);
                }
                return new Policy(days(owner,false),false);
            });
        });
    }
    public Preview preview(PoolSession session) {
        return bound(session, owner -> {
            records.require(owner,owner);
            int period = validateDays(days(owner,false));
            Instant now = Instant.now();
            OffsetDateTime cutoff = now.minus(period,ChronoUnit.DAYS).atOffset(ZoneOffset.UTC);
            List<Candidate> rows = jdbc.query("SELECT CURSOR_KEY,LAST_SEEN FROM " + ARCHIVE
                    + " WHERE LAST_SEEN < ? ORDER BY LAST_SEEN,CURSOR_KEY FETCH FIRST 100 ROWS ONLY",
                    (rs,n) -> new Candidate(rs.getString(1),rs.getObject(2,OffsetDateTime.class)),cutoff);
            return new Preview(UUID.randomUUID().toString(),owner,period,cutoff,now.plusSeconds(300),List.copyOf(rows));
        });
    }
    public int purge(PoolSession session, Preview plan) {
        return bound(session, owner -> transaction.execute(tx -> {
            if (!owner.equals(plan.owner()) || !Instant.now().isBefore(plan.expires()) || days(owner,true)!=plan.days())
                throw new IllegalArgumentException("Expired preview or changed policy");
            for (Candidate row : plan.rows()) {
                int changed = jdbc.update("DELETE FROM " + ARCHIVE + " WHERE CURSOR_KEY=? AND LAST_SEEN=? AND LAST_SEEN<?",
                        row.key(),row.lastSeen(),plan.cutoff());
                if (changed != 1) throw new IllegalArgumentException("Reviewed rows changed");
            }
            return plan.rows().size();
        }));
    }
}
