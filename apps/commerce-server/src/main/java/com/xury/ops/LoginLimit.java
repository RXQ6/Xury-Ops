package com.xury.ops;

import jakarta.servlet.*;
import jakarta.servlet.http.*;
import java.io.IOException;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.dao.DataAccessException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.web.filter.OncePerRequestFilter;

final class LoginLimit extends OncePerRequestFilter {
  private static final int MAX_FALLBACK_KEYS = 4096;
  private final StringRedisTemplate redis;
  private final ConcurrentHashMap<String, Integer> fallback = new ConcurrentHashMap<>();
  private static final DefaultRedisScript<Long> COUNT =
      new DefaultRedisScript<>(
          """
          local n=redis.call('INCR',KEYS[1])
          if n==1 then redis.call('EXPIRE',KEYS[1],125) end
          return n
          """,
          Long.class);

  LoginLimit(StringRedisTemplate redis) {
    this.redis = redis;
  }

  protected boolean shouldNotFilter(HttpServletRequest r) {
    boolean login = "POST".equals(r.getMethod()) && "/api/v1/auth/login".equals(r.getServletPath());
    boolean session =
        "GET".equals(r.getMethod())
            && "/api/v1/auth/session".equals(r.getServletPath())
            && r.getSession(false) == null;
    return !login && !session;
  }

  protected void doFilterInternal(
      HttpServletRequest req, HttpServletResponse res, FilterChain chain)
      throws ServletException, IOException {
    long minute = System.currentTimeMillis() / 60000;
    String ip = req.getRemoteAddr();
    boolean allowed;
    if ("/api/v1/auth/session".equals(req.getServletPath())) {
      allowed = allowed("xury:session:" + minute + ":" + ip, minute, 300, 300);
    } else {
      allowed = allowed("xury:login:" + minute + ":" + ip, minute, 60, 30);
      String username = req.getParameter("username");
      if (allowed && username != null && !username.isBlank()) {
        String digest = Store.hash(username.strip().toLowerCase(Locale.ROOT)).substring(0, 24);
        allowed = allowed("xury:login-user:" + minute + ":" + digest, minute, 20, 15);
      }
    }
    if (allowed) chain.doFilter(req, res);
    else {
      res.setHeader(
          "Retry-After",
          Long.toString(Math.max(1, (minute + 1) * 60 - System.currentTimeMillis() / 1000)));
      Security.reject(res, 429, "RATE_LIMITED");
    }
  }

  boolean allowed(String key, long minute) {
    return allowed(key, minute, 60, 30);
  }

  boolean allowed(String key, long minute, int redisLimit, int localLimit) {
    if (redis != null) {
      try {
        Long count = redis.execute(COUNT, List.of(key));
        if (count != null) return count <= redisLimit;
      } catch (DataAccessException ignored) {
        /* bounded per-process fallback */
      }
    }
    if (fallback.size() > MAX_FALLBACK_KEYS) {
      String currentTag = ":" + minute + ":";
      fallback.keySet().removeIf(k -> !k.contains(currentTag));
      if (fallback.size() > MAX_FALLBACK_KEYS && !fallback.containsKey(key)) return false;
    }
    return fallback.merge(key, 1, Integer::sum) <= localLimit;
  }
}
