package com.xury.ops;

import static com.xury.ops.Problem.*;

import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.*;
import java.util.function.Supplier;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

@Component
record Store(JdbcTemplate jdbc, ObjectMapper json) {
  Row one(String sql, Object... args) {
    return jdbc.queryForObject(sql, Row::from, args);
  }

  List<Row> all(String sql, Object... args) {
    return jdbc.query(sql, Row::from, args);
  }

  int run(String sql, Object... args) {
    return jdbc.update(sql, args);
  }

  String scalar(String sql, Object... args) {
    return jdbc.queryForObject(sql, String.class, args);
  }

  void scope(String tenant, String shop, String actor) {
    one(
        "select set_config('app.tenant',?,true) t,set_config('app.shop',?,true)"
            + " s,set_config('app.actor',?,true) a",
        tenant,
        shop,
        actor);
  }

  String actor(Principal p) {
    return scalar("select id from account where id=? and active", p.getName());
  }

  Access enter(String shop, Principal p) {
    String actor = actor(p);
    var m =
        one(
            """
            select m.tenant_id as tenant,m.role,m.can_approve from shop_member m
            join tenant_member t using(tenant_id,user_id)
            where m.shop_id=? and m.user_id=? and m.active and not t.platform for share of m
            """,
            shop,
            actor);
    scope(m.str("tenant"), shop, actor);
    return new Access(m.str("role"), Boolean.TRUE.equals(m.get("canApprove")));
  }

  // A concurrent INSERT waits for the first transaction. Its committed result is then visible.
  Row once(String scope, String actor, String action, String key, Input body, Supplier<Row> work) {
    require(key != null && key.matches("[A-Za-z0-9_:.\\-]{1,128}"), "INVALID_IDEMPOTENCY_KEY");
    String digest = hash(json.writeValueAsString(canonical(body.data())));
    int added =
        run(
            """
            insert into operation(scope,actor,action,request_key,digest) values(?,?,?,?,?)
            on conflict do nothing
            """,
            scope,
            actor,
            action,
            key,
            digest);
    if (added == 0) {
      String stored =
          scalar(
              """
              select case when digest=? then result::text end from operation
              where scope=? and actor=? and action=? and request_key=?
              """,
              digest,
              scope,
              actor,
              action,
              key);
      check(stored != null, "IDEMPOTENCY_KEY_REUSED");
      return json.readValue(stored, Row.class);
    }
    var result = work.get();
    run(
        "update operation set result=?::jsonb where scope=? and actor=? and action=? and"
            + " request_key=?",
        json.writeValueAsString(result),
        scope,
        actor,
        action,
        key);
    run(
        "insert into audit(actor,action,target_id,request_key) values(?,?,?,?)",
        actor,
        action,
        result.id(),
        key);
    return result;
  }

  private static Object canonical(Object v) {
    if (v instanceof List<?> list) return list.stream().map(Store::canonical).toList();
    if (v instanceof Map<?, ?> map) {
      Map<String, Object> sorted = new TreeMap<>();
      map.forEach((k, x) -> sorted.put(k.toString(), canonical(x)));
      return sorted;
    }
    return v;
  }

  static String hash(String text) {
    try {
      return HexFormat.of()
          .formatHex(
              MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }
}
