package com.xury.ops;

import jakarta.servlet.*;
import jakarta.servlet.http.*;
import java.io.IOException;
import java.util.List;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.dao.DataAccessException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.web.filter.OncePerRequestFilter;

final class LoginLimit extends OncePerRequestFilter {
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
    return !"POST".equals(r.getMethod()) || !"/api/v1/auth/login".equals(r.getServletPath());
  }

  protected void doFilterInternal(
      HttpServletRequest req, HttpServletResponse res, FilterChain chain)
      throws ServletException, IOException {
    long minute = System.currentTimeMillis() / 60000;
    String key = "xury:login:" + minute + ":" + req.getRemoteAddr();
    if (allowed(key, minute)) chain.doFilter(req, res);
    else res.setStatus(429);
  }

  boolean allowed(String key, long minute) {
    if (redis != null) {
      try {
        return redis.execute(COUNT, List.of(key)) <= 60;
      } catch (DataAccessException ignored) {
        /* bounded per-process fallback */
      }
    }
    if (fallback.size() > 1024) {
      fallback.keySet().removeIf(k -> !k.startsWith("xury:login:" + minute + ":"));
      if (fallback.size() > 1024 && !fallback.containsKey(key)) return false;
    }
    return fallback.merge(key, 1, Integer::sum) <= 30;
  }
}
