package com.xury.ops;

import static com.xury.ops.Problem.*;

import java.math.BigDecimal;
import java.util.*;

record Input(Map<String, Object> data) {
  String text(String key) {
    String v = optional(key, null);
    require(v != null && !v.isBlank(), "REQUIRED_" + key);
    return v;
  }

  String optional(String key, String fallback) {
    var v = data.get(key);
    if (v == null) return fallback;
    require(
        v instanceof String
            && ((String) v).indexOf(0) < 0
            && ((String) v).length() <= ("csv".equals(key) ? 65536 : 512),
        "INVALID_" + key);
    return ((String) v).strip();
  }

  java.time.LocalDate date(String key) {
    try {
      return java.time.LocalDate.parse(text(key));
    } catch (java.time.DateTimeException e) {
      throw new Problem(422, "INVALID_DATE_" + key);
    }
  }

  int positive(String key) {
    int n = Integer.parseInt(String.valueOf(data.get(key)));
    require(n > 0 && n <= 1_000_000_000, "INVALID_" + key);
    return n;
  }

  BigDecimal amount(String key) {
    String raw = String.valueOf(data.get(key));
    require(
        raw.matches("[0-9]{1,12}([.][0-9]{1," + (key.equals("cost") ? 4 : 2) + "})?"),
        "INVALID_" + key);
    return new BigDecimal(raw);
  }

  void fields(String allowed) {
    require(Arrays.asList(allowed.split(" ")).containsAll(data.keySet()), "UNEXPECTED_FIELD");
  }

  void version(Row current) {
    check(
        String.valueOf(current.get("version")).equals(String.valueOf(data.get("version"))),
        "STALE_VERSION");
  }
}
