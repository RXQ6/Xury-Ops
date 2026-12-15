package com.xury.ops;

import java.math.*;

final class Money {
  private Money() {}

  static BigDecimal slice(BigDecimal total, int units, int before, int quantity) {
    Problem.require(
        before >= 0 && quantity > 0 && units > 0 && before <= units - quantity, "INVALID_REFUND");
    return cumulative(total, units, before + quantity).subtract(cumulative(total, units, before));
  }

  private static BigDecimal cumulative(BigDecimal total, int units, int n) {
    return total
        .multiply(BigDecimal.valueOf(n))
        .divide(BigDecimal.valueOf(units), 2, RoundingMode.HALF_UP);
  }

  static BigDecimal ratio(BigDecimal numerator, BigDecimal denominator) {
    return denominator.signum() <= 0
        ? null
        : numerator.divide(denominator, 6, RoundingMode.HALF_UP);
  }
}
