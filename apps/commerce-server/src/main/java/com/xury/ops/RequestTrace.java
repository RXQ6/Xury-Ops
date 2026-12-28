package com.xury.ops;

import jakarta.servlet.*;
import jakarta.servlet.http.*;
import java.io.IOException;
import java.util.UUID;
import org.slf4j.MDC;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
@Order(Integer.MIN_VALUE + 10)
class RequestTrace extends OncePerRequestFilter {
  private static final java.util.regex.Pattern SAFE_ID =
      java.util.regex.Pattern.compile("[A-Za-z0-9._-]{1,64}");

  @Override
  protected void doFilterInternal(
      HttpServletRequest req, HttpServletResponse res, FilterChain chain)
      throws ServletException, IOException {
    String incoming = req.getHeader("X-Request-Id");
    String id =
        incoming != null && SAFE_ID.matcher(incoming).matches()
            ? incoming
            : UUID.randomUUID().toString();
    res.setHeader("X-Request-Id", id);
    try (var trace = MDC.putCloseable("requestId", id)) {
      chain.doFilter(req, res);
    }
  }
}
