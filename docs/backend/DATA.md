# Java 数据字典与不变量（设计）

下表列出核心物理字段建议。完整领域清单见 [Java 手册](DESIGN-MANUAL.md)。尚无 DDL 或迁移。通用内部 id 使用 BIGINT，API 使用字符串。店铺业务表均带 tenant_id、shop_id，引用包含相同范围。时间以 UTC 保存，按店铺业务日查询。金额 DECIMAL(19,4) 与币种一起解释。

| 表 | 关键字段与类型 | 约束与读取方式 |
|---|---|---|
| shop / shop_member | code VARCHAR(32), timezone VARCHAR(64), currency CHAR(3) / user_id BIGINT, role_id BIGINT, active BOOLEAN | 租户内编码唯一，成员同店唯一。按用户查询有效授权，失效后禁止读取旧对象 |
| product / sku | category_id BIGINT, status VARCHAR(24) / product_id BIGINT, code VARCHAR(64), price DECIMAL, cost DECIMAL | 同店编码唯一。商品在售且规格启用才可下单，历史订单不回读最新价格 |
| inventory | warehouse_id, sku_id BIGINT, on_hand, reserved, version BIGINT | 范围、仓、SKU 唯一。0 ≤ reserved ≤ on_hand。available 派生 |
| inventory_reservation | order_item_id, inventory_id, quantity BIGINT, status VARCHAR(24) | 每行每位置唯一。支付消耗或取消释放，二者互斥 |
| inventory_ledger | source_id, inventory_id BIGINT, kind VARCHAR(32), on_hand_delta, reserved_delta BIGINT | 每来源动作唯一，两个变化量分别存，避免旧演示 delta 歧义 |
| orders / order_item | number VARCHAR(64), customer_id BIGINT, status, paid_at / sku_id, quantity, unit_price, unit_cost, discount | 门店内单号唯一。按状态和创建时间加 id 排序，订单行快照不可变 |
| refund / refund_item / return_receipt | order_id, order_item_id, quantity, amount, condition_code | 累计数量与金额受订单行上限约束，仅可售验收增加现货 |
| ad_daily | campaign_id BIGINT, business_date DATE, spend, attributed_revenue, clicks, conversions | 范围、计划、业务日唯一。汇总收入除汇总消耗，禁止平均每日 ROAS |
| approval_request | proposer_id, target_id, expected_version, before_value, after_value, expires_at, status | 复核身份与提案不同，执行前重验权限、时效和版本 |
| business_operation | action, idempotency_key VARCHAR(128), request_hash CHAR(64), actor_id, status, receipt_id | 作用域内动作和请求键唯一。回放时匹配主体与摘要，未知结果先查证 |
| audit_event | actor_id, request_id, action, target_id, result, occurred_at | 追加写，敏感字段脱敏。按店铺、对象和时间定位操作链 |

## 可复算样例

旗舰店 CF-006 初始现货 28，预占 8，可售 20。取消 SO-10482 后应为 28 / 0 / 28。若从初始状态支付则为 20 / 0 / 20。履约后退 2 件，在验收前仍为 20 / 0 / 20，验收后为 22 / 0 / 22。重复验收不得再加 2。以上两个分支独立初始化。

## 联调前必测

- 真实 MySQL 中用 100 个独立请求竞争 10 个可售单位，成功不超过 10，成功订单量与预占流水合计一致。检查锁等待和回滚，不能用浏览器测试替代。
- 同店不同仓锁定顺序一致。演示按 SKU 取首个库存，正式下单前需明确仓库选择或分配规则。
- 按批次导入，预检重复 SKU、跨店记录和低于预占的数量。冲突时整批回滚，错误响应记录行号。
- 对账差异先定位操作号，再查订单行、流水、退款及回执。禁止直接修改库存抹平差异。
