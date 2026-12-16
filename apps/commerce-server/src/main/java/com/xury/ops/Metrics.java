package com.xury.ops;

import static com.xury.ops.Problem.*;

import java.math.*;
import java.security.Principal;
import java.time.LocalDate;
import java.util.*;
import org.springframework.transaction.annotation.*;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/shops/{shop}/metrics")
@Transactional(isolation = Isolation.REPEATABLE_READ)
class Metrics {
  private final Store db;
  private final RiskMapper risks;

  Metrics(Store db, RiskMapper risks) {
    this.db = db;
    this.risks = risks;
  }

  @GetMapping("/{metric}")
  Object query(
      Principal p,
      @PathVariable String shop,
      @PathVariable String metric,
      @RequestParam(defaultValue = "week") String window,
      @RequestParam(required = false) Integer leadDays,
      @RequestParam(defaultValue = "0") int safetyDays,
      @RequestParam(required = false) LocalDate asOf) {
    Access access = db.enter(shop, p);
    if (!Set.of("ads", "inventory-risk", "sales").contains(metric)) throw missing();
    allow(access.reads(metric));
    var zone = db.scalar("select timezone from shop where id=?", shop);
    int days =
        switch (window) {
          case "week" -> 7;
          case "fortnight" -> 14;
          default -> throw new Problem(422, "BAD_WINDOW");
        };
    var end = (asOf == null ? LocalDate.now(java.time.ZoneId.of(zone)) : asOf).plusDays(1);
    var start = end.minusDays(days);
    if (metric.equals("inventory-risk")) {
      require(asOf == null && window.equals("week"), "LIVE_ONLY");
      require(
          (leadDays == null || leadDays > 0 && leadDays <= 365)
              && safetyDays >= 0
              && safetyDays <= 365,
          "INVALID_HORIZON");
      var today = end.minusDays(1);
      return risks.current(today, leadDays == null ? null : today.plusDays(leadDays)).stream()
          .map(r -> r.advise(leadDays, safetyDays))
          .toList();
    }
    if (metric.equals("ads")) {
      return db.one(
          """
          select sum(spend) spend,sum(revenue) attributed_revenue,
          round(sum(revenue)/nullif(sum(spend),0),6) roas,
          round(sum(clicks)/nullif(sum(impressions),0),6) ctr,
          round(sum(conversions)/nullif(sum(clicks),0),6) cvr,count(*) samples
          from ad_days where business_date>=? and business_date<?
          """,
          start,
          end);
    }
    // The dirty check and the result use the same REPEATABLE READ snapshot.
    boolean dirty =
        Boolean.TRUE.equals(
            db.jdbc().queryForObject("select exists(select from sales_dirty)", Boolean.class));
    String facts =
        dirty ? "select * from sales_truth(?,?)" : "select * from sales_day where d>=? and d<?";
    var daily =
        db.all(
            """
            with facts as (%s)
            select day::date as date,coalesce(gmv,0) gmv,coalesce(revenue,0) revenue,
                case when d is null then 0 else cost end cost,
                coalesce(spend,0) spend, coalesce(expense,0) expense
            from generate_series(?::timestamp,?::timestamp-interval '1 day',interval '1 day') as day
            left join facts on d=day::date order by day
            """
                .formatted(facts),
            start.minusDays(days),
            end,
            start.minusDays(days),
            end);
    boolean financial = access.financial();
    var previous = period(daily.subList(0, days), financial);
    var current = period(daily.subList(days, days * 2), financial);
    String integrity =
        !financial
            ? "RESTRICTED"
            : (current.get("cost") == null || previous.get("cost") == null)
                ? "MISSING_COST"
                : "COMPLETE";
    Row output = new Row();
    output.put("asOf", end.minusDays(1).toString());
    output.put("timezone", zone);
    output.put("currency", "CNY");
    output.put("metricVersion", "1");
    output.put("interval", Map.of("start", start, "endExclusive", end));
    output.put("comparison", Map.of("start", start.minusDays(days), "endExclusive", start));
    output.put("integrity", integrity);
    output.put("current", current);
    output.put("previous", previous);
    output.put("daily", daily);
    // Hash only the caller's visible series. Live operations and the read time are independent.
    output.put(
        "dataVersion",
        Store.hash(db.json().writeValueAsString(List.of(shop, zone, "1", integrity, daily))));
    var live =
        db.one(
            "select count(*) pending, transaction_timestamp() sampled_at from orders where"
                + " status='PENDING_PAYMENT'");
    output.put("dataAsOf", live.get("sampledAt"));
    output.put("operations", live);
    return output;
  }

  static Row period(List<Row> rows, boolean financial) {
    var total = new Row();
    for (String field : List.of("gmv", "revenue", "cost", "spend", "expense")) {
      var sum = BigDecimal.ZERO;
      for (Row row : rows) {
        if (row.get(field) == null) {
          sum = null;
          break;
        }
        sum = sum.add(row.decimal(field));
      }
      total.put(field, sum == null ? null : sum.toPlainString());
    }
    rows.forEach(row -> profit(row, financial));
    profit(total, financial);
    return total;
  }

  private static void profit(Row r, boolean financial) {
    if (!financial) r.put("cost", null);
    if (r.get("cost") == null) {
      r.put("profit", null);
      r.put("margin", null);
      r.put("reason", financial ? "MISSING_COST" : "RESTRICTED");
      return;
    }
    var revenue = r.decimal("revenue");
    var profit =
        revenue
            .subtract(r.decimal("cost"))
            .subtract(r.decimal("spend"))
            .subtract(r.decimal("expense"));
    r.put("profit", profit.toPlainString());
    var ratio = Money.ratio(profit, revenue);
    r.put("margin", ratio == null ? null : ratio.toPlainString());
    if (ratio == null) r.put("reason", "NONPOSITIVE_REVENUE");
  }
}
