package com.dbcompanion.common.config;

import com.dbcompanion.common.db.PoolSession;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/** Prevent logout from closing a connection pool underneath an in-flight request. */
@Configuration
public class DatabaseRequestLifecycle implements WebMvcConfigurer, HandlerInterceptor {
    private static final String LEASE = PoolSession.REQUEST_ATTRIBUTE;

    @Override public void addInterceptors(InterceptorRegistry registry) { registry.addInterceptor(this); }

    @Override public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        if (!(handler instanceof HandlerMethod) || request.getAttribute(LEASE) != null) return true;
        String path = request.getRequestURI();
        if (path.equals("/login") || path.equals("/language") || path.equals("/i18n/messages.js") || path.equals("/error")) return true;
        try {
            var http = request.getSession(false);
            if (http == null || !(http.getAttribute(PoolSession.ATTRIBUTE) instanceof PoolSession pool)) return reject(response);
            if (pool.acquireRequest()) { request.setAttribute(LEASE, pool); return true; }
        } catch (IllegalStateException unavailable) {
            // The HTTP session was invalidated between lookup and acquisition.
            return reject(response);
        }
        return reject(response);
    }

    private boolean reject(HttpServletResponse response) {
        response.setStatus(401);
        response.setHeader("Cache-Control", "no-store");
        return false;
    }

    @Override public void afterCompletion(HttpServletRequest request, HttpServletResponse response, Object handler, Exception failure) {
        if (request.getAttribute(LEASE) instanceof PoolSession pool) {
            request.removeAttribute(LEASE);
            pool.releaseRequest();
        }
    }
}
