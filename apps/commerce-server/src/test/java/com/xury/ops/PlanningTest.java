package com.xury.ops;

import static org.assertj.core.api.Assertions.*;

import java.math.BigDecimal;
import net.jqwik.api.*;
import net.jqwik.api.constraints.IntRange;

class PlanningTest {
  @Property
  void mergedQuantitiesRespectTheLimit(
      @ForAll @IntRange(min = 1, max = 1000000000) int one,
      @ForAll @IntRange(min = 1, max = 1000000000) int two) {
    if ((long) one + two <= 1000000000) assertThat(Trade.combine(one, two)).isEqualTo(one + two);
    else assertThatThrownBy(() -> Trade.combine(one, two)).isInstanceOf(Problem.class);
  }

  @Property
  void minimumWholeUnitsCoverDemand(
      @ForAll @IntRange(min = 1, max = 1000000000) int units,
      @ForAll @IntRange(min = 1, max = 365) int days,
      @ForAll @IntRange(min = 0, max = 365) int safety,
      @ForAll @IntRange(min = 0, max = 1000000000) int stock,
      @ForAll @IntRange(min = 0, max = 1000000000) int due) {
    var risk = new RiskMapper.Risk("i", "s", stock, units, BigDecimal.ZERO, due, 17, 99);
    long q = risk.advise(days, safety).suggested().longValueExact();
    long demand = (long) units * (days + safety);
    assertThat(q).isNotNegative();
    assertThat((stock + (long) due + q) * 14).isGreaterThanOrEqualTo(demand);
    if (q > 0) assertThat((stock + (long) due + q - 1) * 14).isLessThan(demand);
    var delivered =
        new RiskMapper.Risk("i", "s", stock + (long) due, units, BigDecimal.ZERO, 0, 0, 0);
    assertThat(delivered.advise(days, safety).suggested())
        .isEqualByComparingTo(BigDecimal.valueOf(q));
    assertThat(risk.advise(null, safety).suggested()).isNull();
  }
}
