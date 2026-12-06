package com.dbcompanion;

import com.dbcompanion.common.config.DatabaseRequestLifecycle;
import com.dbcompanion.common.db.PoolSession;
import com.zaxxer.hikari.HikariDataSource;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.web.method.HandlerMethod;
import static org.assertj.core.api.Assertions.*;

class DatabaseRequestLifecycleTest {
    public void endpoint() {}
    private HandlerMethod handler() throws Exception { return new HandlerMethod(this,getClass().getMethod("endpoint")); }

    @Test void logoutRejectsNewRequestsButPreservesAlreadyAuthorizedWork() throws Exception {
        var closes = new AtomicInteger();
        var pool = new HikariDataSource();
        var session = new PoolSession(pool,"synthetic",closes::incrementAndGet);
        session.initialize(new com.dbcompanion.model.DatabaseSession(new com.dbcompanion.model.DatabaseInfo("QC","QC","LOW","SYNTHETIC"),List.of("QC")));
        var request = new MockHttpServletRequest("GET","/tables");
        request.getSession().setAttribute(PoolSession.ATTRIBUTE,session);
        var lifecycle = new DatabaseRequestLifecycle();
        assertThat(lifecycle.preHandle(request,new MockHttpServletResponse(),handler())).isTrue();
        request.getSession().invalidate();
        assertThat(session.isClosed()).isTrue();
        assertThat(session.acquireRequest()).isFalse();
        assertThat(pool.isClosed()).isFalse();
        assertThat(PoolSession.current(request)).isSameAs(session);
        assertThat(session.metadata().info().username()).isEqualTo("QC");
        var database = new com.dbcompanion.service.DatabaseService(null,new com.dbcompanion.common.db.SessionDataSource(),null,null,null) {
            @Override public Dashboard dashboard(PoolSession current) {
                return new Dashboard(current.metadata().info(),List.of("QC"),"QC");
            }
        };
        var dashboard = new com.dbcompanion.controller.LoginController(database,null,null,null);
        assertThat(dashboard.dashboard(request,new org.springframework.ui.ExtendedModelMap())).isEqualTo("dashboard");
        var rejected = new MockHttpServletResponse();
        var next = new MockHttpServletRequest("GET","/tables");
        next.getSession().setAttribute(PoolSession.ATTRIBUTE,session);
        assertThat(lifecycle.preHandle(next,rejected,handler())).isFalse();
        assertThat(rejected.getStatus()).isEqualTo(401);
        lifecycle.afterCompletion(request,new MockHttpServletResponse(),handler(),new IllegalStateException("synthetic client disconnect"));
        assertThat(pool.isClosed()).isTrue();
        session.close();
        assertThat(closes.get()).isEqualTo(1);
    }

    @Test void repeatedDispatchDoesNotLeakLeasesAndLoginDoesNotAcquireAnOldPool() throws Exception {
        var pool = new HikariDataSource();
        var session = new PoolSession(pool,"synthetic",()->{});
        var request = new MockHttpServletRequest("GET","/tables");
        request.getSession().setAttribute(PoolSession.ATTRIBUTE,session);
        var lifecycle = new DatabaseRequestLifecycle();
        assertThat(lifecycle.preHandle(request,new MockHttpServletResponse(),handler())).isTrue();
        assertThat(lifecycle.preHandle(request,new MockHttpServletResponse(),handler())).isTrue();
        session.close();
        lifecycle.afterCompletion(request,new MockHttpServletResponse(),handler(),null);
        assertThat(pool.isClosed()).isTrue();
        var login = new MockHttpServletRequest("GET","/login");
        login.getSession().setAttribute(PoolSession.ATTRIBUTE,session);
        assertThat(lifecycle.preHandle(login,new MockHttpServletResponse(),handler())).isTrue();
    }

    @Test void anAuthenticatedRequestWhoseSessionWasAlreadyInvalidatedNeverEntersItsController() throws Exception {
        var response = new MockHttpServletResponse();
        assertThat(new DatabaseRequestLifecycle().preHandle(new MockHttpServletRequest("GET","/tables/profiles"),response,handler())).isFalse();
        assertThat(response.getStatus()).isEqualTo(401);
    }
}
