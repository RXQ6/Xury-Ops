package com.xury.ops;

import static com.xury.ops.Problem.*;

import java.security.Principal;
import java.util.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/shops/{shop}")
@Transactional
class Browse {
  private final Store db;

  Browse(Store db) {
    this.db = db;
  }

  private static final Set<String> RESOURCES =
      Set.of(
          "categories",
          "products",
          "skus",
          "customers",
          "orders",
          "refunds",
          "inventory",
          "ledger",
          "imports",
          "purchase-tasks",
          "promotions",
          "ads",
          "ad-days",
          "audit",
          "notices",
          "approvals",
          "receipts",
          "members",
          "roles",
          "inspections");

  private static final String RETURNS =
      """
      (select f.id,f.version,f.status,f.quantity,f.saleable,f.received_at,l.sku_id,i.warehouse_id
       from refunds f join order_item l on l.id=f.item_id join inventory i on i.id=l.inventory_id)
      """;

  static Row mask(Access access, Row row) {
    if (!access.financial()) row.remove("cost");
    if (row.get("contact") != null) row.put("contact", "***");
    return row;
  }

  @GetMapping("/skus/{id}/prices")
  Object prices(
      Principal p,
      @PathVariable String shop,
      @PathVariable String id,
      @RequestParam(defaultValue = "1") int page,
      @RequestParam(defaultValue = "20") int pageSize) {
    var access = db.enter(shop, p);
    allow(access.reads("skus"));
    require(page > 0 && pageSize > 0 && pageSize <= 100, "BAD_PAGE");
    db.scalar("select id from skus where id=?", id);
    String columns =
        access.financial()
            ? "version,price,cost,recorded_at,source"
            : "version,price,recorded_at,source";
    var history =
        db.all(
            "select "
                + columns
                + " from sku_prices where sku_id=? order by version desc limit ? offset ?",
            id,
            pageSize,
            ((long) page - 1) * pageSize);
    return Map.of(
        "items",
        history,
        "page",
        page,
        "pageSize",
        pageSize,
        "total",
        db.one("select count(*) n from sku_prices where sku_id=?", id).get("n"));
  }

  @GetMapping({"/{resource}", "/{resource}/{id}"})
  Object read(
      Principal p,
      @PathVariable String shop,
      @PathVariable String resource,
      @PathVariable(required = false) String id,
      @RequestParam Map<String, String> params) {
    Access access = db.enter(shop, p);
    if (!RESOURCES.contains(resource)) throw missing();
    String t = resource.replace('-', '_');
    allow(access.reads(resource));
    boolean work = access.inventory() && t.equals("refunds");
    if (work)
      require(Set.of("page", "pageSize", "status").containsAll(params.keySet()), "INVALID_FILTER");
    String source =
        switch (t) {
          case "refunds" -> work ? RETURNS : t;
          case "approvals", "receipts" ->
              access.role().equals("admin")
                  ? t
                  : "(select * from " + t + " where kind='" + access.kind() + "')";
          case "members" ->
              "(select user_id as id,role,active,can_approve,version from shop_member where"
                  + " shop_id=scoped_shop())";
          case "roles" ->
              "(select unnest(array['admin','operator','finance','inventory','ads']) id)";
          case "customers" ->
              """
              (select c.*,coalesce((select sum(payable_amount) from orders where customer_id=c.id and paid_at is not null),0)
              -coalesce((select sum(rf.amount) from refunds rf join orders o on o.id=rf.order_id where o.customer_id=c.id),0) amount,
              (select count(*) from orders where customer_id=c.id and paid_at is not null) orders from customers c)
              """;
          default -> t;
        };
    if (id != null) {
      var item = mask(access, db.one("select * from " + source + " r where id=?", id));
      if (t.equals("orders")) {
        item.put(
            "items",
            db
                .all(
                    "select *,case when ? then quantity-refunded else 0 end fulfillable from"
                        + " order_item where order_id=? order by id",
                    item.is("PAID"),
                    id)
                .stream()
                .map(r -> mask(access, r))
                .toList());
        item.put(
            "refunds",
            db.all(
                "select id,item_id,status,quantity,amount,saleable,received_at from refunds where"
                    + " order_id=? order by id",
                id));
      }
      return item;
    }
    int page = Integer.parseInt(params.getOrDefault("page", "1"));
    int size = Integer.parseInt(params.getOrDefault("pageSize", "20"));
    require(page > 0 && size > 0 && size <= 100, "BAD_PAGE");
    var args = new ArrayList<Object>();
    var sql = new StringBuilder(" from " + source + " r where true");
    for (var entry : params.entrySet()) {
      String value = entry.getValue();
      if (value.isBlank()) continue;
      switch (entry.getKey()) {
        case "page", "pageSize" -> {
          continue;
        }
        case "q" ->
            sql.append(
                " and strpos(lower(r.id||' '||coalesce(to_jsonb(r)->>'name','')),lower(?))>0");
        default -> {
          var column =
              switch (entry.getKey()) {
                case "status" -> "status";
                case "skuId" -> "sku_id";
                case "orderId" -> "order_id";
                case "customerId" -> "customer_id";
                case "inventoryId" -> "inventory_id";
                case "productId" -> "product_id";
                case "campaignId" -> "campaign_id";
                case "warehouse" -> "warehouse_id";
                default -> throw new Problem(422, "INVALID_FILTER");
              };
          if (column.equals("sku_id") && t.equals("orders"))
            sql.append(
                " and exists(select from order_item l where l.order_id=r.id and l.sku_id=?)");
          else {
            var valid =
                switch (column) {
                  case "status" ->
                      Set.of(
                          "orders",
                          "refunds",
                          "categories",
                          "skus",
                          "products",
                          "customers",
                          "ads",
                          "promotions",
                          "purchase_tasks",
                          "approvals",
                          "inspections");
                  case "sku_id", "warehouse_id" -> Set.of("inventory");
                  case "order_id" -> Set.of("ledger", "refunds");
                  case "inventory_id" -> Set.of("ledger", "purchase_tasks");
                  case "customer_id" -> Set.of("orders");
                  case "product_id" -> Set.of("skus");
                  case "campaign_id" -> Set.of("ad_days");
                  default -> Set.of();
                };
            require(valid.contains(t), "INVALID_FILTER");
            sql.append(" and r.").append(column).append("=?");
          }
        }
      }
      args.add(value);
    }
    long total =
        t.equals("orders") && args.isEmpty()
            ? db.jdbc().queryForObject("select coalesce(sum(n),0) from order_counts", Long.class)
            : db.jdbc().queryForObject("select count(*)" + sql, Long.class, args.toArray());
    args.add(size);
    args.add(((long) page - 1) * size);
    var items = db.all("select *" + sql + " order by id desc limit ? offset ?", args.toArray());
    items.forEach(row -> mask(access, row));
    return Map.of("items", items, "total", total, "page", page, "pageSize", size);
  }
}
