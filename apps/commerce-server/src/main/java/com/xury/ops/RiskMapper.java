package com.xury.ops;

import java.math.BigDecimal;
import java.util.List;
import org.apache.ibatis.annotations.*;

@Mapper
interface RiskMapper {
  record Risk(
      String id,
      String skuId,
      long available,
      long units,
      BigDecimal coverage,
      long timely,
      long uncertain,
      long late) {
    Advice advise(Integer lead, int safety) {
      BigDecimal daily =
          BigDecimal.valueOf(units)
              .divide(BigDecimal.valueOf(14), 6, java.math.RoundingMode.HALF_UP);
      BigDecimal needed =
          lead == null || units == 0
              ? null
              : BigDecimal.valueOf(units)
                  .multiply(BigDecimal.valueOf(lead + safety))
                  .divide(BigDecimal.valueOf(14), 0, java.math.RoundingMode.CEILING)
                  .subtract(BigDecimal.valueOf(available))
                  .subtract(BigDecimal.valueOf(timely))
                  .max(BigDecimal.ZERO);
      String level =
          units == 0
              ? "NO_SALES"
              : lead == null
                  ? "LEAD_REQUIRED"
                  : needed.signum() == 0 ? "COVERED" : available == 0 ? "OUT_OF_STOCK" : "SHORTAGE";
      return new Advice(
          id, skuId, available, units, daily, coverage, timely, uncertain, late, needed, level);
    }
  }

  record Advice(
      String id,
      String skuId,
      long available,
      long units,
      BigDecimal daily,
      BigDecimal coverage,
      long timely,
      long uncertain,
      long late,
      BigDecimal suggested,
      String risk) {}

  @Select(
      """
      with incoming as (
        select inventory_id,
          sum(quantity) filter(where expected_date between #{today} and #{until}) timely,
          sum(quantity) filter(where cast(#{until} as date) is null or expected_date is null or expected_date < #{today}) uncertain,
          sum(quantity) filter(where expected_date > #{until}) late
        from purchase_tasks where status='PENDING' group by inventory_id
      )
      select r.id,r.sku_id,r.available,r.units,r.coverage,coalesce(p.timely,0) timely,
        coalesce(p.uncertain,0) uncertain,coalesce(p.late,0) late
      from inventory_risk r left join incoming p on p.inventory_id=r.id
      order by r.coverage nulls last,r.id
      """)
  List<Risk> current(
      @Param("today") java.time.LocalDate today, @Param("until") java.time.LocalDate until);
}
