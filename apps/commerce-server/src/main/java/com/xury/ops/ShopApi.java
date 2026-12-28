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
    Access access = db.enter(shop, p);
    String actor = p.getName();
    access.authorize(db, resource, id, action, in);
    if (resource.equals("members")) db.scalar("select id from shop where id=? for update", shop);
    String verb =
        resource + "/" + (id == null ? "create" : id + "/" + (action == null ? "edit" : action));
    return db.once(
        "shop:" + shop,
        actor,
        verb,
        key,
        in,
        () -> {
          var trade = new Trade(db);
          Row saved;
          if (resource.equals("orders") && id == null) saved = trade.place(in);
          else {
            var governance = new Governance(db, actor);
            if (resource.equals("approvals") && id == null) saved = governance.propose(in);
            else if (action != null) {
              if (resource.equals("delivery-failures") && action.equals("retry"))
                saved = events.recover(id, in);
              else if (resource.equals("orders")) saved = trade.action(id, action, in);
              else if (resource.equals("refunds") && action.equals("receive"))
                saved = trade.receive(id, in);
              else saved = governance.act(resource, id, action, in);
            } else if (resource.equals("members")) saved = directory.member(shop, id, in);
            else if (id == null && resource.equals("imports")) saved = new Catalog(db).upload(in);
            else if (resource.equals("purchase-tasks") && id != null)
              saved = governance.schedule(id, in);
            else saved = new Catalog(db).save(resource, id, in, access.role());
          }
          if (access.inventory() && resource.equals("refunds")) {
            var location =
                db.one(
                    "select l.sku_id,i.warehouse_id from order_item l join inventory i on"
                        + " i.id=l.inventory_id where l.id=?",
                    saved.str("itemId"));
            saved
                .keySet()
                .retainAll(Set.of("id", "version", "status", "quantity", "saleable", "receivedAt"));
            saved.putAll(location);
          }
          return Browse.mask(access, saved);
        });
  }
}
