package com.xury.ops;

import static com.xury.ops.Problem.*;

import java.util.*;

record Catalog(Store db) {
  Row save(String table, String id, Input in, String role) {
    String fields =
        switch (table) {
          case "categories" -> "name description status";
          case "products" -> "name category price description status";
          case "skus" -> "name productId code price cost status";
          case "customers" -> "name contact status";
          case "promotions" -> "name funding discount start end status";
          case "ads" -> "name status";
          case "inspections" -> "name threshold status";
          default -> throw missing();
        };
    in.fields(fields + (id == null ? "" : " version"));
    if (id != null)
      in.version(db.one("select version from " + table + " where id=? for update", id));
    Map<String, Object> cols = new LinkedHashMap<>();
    for (String key : fields.split(" ")) {
      if (!in.data().containsKey(key)
          && (id != null
              || List.of("description", "contact", "cost", "status").contains(key)
              || key.equals("price") && table.equals("products"))) continue;
      switch (key) {
        case "cost" -> {
          allow(role.equals("admin"));
          cols.put(key, in.amount(key));
        }
        case "price", "discount" -> cols.put(key, in.amount(key));
        case "start", "end" -> cols.put(key + "s", in.date(key));
        case "threshold" -> cols.put(key, in.positive(key));
        case "category", "productId" -> {
          var fk = key.equals("category") ? "categories" : "products";
          db.one("select id from " + fk + " where id=?", in.text(key));
          cols.put(key.equals("category") ? key : "product_id", in.text(key));
        }
        case "status" -> {
          var status = in.text(key);
          require(
              Set.of("ACTIVE", "INACTIVE", "PAUSED").contains(status)
                  && !(table.equals("customers") && status.equals("PAUSED")),
              "INVALID_STATUS");
          cols.put(key, status);
        }
        default -> cols.put(key, in.text(key));
      }
    }
    require(!cols.isEmpty(), "EMPTY_EDIT");
    var args = new ArrayList<>(cols.values());
    if (id != null) {
      args.add(id);
      return db.one(
          "update "
              + table
              + " set "
              + String.join("=?,", cols.keySet())
              + "=?,version=version+1 where id=? returning *",
          args.toArray());
    }
    var result =
        db.one(
            "insert into "
                + table
                + "("
                + String.join(",", cols.keySet())
                + ") values ("
                + String.join(",", Collections.nCopies(args.size(), "?"))
                + ") returning *",
            args.toArray());
    if (table.equals("skus"))
      db.run(
          "insert into inventory(warehouse_id,sku_id) values((select id from warehouse),?)",
          result.id());
    return result;
  }

  Row upload(Input in) {
    in.fields("csv");
    String[] lines = in.text("csv").split("\\R", -1);
    require(
        lines.length >= 2 && lines.length <= 201 && lines[0].equals("skuId,onHand"),
        "CSV_HEADER_OR_SIZE");
    var expected = new TreeMap<String, Long>();
    var versions = new HashMap<String, Object>();
    for (int i = 1; i < lines.length; i++) {
      String[] pair = lines[i].split(",", -1);
      String error = "INVALID_ROW_" + (i + 1);
      require(pair.length == 2 && pair[1].matches("[0-9]{1,9}"), error);
      var rows = db.all("select id,version,reserved from inventory where sku_id=?", pair[0]);
      require(rows.size() == 1, error);
      var row = rows.getFirst();
      long target = Long.parseLong(pair[1]);
      require(
          target >= ((Number) row.get("reserved")).longValue()
              && expected.put(row.id(), target) == null,
          error);
      versions.put(row.id(), row.get("version"));
    }
    var batch =
        db.one("insert into imports(name,rows) values('库存盘点',?) returning *", expected.size());
    expected.forEach(
        (id, qty) -> {
          var old = db.one("select * from inventory where id=? for update", id);
          check(old.get("version").equals(versions.get(id)), "INVENTORY_CHANGED");
          long delta = qty - ((Number) old.get("onHand")).longValue();
          db.run("update inventory set on_hand=?,version=version+1 where id=?", qty, id);
          db.run(
              "insert into ledger(inventory_id,source_id,kind,on_hand_delta,reserved_delta)"
                  + " values(?,?,'IMPORT',?,0)",
              id,
              batch.id(),
              delta);
        });
    return batch;
  }
}
