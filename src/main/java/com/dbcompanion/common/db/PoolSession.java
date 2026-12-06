package com.dbcompanion.common.db;

import com.zaxxer.hikari.HikariDataSource;
import com.dbcompanion.model.DatabaseSession;
import jakarta.servlet.http.HttpSessionBindingEvent;
import jakarta.servlet.http.HttpSessionBindingListener;
import jakarta.servlet.http.HttpServletRequest;

public final class PoolSession implements AutoCloseable, HttpSessionBindingListener {
    public static final String ATTRIBUTE = "databaseSession";
    public static final String REQUEST_ATTRIBUTE = PoolSession.class.getName() + ".request";

    /** Resolve the request's authorized connection even if logout invalidated its HTTP session. */
    public static PoolSession current(HttpServletRequest request) {
        if (request.getAttribute(REQUEST_ATTRIBUTE) instanceof PoolSession leased) return leased;
        try {
            var http = request.getSession(false);
            if (http != null && http.getAttribute(ATTRIBUTE) instanceof PoolSession pool && !pool.isClosed()) return pool;
        } catch (IllegalStateException invalidated) {
            return null;
        }
        return null;
    }
    private final HikariDataSource pool;
    private final String alias;
    private final String walletId;
    private final String walletName;
    private final Runnable onClose;
    private boolean closed;
    private boolean closeRequested;
    private int activeRequests;
    private DatabaseSession metadata;

    public PoolSession(HikariDataSource pool, String alias, Runnable onClose) {
        this(pool, alias, "", "", onClose);
    }

    public PoolSession(HikariDataSource pool, String alias, String walletId, String walletName, Runnable onClose) {
        this.pool = pool;
        this.alias = alias;
        this.walletId = walletId;
        this.walletName = walletName;
        this.onClose = onClose;
    }

    public String alias() { return alias; }
    public String walletId() { return walletId; }
    public String walletName() { return walletName; }

    public synchronized boolean isClosed() { return closed || closeRequested; }

    /** An already-authorized request retains its pool until that request completes. */
    public synchronized boolean acquireRequest() {
        if (closed || closeRequested) return false;
        activeRequests++;
        return true;
    }

    public synchronized void releaseRequest() {
        if (activeRequests <= 0) throw new IllegalStateException("Database request lease was not acquired");
        activeRequests--;
        if (activeRequests == 0 && closeRequested) closePool();
    }

    public synchronized void initialize(DatabaseSession metadata) {
        if (closed || this.metadata != null) throw new IllegalStateException("Database session already initialized or closed");
        this.metadata = java.util.Objects.requireNonNull(metadata);
    }

    public synchronized DatabaseSession metadata() {
        if (closed || metadata == null) throw new IllegalStateException("Database session not available");
        return metadata;
    }

    /** Null only during the initial login metadata query. */
    public synchronized String connectionSchema() {
        if (closed) throw new IllegalStateException("Database session closed");
        return metadata == null ? null : metadata.selectedSchema();
    }

    public synchronized HikariDataSource pool() {
        if (closed) throw new IllegalStateException("Database session closed");
        return pool;
    }

    @Override
    public synchronized void close() {
        closeRequested = true;
        if (activeRequests == 0) closePool();
    }

    private void closePool() {
        if (closed) return;
        closed = true;
        try { pool.close(); }
        finally { onClose.run(); }
    }

    @Override
    public void valueUnbound(HttpSessionBindingEvent event) { close(); }
}
