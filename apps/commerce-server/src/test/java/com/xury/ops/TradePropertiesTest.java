package com.xury.ops;

import static org.assertj.core.api.Assertions.*;

import java.math.BigDecimal;
import net.jqwik.api.*;
import net.jqwik.api.constraints.IntRange;

class TradePropertiesTest {
  @Property
  void nullableColumnKeepsAbsence(@ForAll @net.jqwik.api.constraints.WithNull String value) {
    assertThat(Row.convert(value)).isEqualTo(value);
  }

  @Property(tries = 1000)
  void refundConservesEveryCent(
      @ForAll @IntRange(min = 1, max = 100) int count,
      @ForAll @IntRange(min = 0, max = 1000000000) int cents,
      @ForAll @IntRange(min = 1, max = 20) int step) {
    var price = BigDecimal.valueOf(cents, 2);
    var sum = BigDecimal.ZERO;
    for (int i = 0; i < count; i += step) {
      var part = Money.slice(price, count, i, Math.min(step, count - i));
      assertThat(part).isNotNegative();
      sum = sum.add(part);
      assertThat(sum).isLessThanOrEqualTo(price);
    }
    assertThat(sum).isEqualByComparingTo(price);
  }

  @Property
  void badQuantityFails(@ForAll @IntRange(max = 0) int q) {
    assertThatThrownBy(() -> Money.slice(BigDecimal.TEN, 3, 0, q)).isInstanceOf(Problem.class);
  }

  @Property
  void zeroDenominatorNeverInventsAValue(@ForAll int value) {
    assertThat(Money.ratio(BigDecimal.valueOf(value), BigDecimal.ZERO)).isNull();
  }
}
