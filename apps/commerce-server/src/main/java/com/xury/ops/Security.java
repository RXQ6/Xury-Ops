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
                    .failureHandler((req, res, e) -> res.setStatus(401))
                    .permitAll())
        .logout(
            l ->
                l.logoutUrl("/api/v1/auth/logout")
                    .logoutSuccessHandler((q, s, a) -> s.setStatus(204)))
        .exceptionHandling(e -> e.authenticationEntryPoint((q, s, x) -> s.setStatus(401)))
        .build();
  }

  @GetMapping("/api/v1/auth/session")
  Map<String, String> session(Principal user, CsrfToken csrf) {
    return Map.of("user", user == null ? "" : user.getName(), "csrf", csrf.getToken());
  }
}
