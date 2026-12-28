package com.xury.ops;

import static org.assertj.core.api.Assertions.*;

import java.io.*;
import java.net.*;
import java.net.http.*;
import java.nio.file.*;
import java.sql.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.boot.SpringApplication;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

class CommerceITTest {
  static ConfigurableApplicationContext app;
  static Path dir, db;
  static String root;
  static String jdbcUrl, ownerKey;
  static org.testcontainers.postgresql.PostgreSQLContainer container;

  static int port() throws IOException {
    try (var s = new ServerSocket(0, 0, InetAddress.getByName("127.0.0.1"))) {
      return s.getLocalPort();
    }
  }

  static void pg(String... args) throws Exception {
    args[0] = Path.of(System.getenv("PG_BIN"), args[0]).toString();
    var p =
        new ProcessBuilder(args)
            .redirectErrorStream(true)
            .redirectOutput(ProcessBuilder.Redirect.appendTo(dir.resolve("db.log").toFile()))
            .start();
    if (!p.waitFor(60, java.util.concurrent.TimeUnit.SECONDS) || p.exitValue() != 0)
      throw new IOException(
          Files.readString(dir.resolve("db.log"), java.nio.charset.StandardCharsets.ISO_8859_1));
  }

  @BeforeAll
  static void start() throws Exception {
    dir = Files.createTempDirectory(Path.of("target").toAbsolutePath(), "cluster-");
    db = dir.resolve("data");
    var pw = UUID.randomUUID().toString();
    var userPw = UUID.randomUUID().toString();
    var file = Files.writeString(dir.resolve("secret"), pw);
    int sqlPort = port(), httpPort = port();
    String url;
    if (System.getenv("PG_BIN") == null) {
      container =
          new org.testcontainers.postgresql.PostgreSQLContainer("postgres:18.7-alpine")
              .withDatabaseName("xury_test")
              .withUsername("owner")
              .withPassword(pw);
      container.start();
      url = container.getJdbcUrl();
    } else {
      pg(
          "initdb",
          "-D",
          db.toString(),
          "-U",
          "owner",
          "-A",
          "scram-sha-256",
          "--pwfile=" + file,
          "--locale=C",
          "-E",
          "UTF8");
      Files.delete(file);
      pg(
          "pg_ctl",
          "-D",
          db.toString(),
          "-l",
          dir.resolve("pg.log").toString(),
          "-o",
          "-p " + sqlPort + " -h 127.0.0.1",
          "-w",
          "start");
      url = "jdbc:postgresql://127.0.0.1:" + sqlPort + "/postgres";
    }
    jdbcUrl = url;
    ownerKey = pw;
    try (var c = DriverManager.getConnection(url, "owner", pw);
        var q = c.createStatement()) {
      assertThat(c.getMetaData().getDatabaseMajorVersion()).isEqualTo(18);
      q.execute("create role xury_app login password '" + userPw + "'");
    }
    app =
        SpringApplication.run(
            Commerce.class,
            "--server.port=" + httpPort,
            "--XURY_URL=" + url,
            "--XURY_USER=xury_app",
            "--XURY_PASSWORD=" + userPw,
            "--XURY_OWNER=owner",
            "--XURY_OWNER_PASSWORD=" + pw);
    root = "http://127.0.0.1:" + httpPort;
    try (var c = DriverManager.getConnection(url, "owner", pw);
        var s = c.prepareStatement("insert into account(id,password_hash) values (?,?)")) {
      var hash = new BCryptPasswordEncoder().encode("testing-only");
      for (String who : List.of("platform", "admin", "reviewer", "stranger")) {
        s.setString(1, who);
        s.setString(2, hash);
        s.executeUpdate();
      }
      c.createStatement()
          .execute(
              "insert into tenant values ('t','Tenant'); insert into tenant_member values"
                  + " ('t','platform',true),('t','admin',false),('t','reviewer',false)");
    }
    platformUser = new Browser("platform");
    manager = new Browser("admin");
  }

  static Browser manager, platformUser;

  @AfterAll
  static void stop() throws Exception {
    try {
      if (app != null) app.close();
    } finally {
      if (container != null) container.stop();
      if (db != null && Files.exists(db.resolve("postmaster.pid")))
        pg("pg_ctl", "-D", db.toString(), "-m", "fast", "-w", "stop");
    }
  }

  static final tools.jackson.databind.ObjectMapper json = new tools.jackson.databind.ObjectMapper();

  static class Browser {
    final HttpClient http =
        HttpClient.newBuilder()
            .cookieHandler(new CookieManager(null, CookiePolicy.ACCEPT_ALL))
            .build();
    String csrf = "";

    Browser(String user) {
      csrf = get("/auth/session").get("csrf").asString();
      send("POST", "/auth/login", "username=" + user + "&password=testing-only", "", 204);
      csrf = get("/auth/session").get("csrf").asString();
    }

    tools.jackson.databind.JsonNode send(
        String method, String path, String body, String key, int status) {
      try {
        var req =
            HttpRequest.newBuilder(URI.create(root + "/api/v1" + path))
                .header("X-CSRF-TOKEN", csrf)
                .header(
                    "Content-Type",
                    path.endsWith("login")
                        ? "application/x-www-form-urlencoded"
                        : "application/json")
                .header("Idempotency-Key", key)
                .method(method, HttpRequest.BodyPublishers.ofString(body))
                .build();
        var r = http.send(req, HttpResponse.BodyHandlers.ofString());
        if (status > 0) assertThat(r.statusCode()).as(path + r.body()).isEqualTo(status);
        else if (status == 0) assertThat(r.statusCode()).as(path + r.body()).isBetween(200, 299);
        return json.readTree(r.body().isEmpty() ? "{}" : r.body());
      } catch (Exception e) {
        throw new AssertionError(e);
      }
    }

    tools.jackson.databind.JsonNode get(String url) {
      return send("GET", url, "", "", 0);
    }

    tools.jackson.databind.JsonNode post(String url, Object... kv) {
      var data = new HashMap<String, Object>();
      for (int i = 0; i < kv.length; i += 2) data.put(kv[i].toString(), kv[i + 1]);
      return send("POST", url, json.writeValueAsString(data), UUID.randomUUID().toString(), 0);
    }

    String create(String url, Object... kv) {
      return post(url, kv).get("id").asString();
    }
  }

  private static String singleWinner(Browser user, String path, String body) {
    var results =
        java.util.stream.IntStream.range(0, 100)
            .parallel()
            .mapToObj(i -> user.send("POST", path, body, UUID.randomUUID().toString(), -1))
            .toList();
    var winners = results.stream().filter(r -> r.has("id")).toList();
    assertThat(winners).hasSize(1);
    assertThat(results.stream().filter(r -> "STALE_VERSION".equals(r.path("code").asString())))
        .hasSize(99);
    return winners.getFirst().get("id").asString();
  }

  private String managedShop(Browser a, String code, String role) {
    var p = platformUser;
    String id =
        p.create(
            "/platform/tenants/t/shops", "name", code, "code", code, "initialAdminUserId", "admin");
    String path = "/shops/" + id + "/";
    a.post(path + "members", "userId", "reviewer", "role", role);
    return path;
  }

  @Test
  void concurrentAdminRemovalsLeaveOneManager() {
    var first = manager;
    var second = new Browser("reviewer");
    String s = managedShop(first, "managers", "admin");
    var users = Map.of("admin", first, "reviewer", second);
    var results =
        users.entrySet().parallelStream()
            .map(
                e ->
                    e.getValue()
                        .send(
                            "PATCH",
                            s + "members/" + e.getKey(),
                            "{\"version\":1,\"role\":\"admin\",\"active\":false}",
                            "leave-" + e.getKey(),
                            -1))
            .toList();
    assertThat(results.stream().filter(r -> "LAST_ADMIN".equals(r.path("code").asString())))
        .hasSize(1);
    var removed =
        results.stream().filter(r -> r.has("id")).findFirst().orElseThrow().get("id").asString();
    users.forEach(
        (id, actor) -> actor.send("GET", s + "members", "", "", id.equals(removed) ? 404 : 200));
  }

  @Test
  void accountLifecycle() throws Exception {
    try (var c = DriverManager.getConnection(jdbcUrl, "owner", ownerKey);
        var sql = c.createStatement()) {
      sql.execute(
          """
          insert into account select 'staff',password_hash,true from account where id='admin';
          insert into tenant values ('other','Other');
          insert into tenant_member values ('t','staff',false),('other','staff',false),('other','admin',false),('other','platform',true)
          """);
      var a = manager;
      var p = platformUser;
      var u = new Browser("staff");
      String firstSku = null;
      for (String t : List.of("t", "other")) {
        String path =
            "/shops/"
                + p.create(
                    "/platform/tenants/" + t + "/shops",
                    "name",
                    "team",
                    "code",
                    "team",
                    "initialAdminUserId",
                    "admin")
                + "/";
        u.send("GET", path + "orders", "", "", 404);
        a.post(
            path + "members", "userId", "staff", "role", t.equals("t") ? "finance" : "inventory");
        u.send("GET", path + "orders", "", "", t.equals("t") ? 200 : 403);
        u.send("GET", path + "metrics/inventory-risk", "", "", t.equals("t") ? 403 : 200);
        u.send("POST", path + "products", "{}", "no", 403);
        String category = a.create(path + "categories", "name", "coffee");
        String product = a.create(path + "products", "name", "coffee", "category", category);
        String sku =
            a.create(
                path + "skus",
                "name",
                "coffee",
                "code",
                "SAME",
                "productId",
                product,
                "price",
                "10",
                "cost",
                "2");
        if (firstSku == null) firstSku = sku;
        else u.send("GET", path + "skus/" + firstSku, "", "", 404);
        assertThat(u.get(path + "skus").at("/items/0/id").asString()).isEqualTo(sku);
      }
      assertThat(u.get("/shops").size()).isEqualTo(2);
      sql.execute("update account set active=false where id='staff'");
      u.send("GET", "/shops", "", "", 401);
      sql.execute("update account set active=true where id='staff'");
      u.send("GET", "/shops", "", "", 401);
      var fresh = new Browser("staff");
      fresh.get("/shops");
      sql.execute("update account set password_hash='disabled' where id='staff'");
      fresh.send("GET", "/shops", "", "", 401);
      assertThatThrownBy(() -> sql.execute("update account set active=false where id='admin'"))
          .isInstanceOf(SQLException.class)
          .hasMessageContaining("LAST_ADMIN");
    }
  }

  @Test
  void roleMatrixAndReplay() throws Exception {
    var a = manager;
    String s = managedShop(a, "matrix", "admin");
    var u = new Browser("reviewer");
    String cat = a.create(s + "categories", "name", "cat");
    String product = a.create(s + "products", "name", "tea", "category", cat);
    String payload =
        json.writeValueAsString(
            Map.of(
                "name", "tea", "code", "tea", "price", "5", "cost", "1.25", "productId", product));
    String sku = u.send("POST", s + "skus", payload, "saved", 201).get("id").asString();
    String stock = a.get(s + "inventory").at("/items/0/id").asString();
    var restock = a.create(s + "approvals", "kind", "restock", "targetId", stock, "after", 5);
    String ad = a.create(s + "ads", "name", "ad");
    var budget = a.create(s + "approvals", "kind", "budget", "targetId", ad, "after", 5);
    String vote = s + "approvals/" + restock + "/actions/approve";
    var allowed =
        Map.of(
            "operator",
                "categories products skus orders refunds customers promotions metrics/sales",
            "inventory",
                "categories products skus refunds inventory ledger purchase-tasks imports approvals"
                    + " receipts metrics/inventory-risk",
            "ads", "ads ad-days approvals receipts metrics/ads",
            "finance",
                "categories products skus orders refunds ads ad-days metrics/sales metrics/ads");
    int version = 1;
    for (String role : List.of("operator", "inventory", "ads", "finance")) {
      var update = Map.of("version", version++, "role", role, "active", true);
      var member =
          a.send(
              "PATCH",
              s + "members/reviewer",
              json.writeValueAsString(update),
              "switch-" + role,
              200);
      assertThat(member.path("canApprove").asBoolean()).isFalse();
      var visible = List.of(allowed.get(role).split(" "));
      for (String r :
          "categories products skus orders refunds inventory ledger purchase-tasks promotions ads customers imports members roles audit approvals receipts inspections ad-days metrics/ads metrics/inventory-risk metrics/sales"
              .split(" ")) u.send("GET", s + r, "", "", visible.contains(r) ? 200 : 403);
      u.get(s + "notices");
      u.send("POST", s + "skus", payload, "saved", 403);
      if (visible.contains("skus")) {
        boolean finance = role.equals("finance");
        assertThat(u.get(s + "skus/" + sku).has("cost")).isEqualTo(finance);
        assertThat(u.get(s + "skus?q=tea").at("/items/0").has("cost")).isEqualTo(finance);
      }
      if (role.equals("inventory")) {
        u.send("GET", s + "approvals/" + budget, "", "", 404);
        u.send("POST", vote, "{\"version\":1}", "inventory-vote", 403);
        a.send(
            "PATCH",
            s + "members/reviewer",
            json.writeValueAsString(
                Map.of("active", true, "role", role, "canApprove", true, "version", version++)),
            "delegate",
            200);
        u.send("POST", vote, "{\"version\":1}", "inventory-vote", 200);
        u.send(
            "POST",
            s + "approvals/" + budget + "/actions/approve",
            "{\"version\":1}",
            "wrong-kind",
            403);
      }
    }
    try (var c = DriverManager.getConnection(jdbcUrl, "owner", ownerKey);
        var q = c.createStatement()) {
      for (String table : List.of("audit", "operation")) {
        var rs =
            q.executeQuery("select count(*) from " + table + " where request_key='wrong-kind'");
        rs.next();
        assertThat(rs.getInt(1)).isZero();
      }
    }
  }

  @Test
  void permissions() {
    var admin = manager;
    var user = new Browser("reviewer");
    String s = managedShop(admin, "access", "operator");
    var ad = admin.create(s + "ads", "name", "Private");
    var budget = json.writeValueAsString(Map.of("kind", "budget", "targetId", ad, "after", "100"));
    user.send("POST", s + "approvals", budget, "blocked", 403);
    user.send("GET", s + "ads", "", "", 403);
    user.send("GET", s + "metrics/ads", "", "", 403);
    user.send("POST", s + "refunds/unknown/actions/receive", "{}", "blocked", 403);
    assertThat(admin.get(s + "approvals").path("total").asInt()).isZero();
    String member = s + "members/reviewer";
    user.get(s + "orders");
    admin.send("PATCH", member, "{\"role\":\"ads\",\"active\":true,\"version\":1}", "change", 200);
    user.send("GET", s + "orders", "", "", 403);
    String proposal = admin.send("POST", s + "approvals", budget, "new", 201).get("id").asString();
    String vote = s + "approvals/" + proposal + "/actions/approve";
    String body = "{\"version\":1}";
    user.send("POST", vote, body, "vote", 403);
    admin.send(
        "PATCH",
        member,
        "{\"role\":\"ads\",\"active\":true,\"canApprove\":true,\"version\":2}",
        "grant",
        200);
    assertApprovalFlag(user, s, true);
    user.send("POST", vote, body, "vote", 200);
    var own = user.send("POST", s + "approvals", budget, "own", 201);
    user.send(
        "POST",
        s + "approvals/" + own.path("id").asString() + "/actions/reject",
        body,
        "self",
        403);
    admin.send(
        "PATCH",
        member,
        "{\"role\":\"ads\",\"active\":true,\"version\":3,\"canApprove\":false}",
        "revoke",
        200);
    assertApprovalFlag(user, s, false);
    user.send("POST", vote, body, "vote", 403);
    admin.send("PATCH", member, "{\"role\":\"ads\",\"active\":false,\"version\":4}", "stop", 200);
    user.send("GET", s + "ads", "", "", 404);
  }

  private void assertApprovalFlag(Browser user, String path, boolean expected) {
    for (var shop : user.get("/shops")) {
      if (path.equals("/shops/" + shop.get("id").asString() + "/")) {
        assertThat(shop.has("canApprove")).isTrue();
        assertThat(shop.get("canApprove").asBoolean()).isEqualTo(expected);
        return;
      }
    }
    fail("Missing membership");
  }

  @Test
  void receiving() {
    var a = manager;
    var u = new Browser("reviewer");
    String s = managedShop(a, "receiving", "inventory");
    u.get(s + "refunds");
    u.send("GET", s + "customers", "", "", 403);
    u.send("GET", s + "refunds?orderId=unknown", "", "", 422);
    var cat = a.create(s + "categories", "name", "cat");
    var prod = a.create(s + "products", "name", "prod", "category", cat);
    var sku =
        a.create(
            s + "skus",
            "name",
            "sku",
            "productId",
            prod,
            "code",
            "sku",
            "price",
            "20",
            "cost",
            "6");
    var customer = a.create(s + "customers", "name", "Private");
    u.post(s + "imports", "csv", "skuId,onHand\n" + sku + ",1");
    var order =
        a.create(
            s + "orders",
            "customerId",
            customer,
            "items",
            List.of(Map.of("skuId", sku, "quantity", 1)));
    String cmd = s + "orders/" + order + "/actions/";
    a.post(cmd + "pay", "version", 1);
    String id = a.create(cmd + "refund", "version", 2, "description", "Private", "quantity", 1);
    String path = s + "refunds/" + id;
    var work = u.get(path);
    assertThat(work).isEqualTo(u.get(s + "refunds").at("/items/0"));
    assertThat(work.propertyNames())
        .containsExactlyInAnyOrder(
            "id",
            "version",
            "quantity",
            "status",
            "skuId",
            "warehouseId",
            "saleable",
            "receivedAt");
    String data = "{\"version\":1,\"condition\":\"SALEABLE\"}";
    var results =
        java.util.stream.IntStream.range(0, 12)
            .parallel()
            .mapToObj(i -> u.send("POST", path + "/actions/receive", data, "accept" + i, -1))
            .toList();
    assertThat(results.stream().filter(r -> r.has("id"))).hasSize(1);
    assertThat(results.stream().filter(r -> "ALREADY_RECEIVED".equals(r.path("code").asString())))
        .hasSize(11);
    var received = u.get(path);
    assertThat(received.propertyNames()).containsExactlyInAnyOrderElementsOf(work.propertyNames());
    assertThat(results).contains(received);
    assertThat(u.get(s + "inventory").at("/items/0/available").asInt()).isOne();
    assertLedger();
    verifyReturnDays(s);
  }

  private void verifyReturnDays(String path) {
    var store = app.getBean(Store.class);
    var tx = app.getBean(org.springframework.transaction.support.TransactionTemplate.class);
    tx.executeWithoutResult(
        status -> {
          store.scope("t", path.split("/")[2], "admin");
          // Shanghai midnight separates sale, refund and receipt into three business days.
          store.run("update orders set paid_at='2026-12-01 15:59:59+00'");
          store.run(
              "update refunds set created_at='2026-12-01 16:00:00+00', received_at='2026-12-02"
                  + " 16:00:00+00'");
          store.scalar("select refresh_sales()");
          assertThat(store.scalar("select count(*) from sales_day")).isEqualTo("3");
          assertThat(store.one("select * from sales_day where d='2026-12-01'").decimal("cost"))
              .isEqualByComparingTo("6");
          assertThat(store.one("select * from sales_day where d='2026-12-02'").decimal("revenue"))
              .isEqualByComparingTo("-20");
          assertThat(store.one("select * from sales_day where d='2026-12-03'").decimal("cost"))
              .isEqualByComparingTo("-6");
          store.run("update order_item set cost=null");
          store.scalar("select refresh_sales()");
          assertThat(store.scalar("select count(*) from sales_day where cost is null"))
              .isEqualTo("2");
          store.run("update order_item set cost=7");
          store.run("update orders set paid_at='2026-11-30 15:59:59+00'");
          store.scalar("select refresh_sales()");
          assertThat(store.scalar("select count(*) from sales_day where d='2026-12-01'"))
              .isEqualTo("0");
          assertThat(store.one("select * from sales_day where d='2026-11-30'").decimal("cost"))
              .isEqualByComparingTo("7");
          assertThat(store.one("select * from sales_day where d='2026-12-03'").decimal("cost"))
              .isEqualByComparingTo("-7");
          status.setRollbackOnly();
        });
  }

  @Test
  void trade() {
    var p = platformUser;
    var u = manager;
    String shops = "/platform/tenants/t/shops";
    String payload =
        json.writeValueAsString(
            Map.of("name", "Shop", "code", "demo", "initialAdminUserId", "admin"));
    for (String principal : List.of("admin", "reviewer", "stranger")) {
      new Browser(principal).send("POST", shops, payload, "illegal", 404);
    }
    var created = p.send("POST", shops, payload, "first", 201);
    assertThat(p.send("POST", shops, payload, "first", 201)).isEqualTo(created);
    p.send("POST", shops, payload.replace("demo", "other"), "first", 409);
    String s = "/shops/" + created.get("id").asString() + "/";
    p.send("GET", s + "products", "", "", 404);
    String cat = u.create(s + "categories", "name", "Coffee");
    String product = u.create(s + "products", "name", "Brew", "category", cat);
    String sku =
        u.create(
            s + "skus",
            "name",
            "Large",
            "code",
            "COFFEE",
            "productId",
            product,
            "price",
            "15.00",
            "cost",
            "5.00");
    String customer = u.create(s + "customers", "name", "Amy");
    u.post(s + "imports", "csv", "skuId,onHand\n" + sku + ",10");
    String second =
        p.create(shops, "code", "second", "initialAdminUserId", "admin", "name", "Shop2");
    var secondPath = "/shops/" + second + "/";
    u.send("GET", secondPath + "skus/" + sku, "", "", 404);
    assertThat(u.get(secondPath + "inventory").get("total").asInt()).isZero();
    u.send(
        "POST",
        secondPath + "imports",
        json.writeValueAsString(Map.of("csv", "skuId,onHand\n" + sku + ",1")),
        "foreign",
        422);
    for (int i = 0; i < 5; i++) {
      assertThat(u.get(s + "categories").get("total").asInt()).isOne();
      assertThat(u.get(secondPath + "categories").get("total").asInt()).isZero();
    }
    String body =
        json.writeValueAsString(
            Map.of("customerId", customer, "items", List.of(Map.of("skuId", sku, "quantity", 1))));
    var order = u.send("POST", s + "orders", body, "buy", 201);
    assertThat(u.send("POST", s + "orders", body, "buy", 201)).isEqualTo(order);
    String actions = s + "orders/" + order.get("id").asString() + "/actions/";
    u.post(actions + "pay", "version", 1);
    u.send("POST", actions + "cancel", "{}", "cancel", 409);
    u.post(actions + "fulfill", "version", 2);
    String refund =
        singleWinner(
            u, actions + "refund", "{\"quantity\":1,\"version\":3,\"description\":\"return\"}");
    u.send("POST", actions + "refund", "{\"quantity\":1,\"version\":4}", "excess", 409);
    String receive = s + "refunds/" + refund + "/actions/receive";
    u.post(receive, "version", 1, "condition", "SALEABLE");
    u.send("POST", receive, "{}", "repeat", 409);
    assertThat(u.get(s + "inventory").at("/items/0/available").asInt()).isEqualTo(10);
    u.post(s + "members", "userId", "reviewer", "role", "admin");
    String ad = u.create(s + "ads", "name", "Test");
    String proposal = u.create(s + "approvals", "kind", "budget", "targetId", ad, "after", "300");
    String command = s + "approvals/" + proposal + "/actions/";
    u.send("POST", command + "approve", "{}", "self", 403);
    var other = new Browser("reviewer");
    assertThat(singleWinner(other, command + "approve", "{\"version\":1}")).isEqualTo(proposal);
    var receipt = other.post(command + "execute", "version", 2);
    assertThat(other.post(command + "execute", "version", 2)).isEqualTo(receipt);
    assertThat(u.get(s + "ads/" + ad).get("budget").asString()).isEqualTo("300.00");
    u.get(s + "metrics/sales");
    u.get(s + "metrics/ads");
    u.get(s + "metrics/inventory-risk");
    new Browser("stranger").send("GET", s + "orders", "", "", 404);
    var shared =
        java.util.stream.IntStream.range(0, 100)
            .parallel()
            .mapToObj(i -> u.send("POST", s + "orders", body, "same", 201).path("id").asString())
            .distinct()
            .toList();
    assertThat(shared).hasSize(1);
    u.post(s + "orders/" + shared.getFirst() + "/actions/cancel", "version", 1);
    var codes =
        java.util.stream.IntStream.range(0, 100)
            .parallel()
            .mapToObj(
                i -> {
                  var r = u.send("POST", s + "orders", body, "parallel" + i, -1);
                  return r.has("id") ? "ok" : r.path("code").asString();
                })
            .toList();
    assertThat(Collections.frequency(codes, "ok")).isEqualTo(10);
    assertThat(Collections.frequency(codes, "INVENTORY_INSUFFICIENT")).isEqualTo(90);
    assertThat(u.get(s + "inventory").at("/items/0/available").asInt()).isZero();
    var waiting = u.get(s + "orders?status=PENDING_PAYMENT").at("/items/0/id").asString();
    var race =
        List.of("pay", "cancel").parallelStream()
            .map(
                a ->
                    u.send(
                        "POST",
                        s + "orders/" + waiting + "/actions/" + a,
                        "{\"version\":1}",
                        "race-" + a,
                        -1))
            .toList();
    assertThat(race.stream().filter(r -> r.has("id")).count()).isOne();
    assertThat(race.stream().filter(r -> r.has("code")).count()).isOne();
    assertLedger();
    var events = app.getBean(PaymentEvents.class);
    int seen = 0;
    for (var claim = events.claim(); claim != null; claim = events.claim()) {
      var meta =
          app.getBean(Store.class)
              .one("select shop_id,order_id,recipient from payment_event where id=?", claim.id());
      String inbox = "/shops/" + meta.get("shopId") + "/notices";
      boolean mine = meta.str("recipient").equals("admin");
      Browser recipient = mine ? u : other;
      int adminBefore = u.get(inbox).path("total").asInt();
      int before = recipient.get(inbox).path("total").asInt();
      String foreignInbox = secondPath + "notices";
      int foreignBefore = u.get(foreignInbox).path("total").asInt();
      for (int n = 0; n < 5; n++) {
        events.consume(claim.id());
        if (!mine) assertThat(u.get(inbox).path("total").asInt()).isEqualTo(adminBefore);
        assertThat(recipient.get(inbox).path("total").asInt()).isEqualTo(before + 1);
        assertThat(u.get(foreignInbox).path("total").asInt()).isEqualTo(foreignBefore);
      }
      assertThat(recipient.get(inbox).path("total").asInt()).isEqualTo(before + 1);
      assertThat(events.markSent(claim)).isTrue();
      assertThat(events.markSent(claim)).isFalse();
      if (meta.str("orderId").equals(order.path("id").asString())) seen++;
    }
    assertThat(seen).isOne();
  }

  private void assertLedger() {
    try (var c = DriverManager.getConnection(jdbcUrl, "owner", ownerKey);
        var q = c.createStatement()) {
      var rs =
          q.executeQuery(
              """
              select count(*) from inventory i where
              i.on_hand<>(select coalesce(sum(on_hand_delta),0) from ledger where inventory_id=i.id)
              or i.reserved<>(select coalesce(sum(reserved_delta),0) from ledger where inventory_id=i.id)
              or i.reserved<>(select coalesce(sum(quantity),0) from order_item l join orders o on o.id=l.order_id
                  where l.inventory_id=i.id and o.status='PENDING_PAYMENT')
              """);
      rs.next();
      assertThat(rs.getInt(1)).isZero();
    } catch (SQLException e) {
      throw new AssertionError(e);
    }
  }

  @Test
  void permissionAndAccountingBoundaries() throws Exception {
    var p = platformUser;
    var u = manager;
    String shop =
        p.create(
            "/platform/tenants/t/shops",
            "code",
            "fixtures",
            "name",
            "fixture",
            "initialAdminUserId",
            "admin");
    String s = "/shops/" + shop + "/";
    u.send(
        "PATCH",
        s + "members/admin",
        json.writeValueAsString(Map.of("active", false, "role", "admin", "version", 1)),
        "disable",
        409);
    var bad =
        Map.of(
            "name",
            "x",
            "funding",
            "MERCHANT",
            "discount",
            "1",
            "start",
            "bad",
            "end",
            "2026-01-01");
    u.send("POST", s + "promotions", json.writeValueAsString(bad), "bad-date", 422);
    var store = app.getBean(Store.class);
    var tx = app.getBean(org.springframework.transaction.support.TransactionTemplate.class);
    tx.executeWithoutResult(
        t -> {
          store.scope("t", shop, "admin");
          var ad = store.one("insert into ads(name) values('campaign') returning *");
          store.run(
              """
              insert into ad_days(campaign_id,business_date,spend,revenue,impressions,clicks,conversions)
              values(?,'2026-12-01',1000,1500,100,25,5),(?,'2026-12-02',3000,10500,100,15,3)
              """,
              ad.id(),
              ad.id());
          store.run("insert into operating_cost(business_date,amount) values('2026-12-01',250)");
        });
    var ads = u.get(s + "metrics/ads?asOf=2026-12-05");
    assertThat(ads.path("roas").asString()).isEqualTo("3.000000");
    var sales = u.get(s + "metrics/sales?asOf=2026-12-05");
    assertThat(new java.math.BigDecimal(sales.at("/current/profit").asString()))
        .isEqualByComparingTo("-4250");
    assertThat(sales.at("/current/margin").isNull()).isTrue();

    try (var c = store.jdbc().getDataSource().getConnection();
        var st = c.createStatement()) {
      c.setAutoCommit(false);
      for (boolean rollback : List.of(false, true, false, true)) {
        st.execute(
            "select set_config('app.tenant','t',true),set_config('app.shop','"
                + UUID.fromString(shop)
                + "',true)");
        assertThat(st.executeQuery("select from ads").next()).isTrue();
        if (rollback) c.rollback();
        else c.commit();
        assertThat(st.executeQuery("select from ads").next()).isFalse();
        c.commit();
      }
    }
  }

  @Test
  void expiredCannotPay() throws Exception {
    var p = platformUser;
    var u = manager;
    String shop =
        p.create(
            "/platform/tenants/t/shops",
            "code",
            "expires",
            "name",
            "expire",
            "initialAdminUserId",
            "admin");
    String s = "/shops/" + shop + "/";
    String cat = u.create(s + "categories", "name", "test");
    String spu = u.create(s + "products", "name", "test", "category", cat);
    String sku =
        u.create(s + "skus", "name", "test", "productId", spu, "price", "3.50", "code", "C");
    String customer = u.create(s + "customers", "name", "A");
    u.post(s + "imports", "csv", "skuId,onHand\n" + sku + ",6");
    var items = List.of(Map.of("skuId", sku, "quantity", 3));
    String order = u.create(s + "orders", "customerId", customer, "items", items);
    try (var c = DriverManager.getConnection(jdbcUrl, "owner", ownerKey);
        var st =
            c.prepareStatement(
                "update orders set expires_at=now()-interval '1 second' where id=?")) {
      st.setString(1, order);
      st.executeUpdate();
    }
    u.send(
        "POST",
        s + "orders/" + order + "/actions/pay",
        json.writeValueAsString(Map.of("version", 1)),
        "late",
        409);
    app.getBean(Expiry.class).sweep();
    app.getBean(Expiry.class).sweep();
    assertThat(u.get(s + "orders/" + order).path("status").asString()).isEqualTo("CLOSED");
    assertThat(u.get(s + "inventory").at("/items/0/available").asInt()).isEqualTo(6);
    String order2 = u.create(s + "orders", "customerId", customer, "items", items);
    u.post(s + "orders/" + order2 + "/actions/pay", "version", 1);
    assertThat(u.get(s + "metrics/sales").path("integrity").asString()).isEqualTo("MISSING_COST");
    assertThat(u.get(s + "metrics/sales").at("/current/reason").asString())
        .isEqualTo("MISSING_COST");
    assertLedger();
  }

  @Test
  void referenceMetrics() throws Exception {
    var p = platformUser;
    var u = manager;
    String shop =
        p.create(
            "/platform/tenants/t/shops",
            "code",
            "reference",
            "name",
            "reference",
            "initialAdminUserId",
            "admin");
    String s = "/shops/" + shop + "/";
    String cat = u.create(s + "categories", "name", "case");
    String spu = u.create(s + "products", "name", "case", "category", cat);
    String customer = u.create(s + "customers", "name", "Buyer");
    String ad = u.create(s + "ads", "name", "plan");
    var store = app.getBean(Store.class);
    var tx = app.getBean(org.springframework.transaction.support.TransactionTemplate.class);
    for (int i = 0; i < 2; i++) {
      boolean current = i == 1;
      String sku =
          u.create(
              s + "skus",
              "name",
              "sku" + i,
              "code",
              "fixture" + i,
              "productId",
              spu,
              "price",
              current ? "120000" : "100000",
              "cost",
              current ? "77000" : "65000");
      u.post(s + "imports", "csv", "skuId,onHand\n" + sku + ",2");
      String order =
          u.create(
              s + "orders",
              "customerId",
              customer,
              "items",
              List.of(Map.of("skuId", sku, "quantity", 1)));
      u.post(s + "orders/" + order + "/actions/pay", "version", 1);
      var day = java.time.LocalDate.parse(current ? "2026-12-05" : "2026-11-28");
      tx.executeWithoutResult(
          status -> {
            store.scope("t", shop, "admin");
            store.run(
                "update orders set paid_at=?::date+interval '4 hours' where id=?", day, order);
            store.run(
                "insert into operating_cost(business_date,amount) values(?,?)",
                day,
                current ? 10000 : 5000);
            store.run(
                """
                insert into ad_days(campaign_id,business_date,spend,revenue,impressions,clicks,conversions)
                values(?,?,?,0,0,0,0)
                """,
                ad,
                day,
                current ? 18000 : 10000);
          });
    }
    var sales = u.get(s + "metrics/sales?asOf=2026-12-05");
    assertThat(new java.math.BigDecimal(sales.at("/current/profit").asString()))
        .isEqualByComparingTo("15000");
    assertThat(new java.math.BigDecimal(sales.at("/previous/profit").asString()))
        .isEqualByComparingTo("20000");
    assertThat(sales.at("/current/margin").asString()).isEqualTo("0.125000");
    assertThat(sales.at("/previous/margin").asString()).isEqualTo("0.200000");
    assertThat(sales.path("daily").size()).isEqualTo(14);
    assertThat(sales.at("/interval/start").asString()).isEqualTo("2026-11-29");
    assertThat(sales.at("/interval/endExclusive").asString()).isEqualTo("2026-12-06");
    assertThat(sales.at("/comparison/start").asString()).isEqualTo("2026-11-22");
    assertThat(sales.at("/comparison/endExclusive").asString()).isEqualTo("2026-11-29");
    assertThat(sales.path("integrity").asString()).isEqualTo("COMPLETE");
    String version = sales.path("dataVersion").asString();
    Runnable refresh =
        () ->
            tx.executeWithoutResult(
                status -> {
                  store.scope("t", shop, "admin");
                  store.scalar("select refresh_sales()");
                  assertThat(store.scalar("select count(*) from sales_dirty")).isEqualTo("0");
                  assertThat(store.scalar("select count(*) from sales_day")).isEqualTo("2");
                });
    refresh.run();
    refresh.run();
    assertThat(u.get(s + "metrics/sales?asOf=2026-12-05").path("daily"))
        .isEqualTo(sales.path("daily"));
    assertThat(version).isNotBlank();
    assertThat(u.get(s + "metrics/sales?asOf=2026-12-05").path("dataVersion").asString())
        .isEqualTo(version);
    tx.executeWithoutResult(
        status -> {
          store.scope("t", shop, "admin");
          store.run("insert into operating_cost(business_date,amount) values('2026-12-05',10)");
        });
    var revised = u.get(s + "metrics/sales?asOf=2026-12-05");
    assertThat(revised.path("dataVersion").asString()).isNotEqualTo(version);
    assertThat(new java.math.BigDecimal(revised.at("/current/profit").asString()))
        .isEqualByComparingTo("14990");
    tx.executeWithoutResult(
        status -> {
          store.scope("t", shop, "admin");
          store.scalar("select refresh_sales()");
          status.setRollbackOnly();
        });
    assertThat(u.get(s + "metrics/sales?asOf=2026-12-05").path("daily"))
        .isEqualTo(revised.path("daily"));
    refresh.run();
    assertThat(u.get(s + "metrics/sales?asOf=2026-12-05").path("dataVersion"))
        .isEqualTo(revised.path("dataVersion"));
    tx.executeWithoutResult(
        status -> {
          store.scope("t", "unrelated", "admin");
          assertThat(store.scalar("select count(*) from sales_day")).isEqualTo("0");
        });
  }

  @Test
  void concurrentSalesCorrection() throws Exception {
    var shop = fixture("daily-race", "operator").path().split("/")[2];
    var store = app.getBean(Store.class);
    var tx = app.getBean(org.springframework.transaction.support.TransactionTemplate.class);
    Runnable scope = () -> store.scope("t", shop, "admin");
    String insert = "insert into operating_cost(business_date,amount) values('2026-12-05',?)";
    tx.executeWithoutResult(
        status -> {
          scope.run();
          store.run(insert, 10);
          store.scalar("select refresh_sales()");
          java.util.concurrent.CompletableFuture.runAsync(
                  () ->
                      tx.executeWithoutResult(
                          other -> {
                            scope.run();
                            assertThat(store.scalar("select refresh_sales()")).isEqualTo("f");
                            store.run(insert, 5);
                          }))
              .orTimeout(10, java.util.concurrent.TimeUnit.SECONDS)
              .join();
          assertThat(store.scalar("select count(*) from sales_dirty")).isEqualTo("1");
        });
    String path = "/shops/" + shop + "/metrics/sales?asOf=2026-12-05";
    var live = manager.get(path);
    assertThat(new java.math.BigDecimal(live.at("/current/profit").asString()))
        .isEqualByComparingTo("-15");
    tx.executeWithoutResult(
        status -> {
          scope.run();
          store.scalar("select refresh_sales()");
        });
    assertThat(manager.get(path).path("daily")).isEqualTo(live.path("daily"));
    tx.executeWithoutResult(
        status -> {
          scope.run();
          var random = new Random(106);
          for (int i = 0; i < 40; i++) {
            store.run(
                "insert into operating_cost(business_date,amount) values(date '2026-12-01'+?,?)",
                random.nextInt(14),
                random.nextInt(1000) + 1);
            store.scalar("select refresh_sales()");
            assertThat(
                    store.scalar(
                        """
                        with expected as (select * from sales_truth('-infinity','infinity')),
                        actual as (select d,gmv,revenue,cost,spend,expense from sales_day)
                        select count(*) from ((table actual except table expected) union all
                        (table expected except table actual)) diff
                        """))
                .as("correction %s", i)
                .isEqualTo("0");
          }
        });
  }

  @Test
  void hourlyRiskMatchesExactWindow() {
    var f = fixture("risk-window", "operator");
    var order =
        manager
            .send("POST", f.path() + "orders", f.buy(4), "risk-window", 201)
            .get("id")
            .asString();
    manager.post(f.path() + "orders/" + order + "/actions/pay", "version", 1);
    var store = app.getBean(Store.class);
    var tx = app.getBean(org.springframework.transaction.support.TransactionTemplate.class);
    tx.executeWithoutResult(
        status -> {
          store.scope("t", f.path().split("/")[2], "admin");
          assertThat(store.scalar("select sum(n) from order_counts")).isEqualTo("1");
          for (int seconds : new int[] {0, 1, 3601, 1209599, 1209600, 1209601, -1, 86400}) {
            store.run(
                "update orders set paid_at=now()-?*interval '1 second' where id=?", seconds, order);
            for (int refunded : new int[] {0, 2, 4}) {
              store.run("update order_item set refunded=? where order_id=?", refunded, order);
              String expected =
                  store.scalar(
                      "select coalesce(sum(quantity-refunded),0) from order_item i join orders o on"
                          + " o.id=i.order_id where paid_at between now()-interval '14 days' and"
                          + " now()");
              assertThat(
                      store.scalar(
                          "select coalesce(sum(units),0) from risk_tick where paid_at between"
                              + " now()-interval '14 days' and now()"))
                  .isEqualTo(expected);
              assertThat(store.scalar("select units from inventory_risk"))
                  .as("seconds %d refund %d", seconds, refunded)
                  .isEqualTo(expected);
            }
          }
          status.setRollbackOnly();
        });
    tx.executeWithoutResult(
        status -> {
          store.scope("t", f.path().split("/")[2], "admin");
          assertThat(store.scalar("select units from inventory_risk")).isEqualTo("4");
          store.scope("t", "another", "admin");
          assertThat(store.scalar("select count(*) from risk_tick")).isEqualTo("0");
          assertThat(store.scalar("select count(*) from risk_hour")).isEqualTo("0");
          assertThat(store.scalar("select count(*) from order_counts")).isEqualTo("0");
        });
  }

  @Test
  void securityFailuresUseContract() throws Exception {
    var anon = HttpClient.newHttpClient();
    for (String method : List.of("GET", "POST")) {
      var response =
          anon.send(
              HttpRequest.newBuilder(URI.create(root + "/api/v1/shops"))
                  .method(method, HttpRequest.BodyPublishers.noBody())
                  .build(),
              HttpResponse.BodyHandlers.ofString());
      boolean get = method.equals("GET");
      assertThat(response.statusCode()).isEqualTo(get ? 401 : 403);
      var body = json.readTree(response.body());
      assertThat(body.path("code").asString()).isEqualTo(get ? "UNAUTHENTICATED" : "CSRF_INVALID");
      assertThat(body.path("requestId").asString())
          .isEqualTo(response.headers().firstValue("X-Request-Id").orElseThrow());
      assertThat(body.path("retryable").asBoolean()).isFalse();
    }
    var client = new Browser("stranger");
    client.send("POST", "/auth/logout", "", "", 204);
    client.csrf = client.get("/auth/session").path("csrf").asString();
    var denied = client.send("POST", "/auth/login", "username=stranger&password=wrong", "", 401);
    assertThat(denied.path("code").asString()).isEqualTo("INVALID_CREDENTIALS");
  }

  @Test
  void sessionAndScope() throws Exception {
    var client = HttpClient.newHttpClient();
    for (String path : List.of("/actuator/health", "/api/v1/auth/session", "/api/v1/shops")) {
      var result =
          client.send(
              HttpRequest.newBuilder(URI.create(root + path)).GET().build(),
              HttpResponse.BodyHandlers.ofString());
      assertThat(result.statusCode())
          .as(path + result.body())
          .isEqualTo(path.endsWith("shops") ? 401 : 200);
    }
  }

  record Fixture(String path, String category, String product, String sku, String customer) {
    String buy(int n) {
      return json.writeValueAsString(
          Map.of("customerId", customer, "items", List.of(Map.of("skuId", sku, "quantity", n))));
    }
  }

  Fixture fixture(String code, String role) {
    var s = managedShop(manager, code, role);
    var cat = manager.create(s + "categories", "name", "Drinks");
    var product = manager.create(s + "products", "name", "Tea", "category", cat);
    var sku =
        manager.create(
            s + "skus",
            "productId",
            product,
            "code",
            "Tea",
            "name",
            "Tea",
            "price",
            "5",
            "cost",
            "2");
    manager.post(s + "imports", "csv", "skuId,onHand\n" + sku + ",90");
    var customer = manager.create(s + "customers", "name", "Client");
    return new Fixture(s, cat, product, sku, customer);
  }

  @Test
  void lifecycle() {
    var f = fixture("lifecycle", "operator");
    String s = f.path, customer = s + "customers/" + f.customer;
    var op = new Browser("reviewer");
    String data = "{\"status\":\"INACTIVE\",\"contact\":\"private\",\"version\":1}";
    assertThat(op.get(s + "metrics/sales").path("integrity").asString()).isEqualTo("RESTRICTED");
    var edited = op.send("PATCH", customer, data, "stop", 200);
    assertThat(edited.path("contact").asString()).isEqualTo("***");
    assertThat(op.send("PATCH", customer, data, "stop", 200)).isEqualTo(edited);
    op.send("PATCH", customer, data, "stale", 409);
    op.send("POST", s + "orders", f.buy(1), "inactive", 409);
    op.send("PATCH", customer, "{\"status\":\"ACTIVE\",\"version\":2}", "resume", 200);
    String order = op.send("POST", s + "orders", f.buy(3), "normal", 201).get("id").asString();
    var path = s + "orders/" + order;
    op.post(path + "/actions/pay", "version", 1);
    manager.send(
        "PATCH",
        s + "skus/" + f.sku,
        "{\"price\":\"9\",\"cost\":\"4\",\"version\":1}",
        "price",
        200);
    String prices = s + "skus/" + f.sku + "/prices";
    assertThat(manager.get(prices).path("items").size()).isEqualTo(2);
    assertThat(op.get(prices).toString()).doesNotContain("\"cost\"");
    assertThat(manager.get(path).at("/items/0/cost").asString()).isEqualTo("2.0000");
    op.post(path + "/actions/refund", "version", 2, "quantity", 1, "description", "return");
    var detail = op.get(path);
    assertThat(detail.at("/items/0/fulfillable").asInt()).isEqualTo(2);
    assertThat(detail.at("/refunds/0/amount").asString()).isEqualTo("5.00");
    assertThat(op.get(customer).path("amount").asString()).isEqualTo("10.00");
    op.post(path + "/actions/fulfill", "version", 3);
    assertThat(op.get(path).at("/items/0/fulfillable").asInt()).isZero();
    assertLedger();
  }

  @Test
  void unavailableLines() {
    var f = fixture("rollback", "operator");
    String s = f.path;
    var other =
        manager.create(
            s + "skus", "productId", f.product, "name", "Empty", "code", "Empty", "price", "5");
    String body =
        json.writeValueAsString(
            Map.of(
                "customerId",
                f.customer,
                "items",
                List.of(
                    Map.of("skuId", f.sku, "quantity", 2), Map.of("skuId", other, "quantity", 1))));
    manager.send("POST", s + "orders", body, "multi", 409);
    assertThat(manager.get(s + "orders").get("total").asInt()).isZero();
    assertThat(manager.get(s + "ledger").get("total").asInt()).isOne();
    manager.send(
        "POST",
        s + "orders",
        body.replace(other, f.sku).replace("\"quantity\":2", "\"quantity\":1000000000"),
        "qty",
        422);
    for (var entry :
        Map.of("categories", f.category, "products", f.product, "skus", f.sku).entrySet()) {
      String url = s + entry.getKey() + "/" + entry.getValue();
      manager.send("PATCH", url, "{\"version\":1,\"status\":\"INACTIVE\"}", "off", 200);
      manager.send("POST", s + "orders", f.buy(1), entry.getKey(), 409);
      manager.send("PATCH", url, "{\"version\":2,\"status\":\"ACTIVE\"}", "on", 200);
    }
    assertLedger();
  }

  @Test
  void replenishment() {
    var f = fixture("replenish", "inventory");
    String s = f.path, risk = s + "metrics/inventory-risk";
    var u = new Browser("reviewer");
    assertThat(u.get(risk).at("/0/risk").asString()).isEqualTo("NO_SALES");
    var order = manager.send("POST", s + "orders", f.buy(70), "buy70", 201).get("id").asString();
    manager.post(s + "orders/" + order + "/actions/pay", "version", 1);
    assertThat(u.get(risk).at("/0/suggested").isNull()).isTrue();
    u.send("GET", risk + "?leadDays=0", "", "", 422);
    String query = risk + "?leadDays=7&safetyDays=2";
    var stock = u.get(s + "inventory").at("/items/0/id").asString();
    var approval = u.create(s + "approvals", "kind", "restock", "targetId", stock, "after", 10);
    var cmd = s + "approvals/" + approval + "/actions/";
    manager.post(cmd + "approve", "version", 1);
    manager.post(cmd + "execute", "version", 2);
    String task = s + "purchase-tasks/" + u.get(s + "purchase-tasks").at("/items/0/id").asString();
    var first = u.get(query).get(0);
    assertThat(first.path("uncertain").asInt()).isEqualTo(10);
    assertThat(first.path("suggested").asInt()).isEqualTo(25);
    var today = java.time.LocalDate.now(java.time.ZoneId.of("Asia/Shanghai"));
    for (int i = 1; i <= 2; i++) {
      var date = today.plusDays(i == 1 ? 10 : 2);
      var payload = json.writeValueAsString(Map.of("version", i, "expectedDate", date.toString()));
      u.send("PATCH", task, payload, "eta" + i, 200);
      u.send("PATCH", task, payload, "stale" + i, 409);
      assertThat(u.get(risk).at("/0/uncertain").asInt()).isEqualTo(10);
      var advice = u.get(query).get(0);
      assertThat(advice.get("coverage").asDouble()).isEqualTo(4);
      assertThat(advice.path("timely").asInt()).isEqualTo(i == 1 ? 0 : 10);
      assertThat(advice.path("suggested").asInt()).isEqualTo(i == 1 ? 25 : 15);
    }
    u.post(task + "/actions/receive", "version", 3);
    u.send("PATCH", task, "{\"version\":4,\"expectedDate\":null}", "late", 409);
    var after = u.get(query).get(0);
    assertThat(after.get("available").asInt()).isEqualTo(30);
    assertThat(after.get("timely").asInt()).isZero();
    assertThat(after.get("suggested").asInt()).isEqualTo(15);
    assertLedger();
  }

  @Test
  void exhaustedEvents() throws Exception {
    var f = fixture("outbox", "operator");
    String path = f.path + "delivery-failures";
    var other = new Browser("reviewer");
    assertThat(manager.get(path).get("total").asInt()).isZero();
    other.send("GET", path, "", "", 403);
    String foreign = managedShop(manager, "otheroutbox", "operator");
    try (var c = DriverManager.getConnection(jdbcUrl, "owner", ownerKey);
        var sql =
            c.prepareStatement(
                "update payment_event set ready_at=now()+interval '1"
                    + " hour',lease_version=10,attempts=10 where order_id=? returning id")) {
      for (boolean consumed : List.of(false, true)) {
        String order =
            manager
                .send("POST", f.path + "orders", f.buy(1), "buy-" + consumed, 201)
                .get("id")
                .asString();
        manager.post(f.path + "orders/" + order + "/actions/pay", "version", 1);
        sql.setString(1, order);
        String id;
        try (var rs = sql.executeQuery()) {
          assertThat(rs.next()).isTrue();
          id = rs.getString(1);
        }
        var events = app.getBean(PaymentEvents.class);
        if (consumed) events.consume(id);
        String action = "delivery-failures/" + id + "/actions/retry";
        String retry = f.path + action;
        String body = "{\"version\":10,\"reason\":\"broker recovered\"}";
        manager.send("POST", retry, body, "live", 409);
        try (var mature =
            c.prepareStatement(
                "update payment_event set ready_at=now()-interval '1 minute' where id=?")) {
          mature.setString(1, id);
          mature.executeUpdate();
        }
        assertThat(manager.get(path).at("/items/0/consumed").asBoolean()).isEqualTo(consumed);
        other.send("POST", retry, body, "denied", 403);
        manager.send("POST", foreign + action, body, "foreign", 404);
        manager.send("POST", retry, "{\"version\":10}", "invalid", 422);
        var keys = List.of("retry-a", "retry-b");
        var result =
            keys.parallelStream().map(key -> manager.send("POST", retry, body, key, -1)).toList();
        var winner = result.stream().filter(r -> r.has("id")).findFirst().orElseThrow();
        assertThat(result.stream().filter(r -> r.has("code"))).hasSize(1);
        assertThat(winner.get("status").asString()).isEqualTo(consumed ? "RECONCILED" : "QUEUED");
        assertThat(manager.send("POST", retry, body, keys.get(result.indexOf(winner)), 200))
            .isEqualTo(winner);
        assertThat(events.markSent(new PaymentEvents.Claim(id, 10))).isFalse();
        assertThat(manager.get(path).get("total").asInt()).isZero();
        var state =
            app.getBean(Store.class)
                .one(
                    "select lease_version,attempts,sent_at is not null sent from payment_event"
                        + " where id=?",
                    id);
        assertThat(state.number("leaseVersion")).isEqualTo(11);
        assertThat(state.get("sent")).isEqualTo(consumed);
        if (!consumed) assertThat(state.number("attempts")).isZero();
      }
    }
    assertThat(manager.get(f.path + "inventory").at("/items/0/onHand").asInt()).isEqualTo(88);
    assertLedger();
  }
}
