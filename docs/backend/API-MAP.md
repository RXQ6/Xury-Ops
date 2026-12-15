# Xury Ops · 演示接口迁移清单

2026-12-15 · [整体评审稿](POSTGRESQL-REVIEW.md) · 前端 OpenAPI 0.3.0 · [Java 0.1.0](../../packages/contracts/commerce.openapi.yaml) · fronted@648f88d

以下 96 行逐项对应演示契约中的方法、路径和 operationId。批次表示建议第一次切换真实接口的时间。当前实现与证据见 [实测记录](VERIFICATION.md)。基础业务 73 项，库存规则巡检选配 5 项，Agent 与评测排除 18 项。新增候选见整体评审稿第 6 节，不计入这 96 项。

店铺路径缩写 S = `/api/v1/shops/{shopId}`。平台及 Agent 路径完整保留。所有正式接口都要重新确认身份、权限、错误与字段。写入要说明幂等或版本策略。每条路径切换后只有一个响应方，服务错误不能落回模拟成功。

## B1 · 28 项

| 演示 operationId | 方法 | 路径 | 核对重点 |
|---|---|---|---|
| getSession | GET | `/api/v1/auth/session` | 替换演示身份，登录后轮换会话并刷新 CSRF |
| loginDemo | POST | `/api/v1/auth/login` | 替换演示身份，登录后轮换会话并刷新 CSRF |
| logoutDemo | POST | `/api/v1/auth/logout` | 替换演示身份，登录后轮换会话并刷新 CSRF |
| listAuthorizedShops | GET | `/api/v1/shops` | 仅返回本人有效成员关系 |
| listPlatformTenants | GET | `/api/v1/platform/tenants` | 限定平台管理范围，建店和首任管理员原子提交 |
| listEligibleTenantMembers | GET | `/api/v1/platform/tenants/{tenantId}/members` | 限定平台管理范围，建店和首任管理员原子提交 |
| listPlatformShops | GET | `/api/v1/platform/tenants/{tenantId}/shops` | 限定平台管理范围，建店和首任管理员原子提交 |
| createPlatformShop | POST | `/api/v1/platform/tenants/{tenantId}/shops` | 限定平台管理范围，建店和首任管理员原子提交 |
| listProducts | GET | `S/products` | 归属同店分类，售价用十进制字符串 |
| createProducts | POST | `S/products` | 归属同店分类，售价用十进制字符串 |
| getProducts | GET | `S/products/{recordId}` | 归属同店分类，售价用十进制字符串 |
| updateProducts | PATCH | `S/products/{recordId}` | 归属同店分类，售价用十进制字符串 |
| listSkus | GET | `S/skus` | 同店编码唯一，成本独立授权，初始化零库存 |
| createSkus | POST | `S/skus` | 同店编码唯一，成本独立授权，初始化零库存 |
| getSkus | GET | `S/skus/{recordId}` | 同店编码唯一，成本独立授权，初始化零库存 |
| updateSkus | PATCH | `S/skus/{recordId}` | 同店编码唯一，成本独立授权，初始化零库存 |
| listCategories | GET | `S/categories` | 限定同店分类及启用状态 |
| createCategories | POST | `S/categories` | 限定同店分类及启用状态 |
| getCategories | GET | `S/categories/{recordId}` | 限定同店分类及启用状态 |
| updateCategories | PATCH | `S/categories/{recordId}` | 限定同店分类及启用状态 |
| listCustomers | GET | `S/customers` | 客户资料脱敏，消费净额在 B3 对账 |
| getCustomers | GET | `S/customers/{recordId}` | 客户资料脱敏，消费净额在 B3 对账 |
| listMembers | GET | `S/members` | 只引用合资格成员，保护最后一个管理员 |
| createMembers | POST | `S/members` | 只引用合资格成员，保护最后一个管理员 |
| getMembers | GET | `S/members/{recordId}` | 只引用合资格成员，保护最后一个管理员 |
| updateMembers | PATCH | `S/members/{recordId}` | 只引用合资格成员，保护最后一个管理员 |
| listRoles | GET | `S/roles` | 仅本店允许分配的预置角色 |
| getRoles | GET | `S/roles/{recordId}` | 仅本店允许分配的预置角色 |

## B2 · 17 项

| 演示 operationId | 方法 | 路径 | 核对重点 |
|---|---|---|---|
| listOrders | GET | `S/orders` | 订单行快照、预占与状态迁移，退款独立核算 |
| createOrders | POST | `S/orders` | 订单行快照、预占与状态迁移，退款独立核算 |
| getOrders | GET | `S/orders/{recordId}` | 订单行快照、预占与状态迁移，退款独立核算 |
| listRefunds | GET | `S/refunds` | 限制累计数量和金额，验收与退款分开 |
| getRefunds | GET | `S/refunds/{recordId}` | 限制累计数量和金额，验收与退款分开 |
| listInventory | GET | `S/inventory` | 指定仓库，现货减预占，风险指标在 B3 接入 |
| getInventory | GET | `S/inventory/{recordId}` | 指定仓库，现货减预占，风险指标在 B3 接入 |
| listLedger | GET | `S/ledger` | 现货与预占分别记录增量，支持追溯至订单 |
| getLedger | GET | `S/ledger/{recordId}` | 现货与预占分别记录增量，支持追溯至订单 |
| listImports | GET | `S/imports` | 同仓预检，冲突整批回滚，保留行号 |
| createImports | POST | `S/imports` | 同仓预检，冲突整批回滚，保留行号 |
| getImports | GET | `S/imports/{recordId}` | 同仓预检，冲突整批回滚，保留行号 |
| payOrders | POST | `S/orders/{recordId}/actions/pay` | 订单行快照、预占与状态迁移，退款独立核算 |
| cancelOrders | POST | `S/orders/{recordId}/actions/cancel` | 订单行快照、预占与状态迁移，退款独立核算 |
| fulfillOrders | POST | `S/orders/{recordId}/actions/fulfill` | 订单行快照、预占与状态迁移，退款独立核算 |
| refundOrders | POST | `S/orders/{recordId}/actions/refund` | 订单行快照、预占与状态迁移，退款独立核算 |
| receiveRefunds | POST | `S/refunds/{recordId}/actions/receive` | 限制累计数量和金额，验收与退款分开 |

## B3 · 11 项

| 演示 operationId | 方法 | 路径 | 核对重点 |
|---|---|---|---|
| getSalesMetrics | GET | `S/metrics/sales` | 两期逐日核算，分母无效返回空值及原因 |
| listPromotions | GET | `S/promotions` | 店铺时区、折扣承担方与分摊 |
| createPromotions | POST | `S/promotions` | 店铺时区、折扣承担方与分摊 |
| getPromotions | GET | `S/promotions/{recordId}` | 店铺时区、折扣承担方与分摊 |
| updatePromotions | PATCH | `S/promotions/{recordId}` | 店铺时区、折扣承担方与分摊 |
| listAds | GET | `S/ads` | 普通编辑拒绝预算变更，受控动作在 B4 接入 |
| createAds | POST | `S/ads` | 普通编辑拒绝预算变更，受控动作在 B4 接入 |
| getAds | GET | `S/ads/{recordId}` | 普通编辑拒绝预算变更，受控动作在 B4 接入 |
| updateAds | PATCH | `S/ads/{recordId}` | 普通编辑拒绝预算变更，受控动作在 B4 接入 |
| listAdDays | GET | `S/ad-days` | 按计划及业务日唯一，标明样本时间 |
| getAdDays | GET | `S/ad-days/{recordId}` | 按计划及业务日唯一，标明样本时间 |

## B4 · 17 项

| 演示 operationId | 方法 | 路径 | 核对重点 |
|---|---|---|---|
| listPurchaseTasks | GET | `S/purchase-tasks` | 来源限获批提案，收货不重复入库 |
| getPurchaseTasks | GET | `S/purchase-tasks/{recordId}` | 来源限获批提案，收货不重复入库 |
| listAudit | GET | `S/audit` | 按店铺、对象与授权过滤，明细脱敏 |
| getAudit | GET | `S/audit/{recordId}` | 按店铺、对象与授权过滤，明细脱敏 |
| listNotices | GET | `S/notices` | 逐收件人隔离已读状态 |
| getNotices | GET | `S/notices/{recordId}` | 逐收件人隔离已读状态 |
| listApprovals | GET | `S/approvals` | 禁止自审，批准与执行分离，执行前复验 |
| createApprovals | POST | `S/approvals` | 禁止自审，批准与执行分离，执行前复验 |
| getApprovals | GET | `S/approvals/{recordId}` | 禁止自审，批准与执行分离，执行前复验 |
| listReceipts | GET | `S/receipts` | 关联已提交业务操作，仅授权可见 |
| getReceipts | GET | `S/receipts/{recordId}` | 关联已提交业务操作，仅授权可见 |
| receivePurchaseTasks | POST | `S/purchase-tasks/{recordId}/actions/receive` | 来源限获批提案，收货不重复入库 |
| approveApprovals | POST | `S/approvals/{recordId}/actions/approve` | 禁止自审，批准与执行分离，执行前复验 |
| rejectApprovals | POST | `S/approvals/{recordId}/actions/reject` | 禁止自审，批准与执行分离，执行前复验 |
| executeApprovals | POST | `S/approvals/{recordId}/actions/execute` | 禁止自审，批准与执行分离，执行前复验 |
| reconcileApprovals | POST | `S/approvals/{recordId}/actions/reconcile` | 禁止自审，批准与执行分离，执行前复验 |
| readNotices | POST | `S/notices/{recordId}/actions/read` | 逐收件人隔离已读状态 |

## B4 选配 · 5 项

| 演示 operationId | 方法 | 路径 | 核对重点 |
|---|---|---|---|
| listInspections | GET | `S/inspections` | 只评审确定性库存规则，人工触发，排除智能巡检 |
| createInspections | POST | `S/inspections` | 只评审确定性库存规则，人工触发，排除智能巡检 |
| getInspections | GET | `S/inspections/{recordId}` | 只评审确定性库存规则，人工触发，排除智能巡检 |
| updateInspections | PATCH | `S/inspections/{recordId}` | 只评审确定性库存规则，人工触发，排除智能巡检 |
| runInspections | POST | `S/inspections/{recordId}/actions/run` | 只评审确定性库存规则，人工触发，排除智能巡检 |

## 排除 · 18 项

| 演示 operationId | 方法 | 路径 | 核对重点 |
|---|---|---|---|
| listEvaluations | GET | `S/evaluations` | 模型评测保留演示 |
| getEvaluations | GET | `S/evaluations/{recordId}` | 模型评测保留演示 |
| listSessionsV1 | GET | `/api/v1/agent/sessions` | 助手会话、运行、报告与流式事件保留演示 |
| createSessionV1 | POST | `/api/v1/agent/sessions` | 助手会话、运行、报告与流式事件保留演示 |
| getRunV1 | GET | `/api/v1/agent/runs/{runId}` | 助手会话、运行、报告与流式事件保留演示 |
| streamRunEventsV1 | GET | `/api/v1/agent/runs/{runId}/events` | 助手会话、运行、报告与流式事件保留演示 |
| listSessionsV2 | GET | `/api/v2/agent/shops/{shopId}/sessions` | 助手会话、运行、报告与流式事件保留演示 |
| createSessionV2 | POST | `/api/v2/agent/shops/{shopId}/sessions` | 助手会话、运行、报告与流式事件保留演示 |
| getRunV2 | GET | `/api/v2/agent/shops/{shopId}/runs/{runId}` | 助手会话、运行、报告与流式事件保留演示 |
| streamRunEventsV2 | GET | `/api/v2/agent/shops/{shopId}/runs/{runId}/events` | 助手会话、运行、报告与流式事件保留演示 |
| listNotes | GET | `/api/v1/agent/sessions/{sessionId}/messages` | 助手会话、运行、报告与流式事件保留演示 |
| sendMessage | POST | `/api/v1/agent/sessions/{sessionId}/messages` | 助手会话、运行、报告与流式事件保留演示 |
| createRun | POST | `/api/v1/agent/sessions/{sessionId}/runs` | 助手会话、运行、报告与流式事件保留演示 |
| listRuns | GET | `/api/v1/agent/runs` | 助手会话、运行、报告与流式事件保留演示 |
| cancelRun | POST | `/api/v1/agent/runs/{runId}/cancel` | 助手会话、运行、报告与流式事件保留演示 |
| getScopedReport | GET | `/api/v1/agent/reports/{reportId}` | 助手会话、运行、报告与流式事件保留演示 |
| changeSession | PATCH | `/api/v2/agent/shops/{shopId}/sessions/{sessionId}` | 助手会话、运行、报告与流式事件保留演示 |
| submitTurn | POST | `/api/v2/agent/shops/{shopId}/sessions/{sessionId}/turns` | 助手会话、运行、报告与流式事件保留演示 |
