package com.xury.ops;

import static com.xury.ops.Problem.*;

import java.security.Principal;
import java.time.ZoneId;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1")
@Transactional
class Directory {
  private final Store db;

  Directory(Store db) {
    this.db = db;
  }

  @GetMapping("/shops")
  List<Row> shops(Principal p) {
    return db.all(
        "select s.*,m.role,m.can_approve from shop s join shop_member m on m.shop_id=s.id join"
            + " tenant_member t on t.tenant_id=m.tenant_id and t.user_id=m.user_id where not"
            + " t.platform and m.user_id=? and m.active order by s.id",
        db.actor(p));
  }

  @GetMapping("/platform/tenants")
  List<Row> tenants(Principal p) {
    return db.all(
        "select t.* from tenant t join tenant_member m on m.tenant_id=t.id where m.platform and"
            + " m.user_id=?",
        db.actor(p));
  }

  private String platform(Principal p, String tenant) {
    return db.scalar(
        "select user_id from tenant_member where platform and tenant_id=? and user_id=?",
        tenant,
        db.actor(p));
  }

  @GetMapping("/platform/tenants/{tenant}/members")
  List<Row> members(Principal p, @PathVariable String tenant) {
    platform(p, tenant);
    return db.all(
        "select user_id from tenant_member join account on id=user_id where tenant_id=? and active"
            + " and not platform",
        tenant);
  }

  @GetMapping("/platform/tenants/{tenant}/shops")
  List<Row> list(Principal p, @PathVariable String tenant) {
    platform(p, tenant);
    return db.all("select * from shop where tenant_id=? order by id", tenant);
  }

  @PostMapping("/platform/tenants/{tenant}/shops")
  @ResponseStatus(HttpStatus.CREATED)
  Row open(
      Principal p,
      @PathVariable String tenant,
      @RequestHeader("Idempotency-Key") String key,
      @RequestBody Map<String, Object> body) {
    var actor = platform(p, tenant);
    var in = new Input(body);
    return db.once(
        "tenant:" + tenant,
        actor,
        "open",
        key,
        in,
        () -> {
          in.fields("code name initialAdminUserId timezone currency");
          String code = in.text("code").toLowerCase(Locale.ROOT);
          require(code.matches("[a-z0-9_-]{1,32}"), "SHOP_CODE_INVALID");
          var zone = in.optional("timezone", "Asia/Shanghai");
          require(
              ZoneId.getAvailableZoneIds().contains(zone)
                  && in.optional("currency", "CNY").equals("CNY"),
              "INVALID_SHOP");
          String admin = in.text("initialAdminUserId");
          eligible(tenant, admin);
          var shop =
              db.one(
                  """
                  insert into shop(tenant_id,code,name,timezone,currency) values(?,?,?,?,'CNY') returning *
                  """,
                  tenant,
                  code,
                  in.text("name"),
                  zone);
          db.scope(tenant, shop.id(), actor);
          db.run(
              "insert into shop_member(tenant_id,shop_id,user_id,role) values(?,?,?,'admin')",
              tenant,
              shop.id(),
              admin);
          db.run("insert into warehouse(name) values('默认仓')");
          shop.put("initialAdminUserId", admin);
          return shop;
        });
  }

  static boolean eligibleForShop(boolean active, boolean platform) {
    return active && !platform;
  }

  private void eligible(String tenant, String user) {
    var rows =
        db.all(
            """
            select a.active,t.platform from account a join tenant_member t on a.id=t.user_id
            where t.tenant_id=? and a.id=?
            """,
            tenant,
            user);
    require(
        rows.size() == 1
            && eligibleForShop(
                (boolean) rows.getFirst().get("active"), (boolean) rows.getFirst().get("platform")),
        "INELIGIBLE_MEMBER");
  }

  Row member(String shop, String id, Input in) {
    String tenant = db.scalar("select tenant_id from shop where id=? for update", shop);
    String role = in.text("role");
    require(
        List.of("admin", "operator", "finance", "inventory", "ads").contains(role), "INVALID_ROLE");
    if (id == null) {
      in.fields("userId role canApprove");
      String user = in.text("userId");
      eligible(tenant, user);
      return db.one(
          "insert into shop_member(tenant_id,shop_id,user_id,role,can_approve) values(?,?,?,?,?)"
              + " returning *,user_id as id",
          tenant,
          shop,
          user,
          role,
          delegation(in, role, true, false));
    }
    in.fields("role active version canApprove");
    var current =
        db.one("select * from shop_member where shop_id=? and user_id=? for update", shop, id);
    in.version(current);
    var active = in.data().get("active");
    require(active instanceof Boolean, "ACTIVE_REQUIRED");
    if (Boolean.TRUE.equals(active)) eligible(tenant, id);
    boolean grant =
        delegation(
            in,
            role,
            (boolean) active,
            role.equals(current.str("role")) && Boolean.TRUE.equals(current.get("canApprove")));
    var result =
        db.one(
            "update shop_member set active=?,role=?,can_approve=?,version=version+1 where shop_id=?"
                + " and user_id=? returning *,user_id as id",
            active,
            role,
            grant,
            shop,
            id);
    check(
        !db.all(
                "select 1 from shop_member m join account a on a.id=m.user_id join tenant_member t"
                    + " using(tenant_id,user_id) where m.shop_id=? and m.active and a.active and"
                    + " not t.platform and m.role='admin'",
                shop)
            .isEmpty(),
        "LAST_ADMIN");
    return result;
  }

  private static boolean delegation(Input in, String role, boolean active, boolean previous) {
    boolean eligible = active && (role.equals("inventory") || role.equals("ads"));
    Object value = in.data().getOrDefault("canApprove", eligible && previous);
    require(
        value instanceof Boolean && (eligible || Boolean.FALSE.equals(value)),
        "INVALID_APPROVAL_GRANT");
    return Boolean.TRUE.equals(value);
  }
}
