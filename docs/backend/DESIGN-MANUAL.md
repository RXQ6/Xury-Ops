# Xury Ops Java 后端设计手册

初稿 2026-12-11，联调修订 2026-12-14。详见[字段与不变量](DATA.md)、[实际契约](../api/README.md)与[待决鉴权方案](../ARCHITECTURE.md)。  
目标分支：`backend`，前端联调基线 `a860530`。  
状态：方案评审。接口、数据库和验收指标为拟议设计，尚未部署服务或执行数据库迁移。

## 1. 范围与分层

本阶段接通商家后台的登录与权限、平台店铺管理、商品、订单、库存、客户、营销、经营指标、业务审批、审计和通知。支付、退款及广告预算先支持项目定义的模拟业务动作，保留明确的模拟来源标记。经营助手、Agent Run、SSE、知识库、记忆、AI 评测和 Agent 巡检调度留待后续阶段。经营助手用到的商品、库存和指标读取由 Java 实现，其聊天与任务仍由前端隔离模拟。

```text
React Web → 同源 /api/v1 → Spring MVC → Spring Security → 领域应用服务
                                                     → MyBatis-Plus → MySQL
                                                     → 审计、回执、作业记录
```

后端拟放在 `apps/commerce-server`，以 Maven 多模块管理 `bootstrap`、`common`、`identity`、`shop`、`catalog`、`inventory`、`order`、`customer`、`marketing`、`analytics`、`governance`。单进程部署。模块的 Controller 负责传输，应用服务负责权限、状态迁移与事务，Mapper 负责持久化。跨域通过应用服务接口；经营分析可用独立只读 Mapper 聚合有明确口径的事实表。拟补充 `packages/contracts/openapi.yaml` 中 Java DTO、权限、分页和动作契约。

盘点依据：[前端接口契约](../frontend/API-CONTRACT.md)、[前端交付清单](../frontend/DELIVERY.md)、[共享 OpenAPI](../../packages/contracts/openapi.yaml)。实现还对照 `business-config.ts`、`business-pages.tsx`、`platform-shops.tsx`、`overview.tsx` 和 MSW 的 `business-handlers.ts`、`platform-handlers.ts`、`commerce-actions.ts`。核心业务边界和指标定义沿用本地项目 PRD 第 3–6 节。

## 2. 前端功能与 Java API 对照

下表的店铺资源默认前缀为 `/api/v1/shops/{shopId}`。资源名是 HTTP 名称，页面地址由 React Router 管理，例如 `/catalog/skus` 页面读 `/skus`。列表用 `GET /{resource}`，详情用 `GET /{resource}/{id}`。表格中标出的创建、编辑和动作分别接 `POST /{resource}`、`PATCH /{resource}/{id}`、`POST /{resource}/{id}/actions/{action}`。后端只注册显式允许的资源和动作，逐资源定义入参、出参、权限和业务规则。

| 页面或入口 | 当前请求与拟实现范围 | Java 要点 |
| --- | --- | --- |
| 登录、退出、会话 | `GET /api/v1/auth/session`、`POST /api/v1/auth/login`、`POST /api/v1/auth/logout` | 真实身份认证及会话失效。前端把角色演示选择改接账户表单，角色取自授权关系。 |
| 选店、切店、设置 | `GET /api/v1/shops` | 返回当前可进店铺及其有效角色、币种和时区。设置当前为展示；新增店铺编辑能力需单独确认。 |
| 平台店铺管理 | `GET /api/v1/platform/tenants`、`GET /api/v1/platform/tenants/{tenantId}/members`、`GET/POST /api/v1/platform/tenants/{tenantId}/shops` | 仅平台角色。查询合资格成员；店铺及首任管理员关系原子创建。店铺编码租户内唯一。 |
| 成员、角色 | `members` 列表、详情、创建、编辑；`roles` 列表、详情 | 以身份服务管理成员状态与角色。停用或调整角色后权限及时生效；最后一个有效管理员受保护。 |
| SPU、SKU、分类 | `products`、`skus`、`categories` 的列表、详情、创建、编辑 | 同店关系校验，SKU 编码同店唯一；商品状态和价格校验，订单历史价格使用快照。 |
| 订单 | `orders` 列表、详情、创建；动作 `pay`、`cancel`、`fulfill`、`refund` | 下单预占、支付扣减、未支付取消释放、履约转换及部分退款。写动作具备幂等和状态冲突响应。 |
| 退款、退货 | `refunds` 列表与详情；动作 `receive` | 按订单行验证剩余可退数量和金额。退货验收且符合可售条件后归还库存。 |
| 库存、风险、流水 | `inventory`、`ledger` 列表与详情；风险页使用 `inventory?status=缺货风险` | 从可售库存与日销量计算覆盖天数。流水可按库存、SKU 或订单关联查询。 |
| 补货任务 | `purchase-tasks` 列表与详情；动作 `receive` | 接收后库存和入库流水同事务更新。补货由获批提案产生。 |
| 促销 | `promotions` 列表、详情、创建、编辑 | 校验活动区间和折扣承担方；成交后的分摊按订单快照记账。 |
| 广告 | `ads` 列表、详情、创建、编辑；`ad-days` 列表、详情 | 计划日统计按店铺和计划过滤。受控预算修改走审批；编辑 DTO 拒绝绕过审批的预算更新。 |
| 客户 | `customers` 列表、详情；关联订单读 `orders?customerId=…` | 消费汇总按已支付和已完成退款计算。联系方式默认脱敏。 |
| 经营概览、销售、利润 | `GET /metrics/sales?window=week|fortnight` | 返回主区间、对比区间、指标、逐日序列及待办信号；本轮去掉用于强制错误的演示参数。 |
| 广告与库存分析 | 当前读取 `ads/ad-days/inventory` 对应的列表资源；拟增加 `GET /metrics/ads`、`GET /metrics/inventory-risk` | Java 返回完整聚合及样本状态。前端从按当前页显示改为读取服务器汇总，避免分页漏算。 |
| CSV 库存导入 | `imports` 列表、详情、创建，当前请求含 `csv` 文本 | 受限大小和行数，先解析校验与去重，通过后原子提交库存和逐项流水。导入中间状态供后续大文件扩展。 |
| 审批、回执 | `approvals` 列表、详情、创建；动作 `approve/reject/execute/reconcile`；`receipts` 列表、详情 | 支持人发起的补货或模拟预算提案，决策与执行分离；回执来自已提交的业务操作。 |
| 审计与通知 | `audit`、`notices` 列表、详情；通知动作 `read` | 审计按权限可查。通知每个收件人独立记录已读时间。 |
| 治理中的巡检与评测 | `inspections` 列表、详情、创建、编辑及 `run`；`evaluations` 列表、详情；`/api/v1/agent/runs` | Java 仅实现明确的确定性库存阈值规则和手动跑批；Agent 巡检、运行治理与模型评测保留演示入口。 |

### 2.1 HTTP 契约与前端联调

- 列表统一 `{items,page,pageSize,total}`。页码从 1 开始，默认每页 20、最大 100。按资源允许 `q/status/productId/orderId/inventoryId/campaignId/customerId/warehouse/skuId`，按稳定排序加主键兜底，未知筛选返回校验错误。正文金额为十进制字符串，ID 对外为字符串。
- 日期使用 ISO 8601。列表状态用稳定枚举，联调第一轮由前端 adapter 映射中文状态；旧 Mock 和真实 adapter 分开。查询无记录返回空数组，读取越权资源返回 404 或已明确的 403，登录会话过期返回 401。错误响应包含 `code/message/requestId/retryable`，输入字段失败可附 `fieldErrors`。
- 订单创建、支付、取消、退款、验收、库存导入、提案与执行等关键写请求携带 `Idempotency-Key`。重试保留原键。作用域内同键同参数返回原结果，同键不同参数返回 409。编辑类请求用版本字段或 `If-Match` 防覆盖；字段在 OpenAPI 中逐项定义。
- Java 的真实登录建议用 Spring Security、服务端会话和 HttpOnly Cookie。生产同源 HTTPS，启用 CSRF，登录后轮换会话标识，登出销毁会话。本地 Vite 代理只把 Java 路径转发给后端。原型启动时目前会注册所有 Mock，联调需加模式开关，只让 Agent 和明确的演示模块继续由 MSW 处理。公开静态演示继续使用原有完整 Mock 模式。
- 历史 PRD 中 `/orders/{id}/cancel` 与页面的 `/orders/{id}/actions/cancel` 属于同一业务动作。优先落地实际前端路径并对齐文档。当前演示 OpenAPI 已按资源拆分。正式 DTO 仍需逐项评审权限、金额、状态、错误码及幂等头。

### 2.2 核心接口的输入输出样例

下表是联调评审用的字段草案。真实鉴权从 Cookie 解析用户，店铺由路由和授权关系共同确定。表内的 `id`、`skuId` 等都是字符串。

| 接口 | 输入 | 成功输出 | 重点异常 |
| --- | --- | --- | --- |
| 创建店铺 | 租户路径、店铺名称、编码、时区、币种、首任成员 ID、幂等键 | 201，店铺及首任管理员摘要 | 编码重复 409；成员不可用 422；非平台角色 403 |
| 创建订单 | `customerId,skuId,quantity` 与幂等键；首屏按单 SKU 表单接入，库表支持多行 | 201，`id,status,amount,version` 及订单行快照 | 库存不足 409；客户或 SKU 与店铺不匹配 404 |
| 支付或取消 | 业务状态动作、版本及幂等键 | 200，最新订单状态；模拟支付保留标识 | 已取消、已扣减或版本冲突 409 |
| 部分退款与验收 | 退款数量、原因、幂等键；验收引用退款记录和库存位置 | 200，退款记录或已验收状态及流水引用 | 数量超限、重复验收、非法状态 409 |
| 销售分析 | `window=week\|fortnight` | 200，`asOf,currentLabel,comparisonLabel,metrics,daily,operations`，金额为十进制字符串 | 无有效分母返回空指标，包络仍为成功；不可用数据源显式区分 |
| 审批执行与核对 | 审批请求 ID、稳定操作标识和版本 | 200，已提交的执行回执；待核对时返回可查询状态 | 权限不足 403，过期、目标版本或请求摘要冲突 409 |

## 3. 技术栈与中间件

| 项 | 建议 | 用途与落地边界 |
| --- | --- | --- |
| JDK 与构建 | Java 21 LTS、Maven Wrapper 3.9.x | 统一 Windows 和 CI 构建。用 Spring Boot BOM 管理版本，依赖和镜像在骨架任务锁定。 |
| Java Web | Spring Boot 4.x 受支持小版本、Spring MVC、Bean Validation | MVC 与 JDBC 事务模型一致。Spring Boot 具体小版本待核对企业支持周期及依赖组合，执行启动、迁移、MyBatis 和 Security 冒烟后锁定。 |
| 安全 | Spring Security、Spring Session JDBC | 接入数据库会话、登录限速、角色及店铺访问校验。后端由当前会话解析可信租户，服务层检查资源权限。可用开发种子账户完成联调。 |
| 持久层 | MyBatis-Plus Boot 4 starter、MySQL Connector/J、HikariCP | 简单 CRUD 用 Mapper，库存扣减、锁定读和指标聚合使用显式 SQL。所有资源查询带租户和店铺条件，连接池上限按 DB 容量与并发测量设定。 |
| 数据库 | MySQL 8.4 LTS、InnoDB、utf8mb4 | 订单、库存、授权、审批和操作回执存于同库，获得行锁、唯一约束与本地原子事务。 |
| 数据版本 | Flyway 及 MySQL 模块 | 版本迁移纳入代码审查；开发种子与生产迁移分开。CI 测全新安装及前一版本升级。 |
| 运维 | Docker Compose、Actuator、Micrometer、结构化日志 | 本地先启动 MySQL 与 Java，配置 readiness/startup 探针。每个请求记录 requestId、耗时、匿名化业务范围与结果；健康端点限制暴露。 |
| 测试 | JUnit Jupiter、MockMvc、Testcontainers MySQL、契约校验、Playwright | 单元测状态规则，集成测事务与约束，契约对齐前端，真实浏览器验证业务闭环。 |
| 缓存和消息 | 首期以 MySQL 会话、业务操作表和可选数据库作业表支撑；经实测决定 Redis、MQ | Redis 适合共享会话、高重复读或限流；库存可售与交易以 MySQL 为准。等外部通知、导入或异步任务出现独立吞吐需求，再评估 Outbox 和 MQ。 |
| 其他基础设施 | Nginx/网关作为正式部署入口；对象存储按上传需求引入 | 同源转发、TLS 和请求大小限制。首期 CSV 小文件直接处理，查询用 MySQL 索引；搜索引擎、独立分析库及 Kubernetes 按规模另评估。 |

拟议本地拓扑为 Vite 5173、Java 8080、MySQL 容器 3306。前端通过 Vite 代理访问 Java，浏览器以同一 origin 请求。开发以 Compose 配置 DB、探针和数据卷，Java 用本机 JDK 及 Maven Wrapper 启动；CI 用 Testcontainers 启动独立的 MySQL。生产使用私网数据库和单独的迁移身份，数据库密码从环境或密钥服务注入。开发、集成测试与静态演示各使用隔离数据。

兼容性依据：[Spring Boot 官方文档](https://spring.io/projects/spring-boot/) · [MyBatis-Plus 安装说明](https://www.baomidou.com/getting-started/install/) · [MySQL 8.4 手册](https://dev.mysql.com/doc/refman/8.4/en/) · [Flyway MySQL 模块](https://documentation.red-gate.com/flyway/reference/database-driver-reference/mysql)。

## 4. 数据库设计

内部主键用 BIGINT，向页面返回稳定字符串 ID 或业务号。店铺资源统一包含 `tenant_id, shop_id`；关键引用用同范围复合唯一键与外键，避免将异店 SKU 或客户挂到同一订单。金额列使用 `DECIMAL(19,4)`，结算精度按币种舍入，Java 用 BigDecimal。数量为整数，业务时间 UTC 持久化，报表按店铺时区切分半开区间。流水与审计采用追加写。

| 领域 | 拟建表与关键关系 | 核心约束与索引 |
| --- | --- | --- |
| 租户与权限 | `tenant`、`app_user`、`tenant_member`、`shop`、`shop_member`、`role`、`permission`、`role_permission`、Spring Session 表 | 店铺编码 `UNIQUE(tenant_id,code)`。店铺成员同店同账户唯一。用户→有效成员索引支撑选店和鉴权。 |
| 商品与客户 | `category`、`product`、`sku`、`customer` | SKU 编码同店唯一；`(tenant_id,shop_id,product_id,id)` 支撑 SKU 下钻。客户联系方式限制明文访问，权限允许时也记录审计。 |
| 库存 | `warehouse`、`inventory`、`inventory_reservation`、`inventory_ledger`、`purchase_task` | 库存同店同仓同 SKU 唯一，`0 <= reserved <= on_hand`。预占按订单行与库存位置唯一。库存流水索引 `(tenant_id,shop_id,inventory_id,created_at,id)`，再给订单关联建索引。 |
| 交易 | `orders`、`order_item`、`payment`、`refund`、`refund_item`、`return_receipt` | 外部订单号同店唯一。订单行保存单价、折扣、成本及币种快照。订单索引按常用 `(tenant_id,shop_id,status,created_at,id)` 及客户范围设计。 |
| 营销与指标 | `promotion`、`promotion_allocation`、`ad_campaign`、`ad_daily`，必要时增加 `operating_cost_entry` 与 `metric_daily` | 广告日表 `UNIQUE(tenant_id,shop_id,campaign_id,business_date)`。时间段聚合用日期范围索引；原子交易数据是汇总重算依据。 |
| 审批与治理 | `approval_request`、`approval_decision`、`business_operation`、`audit_event`、`notice`、`notice_recipient`、`inspection_rule`、`inspection_execution`、`import_batch` | 操作唯一键 `(tenant_id,shop_id,action,idempotency_key)`，记录参数摘要、操作者、状态与回执。审批目标版本、有效期与操作关联必填；通知收件关系唯一。 |

查询设计从稳定排序和租户前缀出发。关键列表与报表用实际测试数据执行 `EXPLAIN ANALYZE`，检查扫描行数、排序和索引选择；关键词检索先限定可查询字段和日期范围。数据库迁移账号与运行账号分开授权，数据库仅监听本机或私网。备份需验收恢复后订单、库存流水和审批回执可对账。 [InnoDB 锁与事务](https://dev.mysql.com/doc/refman/8.4/en/innodb-locking-transaction-model.html)

### 4.1 事务与并发规则

1. **下单。** 取可信店铺及有效 SKU，按库存行主键排序。条件更新预占，要求 `on_hand - reserved >= quantity`。同事务写订单、行、预占、流水与幂等记录。任何一行失败整体回滚。
2. **支付与取消。** 锁定订单及预占，校验版本和状态。模拟支付将 `on_hand`、`reserved` 同时减去预占量，取消或超时仅释放预占。使用条件状态迁移保证支付与取消只能成功一方。失败重试用稳定幂等标识。
3. **退款与回仓。** 按订单行锁定并核对累计退款数量和金额。成功退款更新财务事实；实物入库由单独的验收入库事务触发，且同一验收只记一次库存流水。
4. **审批。** 保存发起人身份、目标版本、参数摘要和过期时间；按角色权限及用户 ID 分离发起和批准。批准后重新校验，业务变更、操作结果与审计同事务落库。结果未确认时按操作编号读取权威回执。
5. **导入与作业。** 小文件先完整校验再更新，同一文件或请求重试通过摘要和操作键识别。多实例执行定时任务时，用唯一作业键或可回收的数据库领取机制。先明确单实例演示和超时释放边界，正式调度再做故障恢复。

### 4.2 指标口径

以支付事实、订单行分摊、退款完成事件、验收产生的成本冲回、广告日统计和已记录运营成本作为来源。GMV 为已支付商品原价合计；净销售收入扣商家折扣与已完成退款；毛利再扣净商品成本；经营贡献利润再扣广告费和已记录直接运营成本。利润率、CTR、CVR、ROAS 在分母无效时返回空值与原因。广告归因收入单独展示。日汇总按店铺时区重算，两期区间长度对齐。响应附币种、口径版本、截止时间和缺失数据状态。

## 5. 实施顺序与验收

| 批次 | 开发内容 | 验收 |
| --- | --- | --- |
| B0 工程与契约 | 锁定版本，建立 Maven Wrapper、Compose、Flyway、健康检查。记录 Java REST 与前端当前字段差异。 | 干净环境一条迁移链完成，基础鉴权和 MySQL 连通测试通过；接口差异表经评审。 |
| B1 身份与基础资料 | 登录、店铺、平台建店、成员角色、分类、商品、SKU、客户读接口。 | 实际页面可登录、创建店铺、切店和管理商品；重复店铺编码、无权访问和跨店引用均被拒绝。 |
| B2 交易与库存 | 下单预占、模拟支付、取消、履约、部分退款、验收入库、补货库存和流水。 | 真实 MySQL 中 10 件库存、100 个独立并发请求最多 10 笔成功；取消一单后可新增一单。重复请求、竞态、回滚、跨店权限都具备测试。 |
| B3 营销与指标 | 促销分摊、广告日统计、销售与利润、库存风险、导入与对账。 | 前端两区间 KPI 与逐日记录能对账，覆盖空数据、零分母、退款跨日、时区边界和重复导入。 |
| B4 审批与治理 | 人工提案、审批、执行、回执、审计、通知与确定性库存巡检。 | 禁止自审、并发只接受一次决策，过期或目标版本变化拒绝执行；执行重试只产生一份业务回执。 |
| B5 前端切换与发布 | 按模块切换真实模式、关掉 Java 路由 Mock，跑全量关键联调。 | Playwright 使用独立 Java 和 MySQL 职责环境执行交易闭环，核对脱敏、权限、错误和可回滚部署。 |

每批按规格、测试基线、最小实现和回归推进。性能目标先沿用 PRD 的普通查询 P95 ≤300 ms 作为候选门槛，固定数据规模、并发和预热参数后再测。Redis、消息队列、对外支付、广告平台和 Agent 接入均需要独立的使用场景与验收证据。
