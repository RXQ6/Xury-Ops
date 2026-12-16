package com.xury.ops;

import static com.xury.ops.Problem.*;

import java.math.*;
import java.util.*;

record Trade(Store db) {
  record Line(Row sku, int quantity, BigDecimal price) {}

  static int combine(int prior, int extra) {
    require(prior > 0 && extra > 0 && prior <= 1_000_000_000 - extra, "INVALID_quantity");
    return prior + extra;
  }

  Row place(Input in) {
    in.fields("customerId items promotionId");
    String customer = in.text("customerId");
    check(
        db.scalar("select status from customers where id=? for share", customer).equals("ACTIVE"),
        "CUSTOMER_INACTIVE");
    var raw = in.data().get("items");
    require(
        raw instanceof List<?> items && !items.isEmpty() && items.size() <= 100, "INVALID_ITEMS");
    var quantities = new HashMap<String, Integer>();
    for (Object entry : (List<?>) raw) {
      require(entry instanceof Map<?, ?>, "INVALID_ITEM");
      Input item = new Input(db.json().convertValue(entry, Row.class));
      item.fields("skuId quantity");
      quantities.merge(item.text("skuId"), item.positive("quantity"), Trade::combine);
    }
    var lines = new ArrayList<Line>();
    BigDecimal original = BigDecimal.ZERO;
    for (String sku : new TreeSet<>(quantities.keySet())) {
      Row row =
          db.one(
              """
              select s.*,i.id as stock,p.status product_status,c.status category_status from skus s join products p on p.id=s.product_id join categories c on c.id=p.category
              join inventory i on i.sku_id=s.id where s.id=?
              for share of s,p,c
              """,
              sku);
      check(
          row.is("ACTIVE")
              && "ACTIVE".equals(row.get("productStatus"))
              && "ACTIVE".equals(row.get("categoryStatus")),
          "SKU_UNAVAILABLE");
      int quantity = quantities.get(sku);
      BigDecimal amount = row.decimal("price").multiply(BigDecimal.valueOf(quantity));
      original = original.add(amount);
      lines.add(new Line(row, quantity, amount));
    }
    BigDecimal discount = BigDecimal.ZERO, merchant = BigDecimal.ZERO;
    var promo = in.optional("promotionId", null);
    if (promo != null) {
      Row promotion =
          db.one(
              """
              select * from promotions where id=? and status='ACTIVE' and
              (now() at time zone (select timezone from shop where id=scoped_shop()))::date between starts and ends
              for share
              """,
              promo);
      discount = promotion.decimal("discount").min(original);
      if ("MERCHANT".equals(promotion.get("funding"))) merchant = discount;
    }
    require(original.precision() - original.scale() <= 15, "AMOUNT_LIMIT");
    var order =
        db.one(
            """
            insert into orders(customer_id,expires_at,original_amount,payable_amount,discount_amount,merchant_discount,promotion_id)
            values(?,clock_timestamp()+interval '30 minutes',?,?,?,?,?) returning *
            """,
            customer,
            original,
            original.subtract(discount),
            discount,
            merchant,
            promo);
    lines.sort(Comparator.comparing(l -> l.sku.str("stock")));
    var sum = BigDecimal.ZERO;
    var assigned = BigDecimal.ZERO;
    var result = new ArrayList<Row>();
    for (Line line : lines) {
      var sku = line.sku;
      String stock = sku.str("stock");
      sum = sum.add(line.price);
      var cumulative =
          original.signum() == 0
              ? BigDecimal.ZERO
              : sum.multiply(discount).divide(original, 2, RoundingMode.HALF_UP);
      var net = line.price.subtract(cumulative.subtract(assigned));
      assigned = cumulative;
      var item =
          db.one(
              """
              insert into order_item(order_id,sku_id,inventory_id,name,code,quantity,price,cost,amount)
              values(?,?,?,?,?,?,?::numeric,?::numeric,?) returning id,sku_id,quantity,price as unit_price,amount
              """,
              order.id(),
              sku.id(),
              stock,
              sku.get("name"),
              sku.get("code"),
              line.quantity,
              sku.get("price"),
              sku.get("cost"),
              net);
      move(stock, order.id(), item.id(), "RESERVE", 0, line.quantity);
      result.add(item);
    }
    order.put("items", result);
    return order;
  }

  void move(String stock, String order, String source, String kind, int delta, int reserved) {
    int changed =
        db.run(
            """
            update inventory set on_hand=on_hand+?, reserved=reserved+?,version=version+1
            where id=? and reserved+?>=0 and on_hand+?>=reserved+?
            """,
            delta,
            reserved,
            stock,
            reserved,
            delta,
            reserved);
    check(changed == 1, "INVENTORY_INSUFFICIENT");
    db.run(
        """
        insert into ledger(inventory_id,order_id,source_id,kind,on_hand_delta,reserved_delta)
        values (?,?,?,?,?,?)
        """,
        stock,
        order,
        source,
        kind,
        delta,
        reserved);
  }

  Row action(String id, String action, Input in) {
    var order = db.one("select * from orders where id=? for update", id);
    in.version(order);
    if (action.equals("refund")) return refund(order, in);
    in.fields("version");
    if (action.equals("fulfill")) {
      check(
          order.is("PAID")
              && !db.all("select id from order_item where order_id=? and quantity>refunded", id)
                  .isEmpty(),
          "NOT_FULFILLABLE");
      return db.one(
          "update orders set status='FULFILLED',version=version+1 where id=? returning *", id);
    }
    if (!Set.of("pay", "cancel").contains(action)) throw missing();
    return settle(order, action.equals("pay") ? "PAID" : "CANCELLED");
  }

  Row settle(Row order, String next) {
    check(order.is("PENDING_PAYMENT"), "NOT_PENDING");
    boolean pay = next.equals("PAID");
    if (pay)
      check(
          !db.all("select 1 from orders where id=? and clock_timestamp()<expires_at", order.id())
              .isEmpty(),
          "EXPIRED");
    if (pay) db.run("insert into payment_event(order_id) values(?)", order.id());
    for (var line :
        db.all("select * from order_item where order_id=? order by inventory_id", order.id())) {
      int q = line.number("quantity");
      move(line.str("inventoryId"), order.id(), line.id(), next, pay ? -q : 0, -q);
    }
    return db.one(
        """
        update orders set status=?,paid_at=case when ? then clock_timestamp() end,version=version+1
        where id=? returning *
        """,
        next,
        pay,
        order.id());
  }

  private Row refund(Row order, Input in) {
    in.fields("version itemId quantity description");
    check(order.is("PAID") || order.is("FULFILLED"), "NOT_PAID");
    var rows =
        db.all("select * from order_item where order_id=? order by id for update", order.id());
    var line =
        rows.size() == 1 && !in.data().containsKey("itemId")
            ? rows.getFirst()
            : rows.stream()
                .filter(r -> r.id().equals(in.text("itemId")))
                .findFirst()
                .orElseThrow(Problem::missing);
    int q = in.positive("quantity"),
        count = line.number("quantity"),
        before = line.number("refunded");
    check(q <= count - before, "REFUND_LIMIT");
    BigDecimal amount = Money.slice(line.decimal("amount"), count, before, q);
    db.run("update order_item set refunded=refunded+? where id=?", q, line.id());
    db.run("update orders set version=version+1 where id=?", order.id());
    return db.one(
        """
        insert into refunds(order_id,item_id,quantity,amount,status,description)
        values(?,?,?,?,?,?) returning *
        """,
        order.id(),
        line.id(),
        q,
        amount,
        order.is("PAID") ? "WAREHOUSE_CHECK" : "AWAITING_RETURN",
        in.text("description"));
  }

  Row receive(String id, Input in) {
    in.fields("version condition saleable");
    var r = db.one("select * from refunds where id=? for update", id);
    check(!r.is("RECEIVED"), "ALREADY_RECEIVED");
    in.version(r);
    int count =
        switch (in.text("condition")) {
          case "SALEABLE" -> r.number("quantity");
          case "DAMAGED" -> 0;
          case "MIXED" -> in.positive("saleable");
          default -> throw new Problem(422, "INVALID_CONDITION");
        };
    require(count <= r.number("quantity"), "EXCESS_RECEIPT");
    String stock = db.scalar("select inventory_id from order_item where id=?", r.str("itemId"));
    if (count > 0) move(stock, r.str("orderId"), id, "RETURN", count, 0);
    return db.one(
        """
        update refunds set status='RECEIVED',received_at=clock_timestamp(),saleable=?,version=version+1
        where id=? returning *
        """,
        count,
        id);
  }
}
