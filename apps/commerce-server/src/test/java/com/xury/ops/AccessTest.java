package com.xury.ops;

import static org.assertj.core.api.Assertions.*;

import java.util.*;
import net.jqwik.api.*;

class AccessTest {
  enum Role {
    admin,
    operator,
    finance,
    inventory,
    ads
  }

  enum Kind {
    budget,
    restock
  }

  enum Step {
    create,
    approve,
    reject,
    execute,
    reconcile
  }

  @Property(generation = GenerationMode.EXHAUSTIVE)
  void decisionsRespectRoleAndGrant(
      @ForAll Role role, @ForAll boolean grant, @ForAll Kind kind, @ForAll Step step) {
    var access = new Access(role.name(), grant);
    boolean owns = kind == Kind.restock ? role == Role.inventory : role == Role.ads;
    boolean allowed =
        role == Role.admin
            || owns
                && switch (step) {
                  case create -> true;
                  case approve, reject -> grant;
                  default -> false;
                };
    assertThat(access.writes("approvals", step.name(), kind.name())).isEqualTo(allowed);
  }

  @Property(generation = GenerationMode.EXHAUSTIVE)
  void actionsDoNotInheritUnrelatedGrants(@ForAll Role role, @ForAll boolean grant) {
    var access = new Access(role.name(), grant);
    boolean store = role == Role.admin || role == Role.inventory;
    boolean trade = role == Role.admin || role == Role.operator;
    boolean ads = role == Role.admin || role == Role.finance || role == Role.ads;
    for (String resource :
        List.of("inventory", "inventory-risk", "ledger", "purchase-tasks", "imports"))
      assertThat(access.reads(resource)).isEqualTo(store);
    for (String resource : List.of("ads", "ad-days"))
      assertThat(access.reads(resource)).isEqualTo(ads);
    assertThat(access.writes("refunds", "receive", "")).isEqualTo(store);
    assertThat(access.writes("purchase-tasks", "receive", "")).isEqualTo(store);
    assertThat(access.writes("imports", "create", "")).isEqualTo(store);
    for (String verb : List.of("create", "pay", "fulfill", "cancel", "refund"))
      assertThat(access.writes("orders", verb, "")).isEqualTo(trade);
    for (String name : List.of("members", "roles", "audit", "inspections"))
      assertThat(access.reads(name)).isEqualTo(role == Role.admin);
    for (String resource : List.of("members", "ads", "inspections"))
      assertThat(access.writes(resource, "edit", "")).isEqualTo(role == Role.admin);
    assertThat(access.reads("refunds")).isEqualTo(role != Role.ads);
    assertThat(access.reads("customers")).isEqualTo(trade);
  }

  @Property(tries = 200)
  void maskIsIdempotent(@ForAll Role role, @ForAll String original) {
    var access = new Access(role.name(), false);
    var row = new Row();
    row.put("cost", original);
    row.put("contact", original);
    var first = new HashMap<>(Browse.mask(access, row));
    assertThat(first).containsEntry("contact", "***");
    if (role == Role.admin || role == Role.finance)
      assertThat(first).containsEntry("cost", original);
    else assertThat(first).doesNotContainKey("cost");
    assertThat(Browse.mask(access, row)).isEqualTo(first);
  }
}
