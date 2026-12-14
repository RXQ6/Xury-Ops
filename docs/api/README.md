# Xury Ops 接口开发手册

[OpenAPI 3.1](../../packages/contracts/openapi.yaml)是当前演示 HTTP 规范，包含 96 个操作。每个 operationId 可直接在文件内搜索。另见[正反例](../../packages/contracts/examples.json)、[事件恢复](STREAMS.md)、[未来 Java 接入](../backend/DESIGN-MANUAL.md)。在 Python 已配备 PyYAML、jsonschema 和 openapi-spec-validator 时从项目根运行 `python packages/contracts/check.py`。该检查独立于前端构建。

## 入口、身份与范围

- `GET /api/v1/auth/session` 返回演示身份或 null。`POST /api/v1/auth/login` 接收 `{"role":"operator"}`，退出 POST logout 返回 success。正式环境不得信任客户端自报角色。
- `GET /api/v1/shops` 返回授权数组。platform 管目录，默认空数组。店内 memberRole 可以覆盖演示身份。跨店或不存在的记录统一按 404 处理。
- `GET /api/v1/platform/tenants` → `GET /api/v1/platform/tenants/{tenantId}/members` → 同租户 `POST /shops`。提交 name、code、initialAdminUserId 及 Idempotency-Key。重放返回原 201，换正文返回 409。名称去空格，编码转小写。详见[开店方案](../frontend/SHOP-CREATION.md)。
- `GET /api/v1/shops/{shopId}/metrics/sales?window=week` 可选 fortnight。daily 两组按相对日序对齐，金额字符串。operations 为当前风险数、待支付数和所选期间 ROAS。无权限值为 null，不能显示成 0。

## 店铺资源索引

页面前缀 `/shops/{shopId}/`，API 前缀 `/api/v1/shops/{shopId}/`。以下各资源均可 GET 列表及 /{recordId}。C 表示 POST 新建，U 表示 PATCH 完整可编辑字段。列表响应为 `{items,total,page,pageSize}`，页码从 1 开始，默认 20，最大 100。q 模糊搜索，其余精确匹配 status、warehouse、skuId、productId、inventoryId、campaignId、orderId、customerId。对无关联字段的资源不传该条件。

| 页面 | API 资源 | 写入与关联 | 未来主表 |
|---|---|---|---|
| products | products | CU，category 是分类 ID | product |
| catalog/skus | skus | CU，同店 code 唯一，新建同时初始化库存 | sku |
| catalog/categories | categories | CU，名称与启停状态 | category |
| orders | orders | C，skuId、customerId、quantity | orders / order_item |
| refunds | refunds | 从订单动作生成，按 orderId 筛选 | refund |
| inventory、inventory/risks | inventory | 可售与风险派生，按仓库筛选 | inventory |
| inventory/ledger | ledger | 按 inventoryId 或 orderId 追查 | inventory_ledger |
| inventory/purchase-tasks | purchase-tasks | 审批执行后创建 | purchase_task |
| marketing/promotions | promotions | CU，开始不晚于结束 | promotion |
| marketing/ads | ads | CU，名称及状态，预算单独审批 | ad_campaign |
| marketing/ad-days | ad-days | 按 campaignId 汇总 | ad_daily |
| customers | customers | 只读脱敏，消费扣除退款 | customer |
| analytics/imports | imports | C，csv 表头 skuId,onHand，1–200 行 | import_batch |
| settings/members | members | CU，引用同店角色 | shop_member |
| settings/roles | roles | 只读预置角色 | role |
| governance/audit | audit | 写动作追加 | audit_event |
| governance/evaluations | evaluations | 演示摘要 | 后续评测存储 |
| governance/inspections | inspections | CU，阈值天数 | inspection_rule |
| governance/notices | notices | 由巡检生成 | notice |
| approvals | approvals | C，restock 或 budget | approval_request |
| receipts | receipts | 执行成功返回 | business_operation |

### 命令与返回对象

`POST /api/v1/shops/{shopId}/{资源}/{记录号}/actions/{命令}`。除 refund 外前端发送 `{}`。成功为 200，操作前先重新读取状态，成功后按返回类型导航。

| 资源 | 命令 | 前置条件 → 结果 |
|---|---|---|
| orders | pay / cancel | 待支付 → 已支付并扣减 / 已取消并释放，返回订单 |
| orders | fulfill / refund | 已支付可履约，已支付或已履约可退剩余件数。退款返回 refunds，已履约时待验收 |
| refunds / purchase-tasks | receive | 待验收 / 待入库 → 增加现货，返回对应记录 |
| approvals | approve / reject | 未过期、待审批、非同角色发起 → 已批准或已拒绝，不写目标对象 |
| approvals | execute | 已批准 → 写补货任务或预算，返回 receipts，已执行重放返回原回执 |
| approvals | reconcile | 待核对且预算仍等于原值 → 已批准，须显式再执行 |
| inspections / notices | run / read | 已启用规则生成通知 / 标记已读 |

### 一次完整的订单请求

```http
POST /api/v1/shops/flagship/orders
Content-Type: application/json

{"skuId":"CF-006","customerId":"C-301","quantity":"2"}
```

```json
{"id":"SO-1","shopId":"flagship","name":"冷萃咖啡","skuId":"CF-006","customerId":"C-301","quantity":2,"amount":138,"refunded":0,"status":"待支付","createdAt":"2026-12-06"}
```

响应 201。示例号仅用于说明。通过返回 id 请求 `/orders/SO-1/actions/pay`。支付前检查预占数量，取消与支付互斥，非法状态为 409。退款传 `{"quantity":"1","description":"部分退货"}`。读取返回的退款 id，已履约才走验收动作。

## 权限与错误处理

店铺管理员管理店内资源；运营可写商品、规格、分类、订单、退款和促销。广告计划编辑限店铺管理员，广告运营可发预算提案。库存人员可发补货提案并验收入库。财务可读订单及广告。成员、角色、审计、评测、巡检和导入仅店铺管理员可读。具体见 [角色规则](../../apps/web-admin/src/api/commerce.ts) 及 [动作授权](../../apps/web-admin/src/mocks/business-handlers.ts)。

错误示例 `{"code":"BUSINESS_409","message":"可售库存不足。","requestId":"demo-1","retryable":false}`。

| HTTP | 恢复策略 |
|---|---|
| 400 / 422 | 修复时间范围、游标、表单字段或 CSV 行后重提 |
| 401 / 403 / 404 | 重建身份 / 更换授权身份 / 回当前店铺列表，不泄漏异店信息 |
| 405 / 409 | 核对可用动作，重新读取状态。开店冲突区分 SHOP_CODE_EXISTS 与 IDEMPOTENCY_KEY_REUSED |
| 503 | 读取可重试。写请求先核对结果，不自动用新标识提交 |

## 迁移须知

MSW 表单数值可为字符串，列表含中文状态，历史金额与交易金额类型不同。Java 建议金额统一十进制字符串，枚举在 adapter 映射。当前通用写操作没有统一幂等键、事务、逐用户审批或版本控制。正式契约另行评审，不能把演示的角色比较和浏览器存储用作生产权限依据。
