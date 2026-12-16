package com.xury.ops;

import static com.xury.ops.Problem.*;

import java.math.BigDecimal;
import java.util.*;

record Governance(Store db, String actor) {
  Row propose(Input in) {
    in.fields("kind targetId after description");
    var target = in.text("targetId");
    var kind = in.text("kind");
    boolean budget = kind.equals("budget");
    require(budget || kind.equals("restock"), "INVALID_KIND");
    var current =
        db.one(
            budget
                ? "select budget as previous,version from ads where id=?"
                : "select on_hand as previous,version from inventory where id=?",
            target);
    var next = budget ? in.amount("after") : BigDecimal.valueOf(in.positive("after"));
    return db.one(
        """
        insert into approvals(kind,target_id,target_version,proposed,previous,proposer,description,expires_at)
        values(?,?,?, ?,?::numeric,?,?,now()+interval '24 hours') returning *
        """,
        kind,
        target,
        current.get("version"),
        next,
        current.get("previous"),
        actor,
        in.optional("description", ""));
  }

  Row schedule(String id, Input in) {
    in.fields("version expectedDate");
    require(in.data().containsKey("expectedDate"), "EXPECTED_DATE_REQUIRED");
    var date = in.data().get("expectedDate") == null ? null : in.date("expectedDate");
    var task = db.one("select * from purchase_tasks where id=? for update", id);
    in.version(task);
    check(task.is("PENDING"), "ALREADY_RECEIVED");
    return db.one(
        "update purchase_tasks set expected_date=?,version=version+1 where id=? returning *",
        date,
        id);
  }

  Row act(String resource, String id, String action, Input in) {
    if (resource.equals("notices") && action.equals("read"))
      return db.one(
          "update notices set read_at=coalesce(read_at,now()) where id=? and recipient=? returning"
              + " *",
          id,
          actor);
    if (resource.equals("purchase-tasks") && action.equals("receive")) {
      var task = db.one("select * from purchase_tasks where id=? for update", id);
      in.version(task);
      check(task.is("PENDING"), "ALREADY_RECEIVED");
      new Trade(db).move(task.str("inventoryId"), null, id, "RESTOCK", task.number("quantity"), 0);
      return db.one(
          "update purchase_tasks set status='RECEIVED',version=version+1 where id=? returning *",
          id);
    }
    if (resource.equals("inspections") && action.equals("run")) {
      var rule = db.one("select * from inspections where id=? and status='ACTIVE' for update", id);
      in.version(rule);
      int count =
          db.one(
                  "select count(*)::int as n from inventory_risk where coverage < ?",
                  rule.number("threshold"))
              .number("n");
      return db.one(
          "insert into notices(recipient,name) values(?,?) returning *", actor, "库存预警 " + count);
    }
    if (!resource.equals("approvals")) throw missing();
    var r = db.one("select * from approvals where id=? for update", id);
    if (action.equals("reconcile") || (action.equals("execute") && r.is("EXECUTED"))) {
      check(r.is("EXECUTED"), "NO_COMMITTED_RECEIPT");
      return db.one("select * from receipts where approval_id=?", id);
    }
    if (Set.of("approve", "reject").contains(action)) {
      allow(!actor.equals(r.get("proposer")));
      in.version(r);
      check(r.is("PENDING"), "ALREADY_DECIDED");
      unexpired(id);
      return db.one(
          "update approvals set reviewer=?,status=?,version=version+1 where id=? returning *",
          actor,
          action.equals("approve") ? "APPROVED" : "REJECTED",
          id);
    }
    if (!action.equals("execute")) throw missing();
    in.version(r);
    check(r.is("APPROVED"), "NOT_APPROVED");
    var target = r.str("targetId");
    var version = r.get("targetVersion");
    var amount = r.decimal("proposed");
    if (r.str("kind").equals("budget")) {
      check(
          db.run(
                  "update ads set budget=?,version=version+1 where id=? and version=?",
                  amount,
                  target,
                  version)
              == 1,
          "TARGET_CHANGED");
    } else {
      check(
          !db.all("select 1 from inventory where id=? and version=? for update", target, version)
              .isEmpty(),
          "TARGET_CHANGED");
      db.run(
          "insert into purchase_tasks(approval_id,inventory_id,quantity) values(?,?,?)",
          id,
          target,
          amount.intValueExact());
    }
    unexpired(id);
    db.run("update approvals set status='EXECUTED',version=version+1 where id=?", id);
    db.run("insert into notices(recipient,name) values(?,?)", r.get("proposer"), "提案已执行 " + id);
    return db.one(
        "insert into receipts(approval_id,actor,target_id,kind) values(?,?,?,?) returning *",
        id,
        actor,
        target,
        r.get("kind"));
  }

  private void unexpired(String id) {
    check(
        !db.all("select 1 from approvals where id=? and expires_at>clock_timestamp()", id)
            .isEmpty(),
        "APPROVAL_EXPIRED");
  }
}
