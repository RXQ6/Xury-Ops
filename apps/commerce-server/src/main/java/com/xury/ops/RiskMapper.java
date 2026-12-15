package com.xury.ops;

import java.math.BigDecimal;
import java.util.List;
import org.apache.ibatis.annotations.*;

@Mapper
interface RiskMapper {
  record Risk(String id, String skuId, long available, long units, BigDecimal coverage) {}

  @Select(
      "select id,sku_id,available,units,coverage from inventory_risk order by coverage nulls"
          + " last,id")
  List<Risk> current();
}
