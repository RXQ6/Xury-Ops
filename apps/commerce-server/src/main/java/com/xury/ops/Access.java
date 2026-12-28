package com.xury.ops;

import static com.xury.ops.Problem.*;

import java.util.Set;

record Access(String role, boolean canApprove) {
  boolean inventory() {
    return role.equals("inventory");
  }

  boolean financial() {
    return role.equals("admin") || role.equals("finance");
  }

  String kind() {
    return switch (role) {
      case "inventory" -> "restock";
      case "ads" -> "budget";
      default -> "";
    };
  }

  boolean reads(String resource) {
    if (role.equals("admin")) return true;
    return switch (resource) {
      case "notices" -> true;
      case "categories", "products", "skus" ->
          Set.of("operator", "inventory", "finance").contains(role);
      case "orders", "sales" -> role.equals("operator") || financial();
      case "operating-costs" -> financial();
      case "evaluations" -> false;
      case "refunds" -> inventory() || role.equals("operator") || financial();
      case "customers", "promotions" -> role.equals("operator");
      case "ads", "ad-days" -> role.equals("ads") || financial();
      case "inventory", "inventory-risk", "ledger", "imports", "purchase-tasks" -> inventory();
      case "approvals", "receipts" -> !kind().isEmpty();
      default -> false;
    };
  }

  boolean writes(String resource, String action, String targetKind) {
    if (role.equals("admin")) return true;
    if (resource.equals("notices")) return action.equals("read");
    if (resource.equals("approvals")) {
      return !kind().isEmpty()
          && kind().equals(targetKind)
          && (action.equals("create")
              || canApprove && (action.equals("approve") || action.equals("reject")));
    }
    if (resource.equals("ad-days") && role.equals("ads"))
      return action.equals("create") || action.equals("edit");
    if (inventory())
      return switch (resource) {
        case "imports" -> action.equals("create");
        case "refunds" -> action.equals("receive");
        case "purchase-tasks" -> action.equals("receive") || action.equals("edit");
        default -> false;
      };
    if (!role.equals("operator")) return false;
    return switch (resource) {
      case "categories", "products", "skus", "promotions" ->
          action.equals("create") || action.equals("edit");
      case "customers" -> action.equals("create") || action.equals("edit");
      case "orders" -> Set.of("create", "cancel", "pay", "fulfill", "refund").contains(action);
      default -> false;
    };
  }

  void authorize(Store db, String resource, String id, String action, Input in) {
    String op = action != null ? action : id == null ? "create" : "edit";
    String target = "";
    if (resource.equals("approvals") && !role.equals("admin")) {
      allow(!kind().isEmpty());
      if (id == null) target = in.text("kind");
      else {
        allow(canApprove && Set.of("approve", "reject").contains(op));
        target = db.scalar("select kind from approvals where id=?", id);
      }
    }
    allow(writes(resource, op, target));
    if (resource.equals("skus") && in.data().containsKey("cost")) allow(role.equals("admin"));
  }
}
