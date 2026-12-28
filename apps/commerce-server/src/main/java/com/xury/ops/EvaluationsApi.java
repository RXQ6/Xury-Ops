package com.xury.ops;

import static com.xury.ops.Problem.*;

import java.security.Principal;
import java.time.Instant;
import java.util.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/shops/{shop}/evaluations")
@Transactional(readOnly = true)
class EvaluationsApi {
  private final Store db;

  EvaluationsApi(Store db) {
    this.db = db;
  }

  private List<Row> compute(String shop) {
    String now = Instant.now().toString();
    long missingCosts = count("select count(*) from skus where cost is null");
    long dirtyRows = count("select count(*) from sales_dirty");
    long riskSkus = count("select count(*) from inventory_risk where coverage < 7");
    long exhaustedEvents =
        count(
            "select count(*) from payment_event where tenant_id=scoped_tenant() and"
                + " shop_id=scoped_shop() and sent_at is null and attempts=10 and ready_at<=now()");
    return List.of(
        eval(
            shop,
            "EVAL-COST",
            "SKU 成本完整度校验",
            missingCosts == 0 ? "已通过" : "待补充",
            missingCosts == 0
                ? "全部 SKU 均已配置成本，毛利与贡献利润可精确计算。"
                : "发现 " + missingCosts + " 个 SKU 缺少成本，对应日期利润将标记为 MISSING_COST。",
            now),
        eval(
            shop,
            "EVAL-SALES-DIRTY",
            "销售日报同步一致性",
            dirtyRows == 0 ? "已通过" : "同步中",
            dirtyRows == 0
                ? "sales_dirty 队列已清空，报表查询直接命中 sales_day 物化表。"
                : "当前仍有 " + dirtyRows + " 条变更待 SalesJob 刷新，查询期间自动回源 sales_truth。",
            now),
        eval(
            shop,
            "EVAL-STOCK-RISK",
            "7 日安全库存覆盖校验",
            riskSkus == 0 ? "已通过" : "需关注",
            riskSkus == 0
                ? "全部在售 SKU 可售覆盖天数均 ≥ 7 天。"
                : "发现 " + riskSkus + " 个 SKU 可售覆盖低于 7 天，建议发起补货提案。",
            now),
        eval(
            shop,
            "EVAL-OUTBOX",
            "支付通知投递完整性",
            exhaustedEvents == 0 ? "已通过" : "异常",
            exhaustedEvents == 0
                ? "无耗尽重试的支付事件，Outbox 投递链路正常。"
                : "发现 " + exhaustedEvents + " 条支付事件已耗尽 10 次重试，请前往投递异常核对。",
            now));
  }

  private long count(String sql) {
    Long value = db.jdbc().queryForObject(sql, Long.class);
    return value == null ? 0L : value;
  }

  private static Row eval(
      String shopId, String id, String name, String status, String description, String createdAt) {
    Row row = new Row();
    row.put("id", id);
    row.put("shopId", shopId);
    row.put("name", name);
    row.put("status", status);
    row.put("description", description);
    row.put("createdAt", createdAt);
    return row;
  }

  @GetMapping
  Object list(
      Principal p,
      @PathVariable String shop,
      @RequestParam(defaultValue = "1") int page,
      @RequestParam(defaultValue = "20") int pageSize,
      @RequestParam(required = false) String q,
      @RequestParam(required = false) String status) {
    allow(db.enter(shop, p).role().equals("admin"));
    require(page > 0 && pageSize > 0 && pageSize <= 100, "BAD_PAGE");
    String needle = q == null ? "" : q.strip().toLowerCase(Locale.ROOT);
    List<Row> filtered =
        compute(shop).stream()
            .filter(
                r ->
                    (needle.isEmpty()
                            || r.str("id").toLowerCase(Locale.ROOT).contains(needle)
                            || r.str("name").toLowerCase(Locale.ROOT).contains(needle)
                            || r.str("description").toLowerCase(Locale.ROOT).contains(needle))
                        && (status == null || status.isBlank() || status.equals(r.str("status"))))
            .toList();
    int from = Math.min(filtered.size(), (page - 1) * pageSize);
    int to = Math.min(filtered.size(), from + pageSize);
    return Map.of(
        "items", filtered.subList(from, to),
        "total", filtered.size(),
        "page", page,
        "pageSize", pageSize);
  }

  @GetMapping("/{id}")
  Row detail(Principal p, @PathVariable String shop, @PathVariable String id) {
    allow(db.enter(shop, p).role().equals("admin"));
    return compute(shop).stream()
        .filter(r -> id.equals(r.str("id")))
        .findFirst()
        .orElseThrow(Problem::missing);
  }
}
