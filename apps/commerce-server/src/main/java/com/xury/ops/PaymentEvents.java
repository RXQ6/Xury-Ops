package com.xury.ops;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
class PaymentEvents {
  private final Store db;

  PaymentEvents(Store db) {
    this.db = db;
  }

  @org.springframework.beans.factory.annotation.Autowired
  void monitor(io.micrometer.core.instrument.MeterRegistry registry) {
    registry.gauge("xury.events.pending", this, e -> e.count(false));
    registry.gauge("xury.events.exhausted", this, e -> e.count(true));
  }

  private long count(boolean exhausted) {
    return db.jdbc()
        .queryForObject(
            "select count(*) from payment_event where sent_at is null and (attempts=10 and"
                + " ready_at<=now())=?",
            Long.class,
            exhausted);
  }

  record Claim(String id, int version) {}

  Claim claim() {
    var rows =
        db.all(
            """
            with candidate as (
                select id from payment_event
                where sent_at is null and attempts<10 and ready_at<=now()
                order by ready_at,id limit 1 for update skip locked
            )
            update payment_event e set lease_version=lease_version+1, attempts=attempts+1,
                ready_at=now()+make_interval(secs=>least(1800,30*(1<<attempts)))
            from candidate c where e.id=c.id returning e.id,lease_version
            """);
    return rows.isEmpty()
        ? null
        : new Claim(rows.getFirst().id(), rows.getFirst().number("leaseVersion"));
  }

  Row recover(String id, Input in) {
    in.fields("version reason");
    String reason = in.text("reason");
    Row event =
        db.one(
            """
            select lease_version as version, sent_at is null and attempts=10 and ready_at<=clock_timestamp() as exhausted
            from payment_event where id=? and tenant_id=scoped_tenant() and shop_id=scoped_shop() for update
            """,
            id);
    in.version(event);
    Problem.check(Boolean.TRUE.equals(event.get("exhausted")), "EVENT_NOT_EXHAUSTED");
    Row result =
        db.one(
            """
            update payment_event e set
              sent_at=case when exists(select from consumed_payment c where c.event_id=e.id) then clock_timestamp() end,
              lease_version=lease_version+1, attempts=0, ready_at=clock_timestamp()
            where id=? and tenant_id=scoped_tenant() and shop_id=scoped_shop()
            returning id,order_id,lease_version as version,
              case when sent_at is null then 'QUEUED' else 'RECONCILED' end as status
            """,
            id);
    result.put("reason", reason);
    return result;
  }

  boolean markSent(Claim claim) {
    return db.run(
            "update payment_event set sent_at=now() where id=? and lease_version=? and sent_at is"
                + " null",
            claim.id,
            claim.version)
        == 1;
  }

  void consume(String id) {
    var e =
        db.one(
            "select tenant_id as tenant,shop_id,recipient,order_id from payment_event where id=?",
            id);
    if (db.run("insert into consumed_payment(event_id) values(?) on conflict do nothing", id) == 0)
      return;
    db.scope(e.str("tenant"), e.str("shopId"), e.str("recipient"));
    db.run(
        """
        insert into notices(recipient,name)
        select user_id,? from shop_member where shop_id=scoped_shop() and active and user_id=?
        """,
        "模拟支付完成 " + e.str("orderId"),
        e.str("recipient"));
  }
}
