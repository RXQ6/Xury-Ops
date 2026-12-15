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

  ShopApi(Store db, Directory directory) {
    this.db = db;
    this.directory = directory;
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
    String role = db.enter(shop, p);
    String actor = p.getName();
    boolean operator = role.equals("operator");
    allow(
        role.equals("admin")
            || operator
                && Set.of(
                        "categories",
                        "products",
                        "skus",
                        "customers",
                        "orders",
                        "refunds",
                        "promotions")
                    .contains(resource)
            || resource.equals("notices")
            || resource.equals("purchase-tasks") && role.equals("inventory")
            || resource.equals("approvals")
                && id == null
                && (operator
                    || role.equals("inventory") && in.text("kind").equals("restock")
                    || role.equals("ads") && in.text("kind").equals("budget")));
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
                if (resource.equals("orders")) return trade.action(id, action, in);
                if (resource.equals("refunds") && action.equals("receive"))
                  return trade.receive(id, in);
                return governance.act(resource, id, action, in);
              }
              if (resource.equals("members")) return directory.member(shop, id, in);
              if (id == null && resource.equals("imports")) return new Catalog(db).upload(in);
              return new Catalog(db).save(resource, id, in, role);
            });
    if (operator) row.remove("cost");
    if (row.get("contact") != null) row.put("contact", "***");
    return row;
  }
}
