package com.xury.ops;

import static com.xury.ops.Problem.*;

import java.security.Principal;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/shops/{shop}")
@Transactional
class ShopApi {
  final Store db;
  final Directory directory;

  private final PaymentEvents events;

  ShopApi(Store db, Directory directory, PaymentEvents events) {
    this.events = events;
    this.db = db;
    this.directory = directory;
  }

  @GetMapping("/delivery-failures")
  @Transactional(isolation = org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
  Object failures(
      Principal p,
      @PathVariable String shop,
      @RequestParam(defaultValue = "1") int page,
      @RequestParam(defaultValue = "20") int pageSize) {
    allow(db.enter(shop, p).role().equals("admin"));
    require(page > 0 && pageSize > 0 && pageSize <= 100, "BAD_PAGE");
    String from =
        """
        from payment_event e where tenant_id=scoped_tenant() and shop_id=scoped_shop()
        and sent_at is null and attempts=10 and ready_at<=now()
        """;
    var rows =
        db.all(
            """
            select id,order_id,lease_version as version,attempts,ready_at,
              exists(select from consumed_payment c where c.event_id=e.id) consumed
            """
                + from
                + " order by ready_at,id limit ? offset ?",
            pageSize,
            ((long) page - 1) * pageSize);
    return Map.of(
        "items",
        rows,
        "page",
        page,
        "pageSize",
        pageSize,
        "total",
        db.one("select count(*) n " + from).get("n"));
  }

  @PostMapping("/{resource}")
  @ResponseStatus(HttpStatus.CREATED)
  Row create(
      Principal p,
      @PathVariable String shop,
      @PathVariable String resource,
      @RequestHeader("Idempotency-Key") String key,
      @RequestBody Map<String, Object> body) {
    return write(p, shop, resource, null, null, key, new Input(body));
  }

  @PatchMapping("/{resource}/{id}")
  Row patch(
      Principal p,
      @PathVariable String shop,
      @PathVariable String resource,
      @PathVariable String id,
      @RequestHeader("Idempotency-Key") String key,
      @RequestBody Map<String, Object> body) {
    return write(p, shop, resource, id, null, key, new Input(body));
  }

  @PostMapping("/{resource}/{id}/actions/{action}")
  Row command(
      Principal p,
      @PathVariable String shop,
      @PathVariable String resource,
      @PathVariable String id,
      @PathVariable String action,
      @RequestHeader("Idempotency-Key") String key,
      @RequestBody Map<String, Object> body) {
    return write(p, shop, resource, id, action, key, new Input(body));
  }

  private Row write(
      Principal p, String shop, String resource, String id, String action, String key, Input in) {
    if (resource.equals("members")) db.scalar("select id from shop where id=? for update", shop);
    Access access = db.enter(shop, p);
    String actor = p.getName();
    access.authorize(db, resource, id, action, in);
    String verb =
        resource + "/" + (id == null ? "create" : id + "/" + (action == null ? "edit" : action));
    var row =
        db.once(
            "shop:" + shop,
            actor,
            verb,
            key,
            in,
            () -> {
              var trade = new Trade(db);
              if (resource.equals("orders") && id == null) return trade.place(in);
              var governance = new Governance(db, actor);
              if (resource.equals("approvals") && id == null) return governance.propose(in);
              if (action != null) {
                if (resource.equals("delivery-failures") && action.equals("retry"))
                  return events.recover(id, in);
                if (resource.equals("orders")) return trade.action(id, action, in);
                if (resource.equals("refunds") && action.equals("receive"))
                  return trade.receive(id, in);
                return governance.act(resource, id, action, in);
              }
              if (resource.equals("members")) return directory.member(shop, id, in);
              if (id == null && resource.equals("imports")) return new Catalog(db).upload(in);
              if (resource.equals("purchase-tasks") && id != null)
                return governance.schedule(id, in);
              Row saved = new Catalog(db).save(resource, id, in, access.role());
              if (resource.equals("customers")) Browse.mask(access, saved);
              return saved;
            });
    if (access.inventory() && resource.equals("refunds")) {
      var location =
          db.one(
              "select l.sku_id,i.warehouse_id from order_item l join inventory i on"
                  + " i.id=l.inventory_id where l.id=?",
              row.str("itemId"));
      row.keySet()
          .retainAll(Set.of("id", "version", "status", "quantity", "saleable", "receivedAt"));
      row.putAll(location);
    }
    return Browse.mask(access, row);
  }
}
