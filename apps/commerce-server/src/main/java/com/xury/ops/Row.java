package com.xury.ops;

import java.math.BigDecimal;
import java.sql.*;
import java.util.*;

class Row extends LinkedHashMap<String, Object> {
  static Row from(ResultSet rs, int i) throws SQLException {
    var row = new Row();
    var meta = rs.getMetaData();
    for (int j = 1; j <= meta.getColumnCount(); j++) {
      String name = meta.getColumnLabel(j);
      if (name.equals("tenant_id")) continue;
      var words = name.split("_");
      StringBuilder key = new StringBuilder(words[0]);
      for (int k = 1; k < words.length; k++)
        key.append(Character.toUpperCase(words[k].charAt(0))).append(words[k].substring(1));
      Object val = rs.getObject(j);
      row.put(key.toString(), convert(val));
    }
    return row;
  }

  static Object convert(Object val) {
    return switch (val) {
      case null -> null;
      case Timestamp t -> t.toInstant().toString();
      case java.sql.Date d -> d.toLocalDate().toString();
      case BigDecimal n -> n.toPlainString();
      default -> val;
    };
  }

  String id() {
    return (String) get("id");
  }

  String str(String key) {
    return (String) get(key);
  }

  BigDecimal decimal(String key) {
    return new BigDecimal(str(key));
  }

  int number(String key) {
    return ((Number) get(key)).intValue();
  }

  boolean is(String status) {
    return status.equals(get("status"));
  }
}
