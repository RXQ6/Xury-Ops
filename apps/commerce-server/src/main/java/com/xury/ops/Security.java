package com.xury.ops;

import java.security.Principal;
import java.util.Map;
import org.springframework.context.annotation.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.userdetails.*;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.*;

@Configuration
@RestController
class Security {
  @Bean
  BCryptPasswordEncoder encoder() {
    return new BCryptPasswordEncoder();
  }

  @Bean
  UserDetailsService accounts(JdbcTemplate db) {
    return id ->
        db
            .query(
                "select id,password_hash from account where active and id=?",
                (r, i) ->
                    User.withUsername(r.getString(1))
                        .password(r.getString(2))
                        .roles("USER")
                        .build(),
                id)
            .stream()
            .findFirst()
            .orElseThrow(() -> new UsernameNotFoundException("Invalid login"));
  }

  @Bean
  SecurityFilterChain chain(
      HttpSecurity http,
      org.springframework.data.redis.core.StringRedisTemplate redis,
      @org.springframework.beans.factory.annotation.Value("${xury.redis:false}") boolean shared)
      throws Exception {
    return http.addFilterBefore(
            new LoginLimit(shared ? redis : null),
            org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter
                .class)
        .authorizeHttpRequests(
            a ->
                a.requestMatchers(
                        "/actuator/health", "/api/v1/auth/session", "/actuator/prometheus")
                    .permitAll()
                    .anyRequest()
                    .authenticated())
        .requestCache(c -> c.disable())
        .formLogin(
            f ->
                f.loginProcessingUrl("/api/v1/auth/login")
                    .successHandler((req, res, user) -> res.setStatus(204))
                    .failureHandler((req, res, e) -> reject(res, 401, "INVALID_CREDENTIALS"))
                    .permitAll())
        .logout(
            l ->
                l.logoutUrl("/api/v1/auth/logout")
                    .logoutSuccessHandler((q, s, a) -> s.setStatus(204)))
        .exceptionHandling(
            e ->
                e.authenticationEntryPoint((q, s, x) -> reject(s, 401, "UNAUTHENTICATED"))
                    .accessDeniedHandler(
                        (q, s, x) ->
                            reject(
                                s,
                                403,
                                x instanceof org.springframework.security.web.csrf.CsrfException
                                    ? "CSRF_INVALID"
                                    : "FORBIDDEN")))
        .build();
  }

  private static final tools.jackson.databind.ObjectMapper JSON =
      new tools.jackson.databind.ObjectMapper();

  static void reject(jakarta.servlet.http.HttpServletResponse response, int status, String code)
      throws java.io.IOException {
    response.setStatus(status);
    response.setContentType("application/json;charset=UTF-8");
    response.getOutputStream().write(JSON.writeValueAsBytes(Failures.payload(code, status == 429)));
  }

  @GetMapping("/api/v1/auth/session")
  org.springframework.http.ResponseEntity<Map<String, String>> session(
      Principal user, CsrfToken csrf) {
    return org.springframework.http.ResponseEntity.ok()
        .header("Cache-Control", "no-store")
        .body(Map.of("user", user == null ? "" : user.getName(), "csrf", csrf.getToken()));
  }
}
