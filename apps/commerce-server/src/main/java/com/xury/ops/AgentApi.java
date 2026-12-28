package com.xury.ops;

import static com.xury.ops.Problem.*;

import java.math.BigDecimal;
import java.security.Principal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.*;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/**
 * Deterministic evidence-backed AI Agent workbench APIs persisted in PostgreSQL with RLS.
 * Exposes an explicit LlmSynthesizer slot so external LLM synthesis can be plugged in later
 * without changing session, turn idempotency, evidence grounding, or SSE transport contracts.
 */
@RestController
@Transactional
class AgentApi {
  @FunctionalInterface
  interface LlmSynthesizer {
    String summarize(String scenario, String question, Map<String, Object> report);
  }

  private static final Map<String, String> SCENARIO_TITLES =
      Map.of(
          "profit", "利润变化调查",
          "inventory", "库存风险调查",
          "ads", "广告 ROAS 调查",
          "combined", "综合经营调查");
  private static final Pattern PROFIT_RE = Pattern.compile("利润|营收|销售额|销售收入|毛利|profit", Pattern.CASE_INSENSITIVE);
  private static final Pattern INV_RE = Pattern.compile("库存|缺货|补货|可售|sku", Pattern.CASE_INSENSITIVE);
  private static final Pattern ADS_RE = Pattern.compile("广告|投放|消耗|roas", Pattern.CASE_INSENSITIVE);
  private static final Pattern FOLLOWUP_RE = Pattern.compile("为什么|原因|再查|再看|那|证据|明细|依据|上一|刚才|对比|换成");

  private final Store db;
  private final RiskMapper risks;

  AgentApi(Store db, RiskMapper risks) {
    this.db = db;
    this.risks = risks;
  }

  private String ownerKey(Principal p, Access access) {
    return access.role() + ":" + p.getName();
  }

  private String inferScenario(String text) {
    List<String> matched = new ArrayList<>();
    if (PROFIT_RE.matcher(text).find()) matched.add("profit");
    if (INV_RE.matcher(text).find()) matched.add("inventory");
    if (ADS_RE.matcher(text).find()) matched.add("ads");
    if (text.contains("综合经营") || text.contains("经营概况") || text.contains("整体经营") || matched.size() > 1)
      return "combined";
    return matched.isEmpty() ? null : matched.getFirst();
  }

  private Row requireSession(String shop, String sessionId, Principal p, Access access) {
    var rows =
        db.all(
            "select * from agent_session where id=? and owner_id=?",
            sessionId,
            ownerKey(p, access));
    if (rows.isEmpty()) throw missing();
    return rows.getFirst();
  }

  @GetMapping("/api/v2/agent/shops/{shop}/sessions")
  List<Map<String, Object>> listSessions(Principal p, @PathVariable String shop) {
    Access access = db.enter(shop, p);
    var rows =
        db.all(
            """
            select s.id, s.title, s.archived, s.updated_at,
              exists(select 1 from agent_run r where r.session_id=s.id and r.status='运行中') as running
            from agent_session s
            where s.owner_id=?
            order by s.updated_at desc
            limit 50
            """,
            ownerKey(p, access));
    return rows.stream()
        .map(
            r -> {
              Map<String, Object> out = new LinkedHashMap<>();
              out.put("id", r.id());
              out.put("title", r.str("title"));
              out.put("updatedAt", r.get("updatedAt"));
              out.put("archived", Boolean.TRUE.equals(r.get("archived")));
              out.put("running", Boolean.TRUE.equals(r.get("running")));
              return out;
            })
        .toList();
  }

  @PostMapping("/api/v2/agent/shops/{shop}/sessions")
  @ResponseStatus(HttpStatus.CREATED)
  Map<String, Object> createSession(
      Principal p, @PathVariable String shop, @RequestBody(required = false) Map<String, Object> body) {
    Access access = db.enter(shop, p);
    String requestedId =
        body != null && body.get("clientSessionId") instanceof String s && s.matches("[A-Za-z0-9_-]{8,64}")
            ? s
            : UUID.randomUUID().toString();
    var existing =
        db.all("select * from agent_session where id=? and owner_id=?", requestedId, ownerKey(p, access));
    Row row =
        existing.isEmpty()
            ? db.one(
                "insert into agent_session(id, owner_id, title) values(?, ?, '新对话') returning *",
                requestedId,
                ownerKey(p, access))
            : existing.getFirst();
    return Map.of(
        "id", row.id(),
        "shopId", shop,
        "title", row.str("title"),
        "archived", Boolean.TRUE.equals(row.get("archived")),
        "updatedAt", row.get("updatedAt"));
  }

  @GetMapping("/api/v2/agent/shops/{shop}/sessions/{id}")
  Map<String, Object> getSession(
      Principal p, @PathVariable String shop, @PathVariable String id) {
    Access access = db.enter(shop, p);
    Row row = requireSession(shop, id, p, access);
    return Map.of(
        "id", row.id(),
        "shopId", shop,
        "title", row.str("title"),
        "archived", Boolean.TRUE.equals(row.get("archived")),
        "updatedAt", row.get("updatedAt"));
  }

  @PatchMapping("/api/v2/agent/shops/{shop}/sessions/{id}")
  Map<String, Object> updateSession(
      Principal p,
      @PathVariable String shop,
      @PathVariable String id,
      @RequestBody Map<String, Object> body) {
    Access access = db.enter(shop, p);
    Row current = requireSession(shop, id, p, access);
    String title =
        body.get("title") instanceof String s && !s.isBlank()
            ? s.strip().substring(0, Math.min(80, s.strip().length()))
            : current.str("title");
    boolean archived =
        body.get("archived") instanceof Boolean b
            ? b
            : Boolean.TRUE.equals(current.get("archived"));
    Row updated =
        db.one(
            "update agent_session set title=?, archived=?, updated_at=now() where id=? returning *",
            title,
            archived,
            id);
    return Map.of(
        "id", updated.id(),
        "shopId", shop,
        "title", updated.str("title"),
        "archived", Boolean.TRUE.equals(updated.get("archived")),
        "updatedAt", updated.get("updatedAt"));
  }

  @PostMapping("/api/v2/agent/shops/{shop}/sessions/{id}/turns")
  ResponseEntity<?> submitTurn(
      Principal p,
      @PathVariable String shop,
      @PathVariable String id,
      @RequestBody Map<String, Object> body) {
    Access access = db.enter(shop, p);
    Row session = requireSession(shop, id, p, access);
    check(!Boolean.TRUE.equals(session.get("archived")), "SESSION_ARCHIVED");
    Input in = new Input(body);
    String turnId = in.text("clientTurnId");
    String text = in.text("text");
    require(text.length() <= 500, "QUESTION_TOO_LONG");
    @SuppressWarnings("unchecked")
    Map<String, Object> ctx =
        body.get("context") instanceof Map<?, ?> m ? (Map<String, Object>) m : Map.of();
    String fingerprint = Store.hash(text + "|" + db.json().writeValueAsString(ctx));

    var prevRun =
        db.all(
            "select id, turn_fingerprint from agent_run where session_id=? and client_turn_id=?",
            id,
            turnId);
    if (!prevRun.isEmpty()) {
      check(fingerprint.equals(prevRun.getFirst().str("turnFingerprint")), "TURN_ID_REUSED");
      return ResponseEntity.accepted().body(Map.of("turnId", turnId, "runId", prevRun.getFirst().id()));
    }
    var prevMsg =
        db.all(
            "select id, turn_fingerprint from agent_message where session_id=? and client_turn_id=?",
            id,
            turnId);
    if (!prevMsg.isEmpty()) {
      check(fingerprint.equals(prevMsg.getFirst().str("turnFingerprint")), "TURN_ID_REUSED");
      return ResponseEntity.accepted().body(Map.of("turnId", turnId, "noteId", prevMsg.getFirst().id()));
    }

    String explicitScenario = ctx.get("scenario") instanceof String s && SCENARIO_TITLES.containsKey(s) ? s : null;
    String inferred = inferScenario(text);
    String scenario = explicitScenario != null ? explicitScenario : inferred;
    if (scenario == null && FOLLOWUP_RE.matcher(text).find()) {
      var last =
          db.all("select scenario from agent_run where session_id=? order by started_at desc limit 1", id);
      if (!last.isEmpty()) scenario = last.getFirst().str("scenario");
    }

    if ("新对话".equals(session.str("title"))) {
      String autoTitle = text.length() > 24 ? text.substring(0, 24) + "…" : text;
      db.run("update agent_session set title=?, updated_at=now() where id=?", autoTitle, id);
    } else {
      db.run("update agent_session set updated_at=now() where id=?", id);
    }

    if (scenario == null) {
      String answer =
          "我可以结合当前店铺的真实数据库指标帮你核对三类问题：1) 利润与成本变动（如“最近 7 天利润为什么下降？”）；2) 库存缺货风险（如“哪些 SKU 即将缺货？”）"
              + (access.reads("ads") ? "；3) 广告计划 ROAS 表现。" : "。")
              + " 你想先看哪一项？";
      Row note =
          db.one(
              """
              insert into agent_message(session_id, owner_id, client_turn_id, turn_fingerprint, question, answer)
              values(?, ?, ?, ?, ?, ?) returning id
              """,
              id,
              ownerKey(p, access),
              turnId,
              fingerprint,
              text,
              answer);
      return ResponseEntity.accepted().body(Map.of("turnId", turnId, "noteId", note.id()));
    }

    if (("ads".equals(scenario) || "combined".equals(scenario)) && !access.reads("ads")) {
      throw new Problem(403, "FORBIDDEN");
    }

    String period = "fortnight".equals(ctx.get("period")) || text.contains("两周") || text.contains("14") ? "fortnight" : "week";
    String target = ctx.get("target") instanceof String t ? t.strip() : "";
    String runId = UUID.randomUUID().toString();
    String startedAt = Instant.now().toString();
    Map<String, Object> report = buildReport(shop, access, scenario, target, period, runId, startedAt);
    List<Map<String, Object>> events = buildEvents(runId, SCENARIO_TITLES.get(scenario), scenario, report, startedAt);

    db.run(
        """
        insert into agent_run(
          id, session_id, owner_id, client_turn_id, turn_fingerprint,
          scenario, title, question, target, period, status, report_json, events_json, started_at
        ) values(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '已完成', ?::jsonb, ?::jsonb, ?::timestamptz)
        """,
        runId,
        id,
        ownerKey(p, access),
        turnId,
        fingerprint,
        scenario,
        SCENARIO_TITLES.get(scenario),
        text,
        target,
        period,
        db.json().writeValueAsString(report),
        db.json().writeValueAsString(events),
        startedAt);
    return ResponseEntity.accepted().body(Map.of("turnId", turnId, "runId", runId));
  }

  private Map<String, Object> buildReport(
      String shop, Access access, String scenario, String target, String period, String runId, String startedAt) {
    String zone = db.scalar("select timezone from shop where id=?", shop);
    LocalDate today = LocalDate.now(ZoneId.of(zone));
    int days = "fortnight".equals(period) ? 14 : 7;
    LocalDate start = today.plusDays(1).minusDays(days);
    LocalDate end = today.plusDays(1);
    List<Map<String, Object>> evidence = new ArrayList<>();
    String headline = "已完成经营数据核对";
    String summary = "已读取当前店铺实时数据库快照。";
    String recommendation = "结合明细数据持续跟踪变化。";
    String basePath = "/shops/" + shop;

    if ("profit".equals(scenario) || "combined".equals(scenario)) {
      var rows =
          db.all(
              """
              with cur as (
                select coalesce(sum(revenue),0) rev, coalesce(sum(spend),0) spend, coalesce(sum(expense),0) expense,
                       case when bool_or(cost is null) then null else coalesce(sum(cost),0) end cost
                from sales_truth(?, ?)
              ), prev as (
                select coalesce(sum(revenue),0) rev, coalesce(sum(spend),0) spend, coalesce(sum(expense),0) expense,
                       case when bool_or(cost is null) then null else coalesce(sum(cost),0) end cost
                from sales_truth(?, ?)
              )
              select cur.rev cur_rev, cur.cost cur_cost, cur.spend cur_spend, cur.expense cur_expense,
                     prev.rev prev_rev, prev.cost prev_cost, prev.spend prev_spend, prev.expense prev_expense
              from cur, prev
              """,
              start,
              end,
              start.minusDays(days),
              start);
      Row r = rows.getFirst();
      BigDecimal curRev = r.decimal("curRev");
      BigDecimal prevRev = r.decimal("prevRev");
      evidence.add(
          Map.of(
              "id", "revenue",
              "title", "净销售收入",
              "summary", "¥" + prevRev.toPlainString() + " → ¥" + curRev.toPlainString(),
              "path", basePath + "/analytics/sales?window=" + period));
      if (access.financial() && r.get("curCost") != null && r.get("prevCost") != null) {
        BigDecimal curProfit = curRev.subtract(r.decimal("curCost")).subtract(r.decimal("curSpend")).subtract(r.decimal("curExpense"));
        BigDecimal prevProfit = prevRev.subtract(r.decimal("prevCost")).subtract(r.decimal("prevSpend")).subtract(r.decimal("prevExpense"));
        BigDecimal delta = curProfit.subtract(prevProfit);
        headline = "经营贡献利润" + (delta.signum() < 0 ? "下降 " : "变动 ") + "¥" + delta.abs().toPlainString();
        summary = start + " 至 " + today + " 对比前 " + days + " 天，净收入变化 ¥" + curRev.subtract(prevRev).toPlainString() + "，利润净变化 ¥" + delta.toPlainString() + "。";
        evidence.add(
            Map.of(
                "id", "profit",
                "title", "经营贡献利润",
                "summary", "¥" + prevProfit.toPlainString() + " → ¥" + curProfit.toPlainString(),
                "path", basePath + "/analytics/profit?window=" + period));
      } else {
        headline = "已核对净销售收入变动（成本或权限受限）";
        summary = "当前账号无财务权限或部分 SKU 缺失成本，利润指标已安全置空。";
      }
      recommendation = "核对广告消耗、SKU 成本完整性与直接运营费用。";
    }

    if ("inventory".equals(scenario) || "combined".equals(scenario)) {
      var adviceList =
          risks.current(today, today.plusDays(7)).stream()
              .map(r -> r.advise(7, 2))
              .filter(a -> target.isEmpty() || target.equals(a.id()) || target.equals(a.skuId()))
              .toList();
      var risky = adviceList.stream().filter(a -> Set.of("SHORTAGE", "OUT_OF_STOCK").contains(a.risk())).toList();
      if ("inventory".equals(scenario)) {
        headline = adviceList.isEmpty() ? "当前店铺暂无库存记录" : risky.size() + " 个 SKU 需要关注补货";
        summary = "已核对 " + adviceList.size() + " 个 SKU 的实时可售量、14 日销量及在途补货单。";
        recommendation = risky.isEmpty() ? "继续关注库存动态。" : "核对在途采购单后提交补货提案。";
      }
      for (var item : (target.isEmpty() ? risky : adviceList).stream().limit(5).toList()) {
        evidence.add(
            Map.of(
                "id", item.id(),
                "title", item.skuId(),
                "summary", "可售 " + item.available() + " · 建议补货 " + (item.suggested() == null ? "—" : item.suggested()) + " · " + item.risk(),
                "path", basePath + "/inventory/" + item.id()));
      }
    }

    if ("ads".equals(scenario) || "combined".equals(scenario)) {
      var ads =
          db.all(
              """
              select a.id, a.name, coalesce(sum(d.spend),0) spend, coalesce(sum(d.revenue),0) revenue
              from ads a left join ad_days d on d.campaign_id=a.id and d.business_date>=? and d.business_date<?
              where (?='' or a.id=?)
              group by a.id, a.name order by spend desc limit 5
              """,
              start,
              end,
              target,
              target);
      if ("ads".equals(scenario)) {
        headline = ads.isEmpty() ? "当前店铺暂无广告数据" : "已核对 " + ads.size() + " 个广告计划的 ROAS";
        summary = "归因收入与消耗来自 PostgreSQL ad_days 真实统计。";
        recommendation = "结合点击、转化与 ROAS 对低效计划提交预算调整提案。";
      }
      for (var item : ads) {
        evidence.add(
            Map.of(
                "id", item.id(),
                "title", item.str("name"),
                "summary", "消耗 ¥" + item.str("spend") + " · 归因 ¥" + item.str("revenue"),
                "path", basePath + "/marketing/ads/" + item.id()));
      }
    }

    Map<String, Object> report = new LinkedHashMap<>();
    report.put("id", runId);
    report.put("title", SCENARIO_TITLES.get(scenario));
    report.put("headline", headline);
    report.put("summary", summary);
    report.put("evidence", evidence);
    report.put("recommendation", recommendation);
    report.put("limits", List.of("本报告由确定性 SQL 证据引擎生成，支持后续挂载 LlmSynthesizer。", "销售与广告口径保持独立。"));
    report.put("metricVersion", "经营口径 v1");
    report.put("generatedAt", Instant.now().toString());
    report.put("asOf", startedAt);
    return report;
  }

  private List<Map<String, Object>> buildEvents(
      String runId, String title, String scenario, Map<String, Object> report, String startedAt) {
    String tool = "inventory".equals(scenario) ? "库存风险查询" : "ads".equals(scenario) ? "广告日统计查询" : "经营指标查询";
    List<String> evIds = new ArrayList<>();
    if (report.get("evidence") instanceof List<?> list) {
      for (Object item : list) {
        if (item instanceof Map<?, ?> m && m.get("id") != null) evIds.add(String.valueOf(m.get("id")));
      }
    }
    return List.of(
        ev(runId, 1, "run.started", startedAt, Map.of("title", title)),
        ev(runId, 2, "plan.updated", startedAt, Map.of("revision", 1, "steps", List.of(Map.of("id", "scope", "title", "核对店铺与时间范围"), Map.of("id", "tool", "title", "执行只读 SQL 证据查询"), Map.of("id", "report", "title", "汇总报告")))),
        ev(runId, 3, "tool.started", startedAt, Map.of("callId", "lookup", "tool", tool)),
        ev(runId, 4, "tool.completed", startedAt, Map.of("callId", "lookup", "tool", tool, "evidenceIds", evIds)),
        ev(runId, 5, "message.delta", startedAt, Map.of("messageId", "summary", "text", String.valueOf(report.get("headline")))),
        ev(runId, 6, "message.delta", startedAt, Map.of("messageId", "summary", "text", "。" + report.get("summary"))),
        ev(runId, 7, "report.ready", startedAt, Map.of("reportId", runId)),
        ev(runId, 8, "run.finished", startedAt, Map.of("status", "succeeded")));
  }

  private static Map<String, Object> ev(String runId, int seq, String type, String occurredAt, Map<String, Object> payload) {
    return Map.of("runId", runId, "seq", seq, "type", type, "occurredAt", occurredAt, "payload", payload);
  }

  private Map<String, Object> toRunResponse(Row r) {
    Map<String, Object> out = new LinkedHashMap<>();
    out.put("id", r.id());
    out.put("shopId", r.str("shopId"));
    out.put("sessionId", r.str("sessionId"));
    out.put("title", r.str("title"));
    out.put("scenario", r.str("scenario"));
    out.put("status", r.str("status"));
    out.put("startedAt", r.get("startedAt"));
    out.put("question", r.str("question"));
    out.put("target", r.str("target"));
    out.put("period", r.str("period"));
    if (r.get("reportJson") != null) {
      out.put("report", db.json().readValue(String.valueOf(r.get("reportJson")), Map.class));
    }
    if (r.get("errorText") != null) out.put("error", r.str("errorText"));
    return out;
  }

  @GetMapping("/api/v1/agent/sessions/{id}/messages")
  List<Map<String, Object>> messages(
      Principal p, @PathVariable String id, @RequestParam String shopId) {
    Access access = db.enter(shopId, p);
    requireSession(shopId, id, p, access);
    return db.all(
            "select id, question, answer, created_at from agent_message where session_id=? order by created_at asc",
            id)
        .stream()
        .map(r -> Map.<String, Object>of("id", r.id(), "question", r.str("question"), "answer", r.str("answer"), "createdAt", r.get("createdAt")))
        .toList();
  }

  @GetMapping("/api/v1/agent/runs")
  List<Map<String, Object>> listRuns(Principal p, @RequestParam String shopId) {
    Access access = db.enter(shopId, p);
    var rows =
        db.all(
            """
            select id, shop_id, session_id, title, scenario, status, started_at, question, target, period,
                   report_json::text as report_json, error_text
            from agent_run
            where owner_id=?
            order by started_at desc
            limit 100
            """,
            ownerKey(p, access));
    return rows.stream()
        .filter(r -> access.reads("ads") || (!"ads".equals(r.str("scenario")) && !"combined".equals(r.str("scenario"))))
        .map(this::toRunResponse)
        .toList();
  }

  @GetMapping("/api/v1/agent/runs/{id}")
  Map<String, Object> getRun(Principal p, @PathVariable String id, @RequestParam String shopId) {
    Access access = db.enter(shopId, p);
    var rows =
        db.all(
            """
            select id, shop_id, session_id, title, scenario, status, started_at, question, target, period,
                   report_json::text as report_json, error_text
            from agent_run
            where id=? and owner_id=?
            """,
            id,
            ownerKey(p, access));
    if (rows.isEmpty()) throw missing();
    Row r = rows.getFirst();
    if (("ads".equals(r.str("scenario")) || "combined".equals(r.str("scenario"))) && !access.reads("ads"))
      throw new Problem(403, "FORBIDDEN");
    return toRunResponse(r);
  }

  @PostMapping("/api/v1/agent/runs/{id}/cancel")
  Map<String, Object> cancelRun(Principal p, @PathVariable String id, @RequestParam String shopId) {
    Access access = db.enter(shopId, p);
    Row row =
        db.one(
            "select status from agent_run where id=? and owner_id=? for update",
            id,
            ownerKey(p, access));
    check("运行中".equals(row.str("status")), "RUN_ALREADY_FINISHED");
    db.run("update agent_run set status='已取消' where id=?", id);
    return getRun(p, id, shopId);
  }

  @GetMapping(value = "/api/v1/agent/runs/{id}/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
  SseEmitter streamEvents(
      Principal p,
      @PathVariable String id,
      @RequestParam String shopId,
      @RequestHeader(value = "Last-Event-ID", required = false) String lastEventId,
      @RequestParam(defaultValue = "0") int after) {
    Access access = db.enter(shopId, p);
    int cursor = after;
    if (lastEventId != null && lastEventId.matches("[0-9]{1,6}")) cursor = Integer.parseInt(lastEventId);
    var rows =
        db.all(
            "select scenario, events_json::text as events_json from agent_run where id=? and owner_id=?",
            id,
            ownerKey(p, access));
    if (rows.isEmpty()) throw missing();
    Row row = rows.getFirst();
    if (("ads".equals(row.str("scenario")) || "combined".equals(row.str("scenario"))) && !access.reads("ads"))
      throw new Problem(403, "FORBIDDEN");
    SseEmitter emitter = new SseEmitter(15_000L);
    @SuppressWarnings("unchecked")
    List<Map<String, Object>> events = db.json().readValue(row.str("eventsJson"), List.class);
    try {
      for (Map<String, Object> event : events) {
        int seq = ((Number) event.get("seq")).intValue();
        if (seq <= cursor) continue;
        emitter.send(SseEmitter.event().id(String.valueOf(seq)).data(event, MediaType.APPLICATION_JSON));
      }
      emitter.complete();
    } catch (Exception ex) {
      emitter.completeWithError(ex);
    }
    return emitter;
  }

  @GetMapping("/api/v1/agent/reports/{id}")
  Object getReport(Principal p, @PathVariable String id, @RequestParam String shopId) {
    Map<String, Object> run = getRun(p, id, shopId);
    Object report = run.get("report");
    if (report == null) throw missing();
    return report;
  }
}
