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
  }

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

  @Test
  void trade() {
    var p = new Browser("platform");
    var u = new Browser("admin");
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
              .one("select shop_id,order_id from payment_event where id=?", claim.id());
      String inbox = "/shops/" + meta.get("shopId") + "/notices";
      int before = u.get(inbox).path("total").asInt();
      String foreignInbox = secondPath + "notices";
      int foreignBefore = u.get(foreignInbox).path("total").asInt();
      for (int n = 0; n < 5; n++) {
        events.consume(claim.id());
        assertThat(u.get(inbox).path("total").asInt()).isEqualTo(before + 1);
        assertThat(u.get(foreignInbox).path("total").asInt()).isEqualTo(foreignBefore);
      }
      assertThat(u.get(inbox).path("total").asInt()).isEqualTo(before + 1);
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
    var p = new Browser("platform");
    var u = new Browser("admin");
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
    var p = new Browser("platform");
    var u = new Browser("admin");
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
    assertThat(u.get(s + "metrics/sales").at("/current/reason").asString())
        .isEqualTo("MISSING_COST");
    assertLedger();
  }

  @Test
  void referenceMetrics() throws Exception {
    var p = new Browser("platform");
    var u = new Browser("admin");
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
}
