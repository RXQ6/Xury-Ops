package com.xury.ops;

import static org.assertj.core.api.Assertions.*;

import java.math.*;
import java.util.*;
import net.jqwik.api.*;
import net.jqwik.api.constraints.IntRange;

class InvariantTest {
  @Property(tries = 50)
  void localLoginLimitDoesNotDependOnRedis(@ForAll @IntRange(min = 1, max = 45) int count)
      throws Exception {
    var limit = new LoginLimit(null);
    for (int i = 1; i <= count; i++) {
      assertThat(limit.allowed("xury:login:5:A", 5)).isEqualTo(i <= 30);
    }
    assertThat(limit.allowed("xury:login:5:B", 5)).isTrue();
    assertThat(limit.allowed("xury:login:6:A", 6)).isTrue();
  }

  @Property
  void malformedDateIsClientError(@ForAll String prefix) {
    assertThatThrownBy(() -> new Input(Map.of("start", prefix + "!")).date("start"))
        .isInstanceOfSatisfying(Problem.class, e -> assertThat(e.status).isEqualTo(422));
  }

  @Property
  void membershipsDoNotGrantPlatformPrivileges(@ForAll boolean platform, @ForAll boolean active) {
    assertThat(Directory.eligibleForShop(active, platform)).isEqualTo(active && !platform);
  }

  @Property
  void decimalIsExact(@ForAll @IntRange(min = 0, max = 9999999) int cents) {
    var m = BigDecimal.valueOf(cents, 2);
    assertThat(Row.convert(m)).isEqualTo(m.toPlainString());
    assertThat(new Input(Map.of("price", m.toPlainString())).amount("price")).isEqualTo(m);
  }

  @Property
  void malformedAmountsNeverRound(@ForAll @IntRange(min = 1, max = 9999999) int n) {
    for (String amount : List.of("-" + n, n + ".001", n + "e2", n + " USD")) {
      assertThatThrownBy(() -> new Input(Map.of("price", amount)).amount("price"))
          .isInstanceOf(Problem.class);
    }
  }

  @Property
  void noCostLeak(@ForAll @IntRange(min = 0, max = 9999999) int n, @ForAll boolean authorized) {
    Row r = new Row();
    r.put("gmv", "20.00");
    r.put("revenue", "20.00");
    r.put("cost", String.valueOf(n));
    r.put("spend", "0");
    r.put("expense", "0");
    Row totals = Metrics.period(List.of(r), authorized);
    for (var result : List.of(r, totals)) {
      if (!authorized) {
        assertThat(result.get("profit")).isNull();
        assertThat(result.get("margin")).isNull();
        assertThat(result.get("cost")).isNull();
      } else assertThat(result.decimal("profit")).isEqualByComparingTo(BigDecimal.valueOf(20L - n));
    }
  }

  @Property
  void splitConservesWhole(
      @ForAll @IntRange(min = 1, max = 500) int units,
      @ForAll @IntRange(min = 1, max = 10000) int raw,
      @ForAll @IntRange(min = 0, max = 999999999) int cents) {
    int q = raw % units;
    var total = BigDecimal.valueOf(cents, 2);
    var first = q == 0 ? BigDecimal.ZERO : Money.slice(total, units, 0, q);
    assertThat(first.add(Money.slice(total, units, q, units - q))).isEqualByComparingTo(total);
    assertThatThrownBy(() -> Money.slice(total, units, q, units - q + 1))
        .isInstanceOf(Problem.class);
  }

  @Example
  void missingCostIsNotZero() {
    Row r = new Row();
    r.put("gmv", "0");
    r.put("revenue", "0");
    r.put("spend", "0");
    r.put("expense", "0");
    assertThat(Metrics.period(List.of(r), true))
        .containsEntry("reason", "MISSING_COST")
        .containsEntry("profit", null);
  }

  @Example
  void jsonNumbersAndTransientErrorsRespectContract() {
    assertThat(new Input(Map.of("budget", 10_000_000.0)).amount("budget"))
        .isEqualByComparingTo("10000000");
    assertThatThrownBy(() -> new Input(Map.of("quantity", "abc")).positive("quantity"))
        .isInstanceOfSatisfying(
            Problem.class,
            e -> assertThat(e.status).isEqualTo(422));
    assertThatThrownBy(() -> new Input(Map.of("quantity", true)).positive("quantity"))
        .isInstanceOfSatisfying(
            Problem.class,
            e -> assertThat(e.status).isEqualTo(422));
    var advice = new Failures();
    var res = advice.transientConflict(new org.springframework.dao.CannotAcquireLockException("busy"));
    assertThat(res.getStatusCode().value()).isEqualTo(409);
    assertThat(((Map<?, ?>) res.getBody()).get("retryable")).isEqualTo(true);
    assertThat(advice.missingHeader().getStatusCode().value()).isEqualTo(400);
    assertThat(advice.methodNotAllowed().getStatusCode().value()).isEqualTo(405);
  }

  @Example
  void architecture() {
    var classes =
        new com.tngtech.archunit.core.importer.ClassFileImporter()
            .importClasses(
                Money.class,
                Trade.class,
                Catalog.class,
                Governance.class,
                Input.class,
                Row.class,
                Access.class,
                Expiry.class);
    com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses()
        .should()
        .dependOnClassesThat()
        .resideInAnyPackage("..web..", "..tomcat..", "..redis..", "..rocketmq..")
        .check(classes);
  }
}
