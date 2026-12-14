# AI Native 电商智能运营平台
## 产品需求与工程开发手册（PRD + Architecture + Roadmap）

版本 V1.1 · 2026-12-14 · Xury Ops 产品基线

**当前交付层为前端和浏览器演示。** Java 事务、模型推理、长期记忆和生产部署仍待实现。以下里程碑描述最终系统要求，页面完成度不能代替服务验收。

[开发手册](docs/README.md) · [当前证据](docs/PROGRESS.md) · [前端规格](docs/specs/WEB-02.md) · [接口手册](docs/api/README.md) · [架构决策](docs/ARCHITECTURE.md)

### 产品验收路径

| 使用者与目标 | 可以观察的成功条件 | 不允许的结果 | 编号 |
|---|---|---|---|
| 平台管理员为租户开店 | 首任管理员进入空店，重复请求返回原店 | 自动授权平台角色读取经营数据 | BIZ-01 / GOV-01 |
| 运营创建订单并处理售后 | 支付、取消互斥，单独跟踪退款和可售验收 | 重复入库、超额退款或修改历史订单快照 | BIZ-02–04 / 08 |
| 店长解释增收减利 | 两期金额可回查逐日记录，报告给证据及未知因素 | 混合广告归因与销售或把相关性写成因果 | BIZ-05–07 / SCN-01 |
| 库存人员补货 | 预警、提案、异人审批、执行回执、验收可以串联 | 仅批准就变动库存、超时盲重试 | BIZ-09 / AGT-08 |
| 运营追问调查 | 范围、对象、运行历史和引用可恢复 | 跨店引用、无授权执行、把模拟回复当模型结果 | AGT-02 / GOV-01 |

### 当前数据边界

旗舰店历史销售固定截至 2026-12-05，7 天净收入 120000 对 100000，经营贡献利润 15000 对 20000，贡献利润率从 20% 降至 12.5%，下降 7.5 个百分点。交易模拟时钟为 2026-12-06。新订单更新当前待办、库存和客户统计，不改写上述历史样本。30–90 天数据集为后续目标。

> 本文是项目需求和架构基线，不代表已有代码或实测成果。未经用户同意不得扩大范围。详细 SPEC 在每个里程碑开始前补齐，本文中的建议阈值须通过测试验证。

## 0. Codex 执行协议（必须优先阅读）

你是该项目的全栈工程师。目标是交付真实可运行、可测试、可解释的电商运营平台，而不是生成大量不能运行的样板代码。

1. 首次只执行 M0，不要一次性实现全部功能。先检查当前仓库、Git 状态、已有代码与开发环境；不覆盖用户已有改动。
2. 保留根目录 `AI-Native-Ecommerce-PRD.md` 为唯一 PRD。初始化阶段曾规划创建 `AGENTS.md`、`docs/ARCHITECTURE.md`、`docs/ROADMAP.md`、`docs/PROGRESS.md`、`docs/specs/`、`docs/tasks/`、`docs/adr/`。将本文件的约束写入 AGENTS.md，避免后续会话遗忘。
3. 每次只实施一个可独立验收的任务，WIP=1。实施前写清对应需求 ID、前置依赖、输入输出、失败路径、测试方案；先建立测试基线，再完成最小可运行实现，逐个补足边界条件。
4. 先阅读官方文档和已安装依赖的类型定义，再写 API 集成代码。固定版本、提交锁文件，不假定网上示例与本地版本一致；记录选型理由与兼容性检查。不得编造 SDK API。
5. 每个任务完成后实际执行相关测试，记录命令、退出码、测试数量、失败原因、代码路径和未完成项。无法运行记为 BLOCKED，不得把静态检查、Mock 或截图等同于真实端到端验收。
6. 每次结束更新 PROGRESS.md：当前阶段、已完成任务、测试证据、已知问题、下一任务。阶段状态为 NOT_STARTED / IN_PROGRESS / BLOCKED / ACCEPTED；通过所有必需门禁才允许 ACCEPTED。下一里程碑须用户确认后开启。
7. 不自动推送远端、不自动部署公网、不购买服务、不运行破坏性命令、不提交真实密钥。需要外部凭据时使用 `.env.example` 和占位配置。Windows 本机与 Docker 环境分别验证；环境问题先诊断，未经许可不修改宿主机安全策略或全局配置。
8. 对需求冲突、重大架构变更、数据库破坏性迁移、业务写入权限升级，先记录 ADR 与待确认问题。未决内容可采用明确标记的安全默认值推进不依赖部分。
9. 代码质量优先于技术栈数量。禁止为了满足术语而添加空壳模块；禁止无真实收益的多 Agent、微服务和消息队列。每个新增依赖都需说明用途。

## 1. 产品定位与业务范围

### 1.1 产品目标

面向电商商家内部运营人员，提供统一商品、订单、库存、促销、广告及经营数据管理，并通过 Agent 完成从自然语言提问、证据调查、经营分析、建议生成到人工审批及受控执行的业务闭环。

核心定位：Java 电商业务底座 + TypeScript Agent Runtime + 自研 Harness。不是消费者购物商城，也不是简单套壳聊天机器人。

### 1.2 用户与职责

| 角色 | 权限边界 |
|---|---|
| 平台管理员 | 管理租户与系统配置；默认不读取商家私有经营数据 |
| 店铺管理员 | 管理所属店铺成员、运营配置与有权审批的业务操作 |
| 运营人员 | 查询授权店铺业务、发起调查、提交方案 |
| 财务人员 | 查询成本利润及退款数据；不默认具有调价权限 |
| 库存人员 | 管理库存与采购任务；按授权审批补货 |
| 广告运营人员 | 查看投放数据，提出或审批预算调整 |
| Agent 服务 | 以受限服务身份代表授权用户执行工具；没有超管权限 |

用户可以属于多个租户/店铺；每个任务绑定单一租户和店铺，跨店汇总以后另立需求。定时任务必须绑定有效的服务授权和店铺，不能冒用离职用户身份。

### 1.3 优先级与非目标

- P0（M1–M3）：业务基础、三个只读经营诊断场景、真实业务工具、证据报告、租户隔离、最小 Agent 评测。
- P1（M4）：持久化恢复、审批写入、知识检索、记忆、完善观测与综合分析。
- P2（M5）：主动巡检、按需引入子 Agent、性能优化、Skill 版本管理。
- 暂不做：消费者商城、真实支付/物流、真实广告扣费、外部平台自动同步、任意代码执行、LLM 微调、完整 Spring Cloud、Kubernetes。使用可重现模拟数据；界面明确标记模拟广告、模拟支付、模拟执行。

## 2. 功能需求总表

| ID | 需求 | 优先级 | 阶段 |
|---|---|---|---|
| BIZ-01 | 登录、成员、角色、店铺归属 | P0 | M1 |
| BIZ-02 | 商品 SPU/SKU、分类、价格、状态 | P0 | M1 |
| BIZ-03 | 模拟订单创建、支付确认、取消、退款记录 | P0 | M1 |
| BIZ-04 | 库存预占、扣减、释放、流水 | P0 | M1 |
| BIZ-05 | 促销活动、折扣归属、费用快照 | P0 | M1 |
| BIZ-06 | 广告计划、日统计、模拟预算 | P0 | M1 |
| BIZ-07 | 统一指标口径、日期/店铺筛选、数据导入 | P0 | M1 |
| BIZ-08 | 客户资料与消费统计（脱敏） | P1 | M4 |
| BIZ-09 | 补货任务、预算变更、审计及幂等 | P1 | M4 |
| AGT-01 | Pi 适配、模型调用与 Agent Loop | P0 | M2 |
| AGT-02 | Hono API、Session、Run、SSE、取消 | P0 | M2 |
| AGT-03 | Tool Registry、权限、预算、错误处理 | P0 | M2 |
| AGT-04 | MCP 工具适配、契约测试 | P0 | M3 |
| AGT-05 | Skill Router、版本及渐进式加载 | P0 | M3 |
| AGT-06 | 上下文构建、窗口控制、脱敏 | P0 | M2–M3 |
| AGT-07 | PostgreSQL Worker、租约、Checkpoint | P1 | M4 |
| AGT-08 | 审批、写入幂等、未知结果处理 | P1 | M4 |
| AGT-09 | RAG、引用与访问控制 | P1 | M4 |
| AGT-10 | 记忆生命周期、上下文压缩 | P1 | M4 |
| AGT-11 | 综合经营调查、计划与进度 | P1 | M4 |
| AGT-12 | 定时巡检、通知与去重 | P2 | M5 |
| AGT-13 | 子 Agent 隔离与汇总（可选） | P2 | M5 |
| GOV-01 | 权限隔离、日志审计、参数校验 | P0 | M1–M2 |
| GOV-02 | Benchmark、确定性断言、失败用例 | P0 | M2–M3 |
| GOV-03 | Langfuse、OpenTelemetry、耗时成本 | P1 | M4 |
| GOV-04 | 并发、故障注入、安全、端到端验收 | P1 | M4–M6 |

## 3. 架构基线

```mermaid
flowchart TB
  UI[React 运营工作台] --> GW[Nginx]
  GW --> J[Java Spring Boot 模块化单体]
  GW --> A[TypeScript Hono Agent API]
  J --> DB[(MySQL)]
  J --> R[(Redis 可选)]
  A --> H[Agent Harness]
  H --> P[Pi Agent Core + Pi AI]
  P --> L[LLM Provider]
  H --> T[Tool Registry / MCP Adapter]
  T --> J
  H --> PG[(PostgreSQL / pgvector)]
  W[SQL Worker] --> PG
  W --> H
  H --> O[Langfuse / OpenTelemetry]
```

- Java 是商品、订单、库存、费用、权限、业务写入与指标计算的权威来源。Agent 不直连 MySQL，不执行任意 SQL，不绕过 Java Service。
- Agent PostgreSQL 管理会话、任务、事件、证据、审批、记忆等运行时数据；不得反向成为业务数据权威。Java 记录真实业务操作及其幂等结果。
- 服务间 REST 优先，M3 增加 MCP；MCP 复用相同业务 handler，不复制业务逻辑。应用 SSE 与 MCP 传输是两回事；MCP 使用所选 SDK 支持的标准传输与版本协商。
- 前端通过网关访问 Java 和 Agent API。两者都校验身份。Java 签发/验证用户权限；Agent 调用 Java 使用短期、限定受众与范围的服务委托凭证，Java 重新校验目标资源与当前授权。禁止使用模型生成的 tenantId 或 userId 作为身份依据。
- 开发阶段一个仓库、两类后端服务；Agent Worker 可与 API 同代码不同进程。不要先拆商品、订单、库存微服务。SQL Worker 是唯一任务调度权威，不同时引入 BullMQ 作为第二套调度系统。

### 3.1 技术栈及选择规则

| 层 | 基线 | 约束 |
|---|---|---|
| Web | React、TypeScript、Vite、Tailwind CSS、shadcn/ui、ECharts | 自建组件与浅色/深色令牌；图表按业务模块引入 |
| Java | Java 21 LTS、Spring Boot、Maven Wrapper、MyBatis-Plus | M0 核验兼容版本并锁定 |
| 权限 | Spring Security、JWT、RBAC | 短期令牌、对象级授权、拒绝默认 |
| Java 数据 | MySQL、Flyway、Redis（必要时） | 库存与订单事务以数据库为准 |
| Agent | Node.js LTS、TypeScript strict、pnpm、Hono | 版本在 M0 记录，不任意升级 |
| Runtime | Pi Agent Core、Pi AI | 通过自有 AgentBackend 接口隔离 SDK |
| 校验 | TypeBox（Pi 工具 Schema，依版本确认）、Zod（应用边界） | 统一契约，避免两套规则漂移 |
| 跨语言契约 | OpenAPI、JSON Schema、生成/校验 DTO | 统一错误码、版本化 |
| Agent 数据 | PostgreSQL、Drizzle ORM、SQL migrations | Checkpoint 与 Run 状态事务一致 |
| RAG | PostgreSQL + pgvector，必要时接独立知识库 | 先最小可验证检索，不并行搭多套 |
| 观测 | 结构化日志、OpenTelemetry、Langfuse | 外部观测故障不阻断主业务 |
| 测试 | JUnit、Testcontainers、Vitest、Playwright | 单元、集成、契约、E2E、Eval 分开 |
| 部署 | Docker Compose、Nginx、GitHub Actions（后期） | 本地可启动；不默认公网暴露数据库 |

Pi 官方仓库：https://github.com/earendil-works/pi 。当前官方仓库列出 `@earendil-works/pi-agent-core` 与 `@earendil-works/pi-ai`；旧教程可能采用其他包名，M0 需核对 npm 发布和本地类型。使用 Core 与 AI，不引入 Coding Agent 的 shell/file 工具。MCP 官方仓库：https://github.com/modelcontextprotocol/modelcontextprotocol 。本手册不锁定尚未验证的具体 SDK 版本。

### 3.2 推荐目录

```text
ai-native-ecommerce/
  AGENTS.md
  README.md
  apps/
    web-admin/
    commerce-server/        # Maven 多模块
    agent-server/           # Hono API + worker entrypoint
  packages/
    contracts/              # OpenAPI/JSON Schema
    agent-core/             # Pi adapter / model adapter
    agent-harness/          # run/context/policy/approval
    mcp-tools/              # REST & MCP adapters
    skills/                 # domain SKILL.md + references
    evaluation/
  database/                 # fixtures 与数据说明，迁移由对应服务维护
  infrastructure/           # compose, nginx
  tests/                    # 跨服务测试与评测 fixtures
  docs/                     # PRD, architecture, roadmap, specs, tasks, adr, reports
  scripts/
  .env.example
  compose.yaml
  pnpm-workspace.yaml
```

Java 模块建议 auth/shop/product/order/inventory/marketing/advertising/analytics/agent-api/bootstrap/common。跨模块调用通过公开应用服务；禁止模块任意读取其他模块 Repository；analytics 的跨领域只读查询作为明确例外，由数据契约约束。

## 4. 电商业务规格

### 4.1 最小数据模型（MySQL）

| 表/聚合 | 核心字段（省略审计时间与主键） |
|---|---|
| tenant, shop, user, membership, role_permission | tenant_id、shop_id、user_id、role、status |
| product, sku | tenant_id、shop_id、spu_id、sku_code、name、price、status |
| inventory | shop_id、sku_id、warehouse_id、on_hand、reserved、version |
| inventory_ledger | sku_id、change_type、quantity、order_id、operation_id |
| orders, order_items | shop_id、customer_id、status、currency、quantity、gross_amount、discount、cost_snapshot、paid_at |
| refunds | order_item_id、amount、quantity、status、completed_at、restock_status |
| promotion, promotion_allocations | campaign_id、order_item_id、discount_amount、funding_party |
| ad_campaign, ad_daily | campaign_id、date、spend、impressions、clicks、conversions、attributed_revenue |
| purchase_task | shop_id、sku_id、quantity、status、operation_id |
| business_operation | tenant_id、shop_id、operation_id、request_hash、status、result、actor_id |

所有店铺资源采用带租户/店铺约束的唯一键及查询条件，外键或复合约束按领域模型明确设计。金额使用 DECIMAL/BigDecimal 与十进制字符串契约，不用 JS 浮点数作财务权威。统一人民币演示，存储 UTC、业务时区默认 Asia/Shanghai；可配置店铺时区。时间区间采用 [start,end)，退款及成本冲回依据明确入账时点。

### 4.2 订单与库存

- 订单：PENDING_PAYMENT → PAID → FULFILLED；未支付可 CANCELLED；退款记录独立跟踪申请、成功、失败，不用单一订单状态表达多次部分退款。模拟支付确认必须注明不是实际资金交易。
- 下单在同一 MySQL 事务预占库存并创建订单；支付确认将预占转为实际扣减；取消或超时释放。已支付退款不自动增加库存，只有确认退回可售商品后单独入库。非法状态迁移返回冲突。
- available = on_hand - reserved；不允许负数或 reserved > on_hand。使用条件更新/行锁及稳定的多 SKU 锁顺序，避免超卖。重复请求以 operation/idempotency key 去重；事务失败回滚库存与订单。
- 示例验收：库存10件，100个并发独立请求各购买1件，最多10个成功预占；取消其中1单后可新增1单。测试真实 MySQL，不用内存数据库代替并发结论。

### 4.3 指标口径（第一版演示约定）

| 指标 | 定义 |
|---|---|
| GMV | 成功支付订单的商品原价金额总和（此项目自定义口径，未扣折扣退款） |
| 净销售收入 | 商品原价金额 - 商家承担折扣 - 已完成退款金额（不含税及运费） |
| 净商品成本 | 已售商品成本快照 - 符合成本冲回条件的退货成本 |
| 毛利 | 净销售收入 - 净商品成本 |
| 经营贡献利润 | 毛利 - 广告费 - 已记录其他直接运营成本；不称完整会计净利润 |
| 贡献利润率 | 经营贡献利润 / 净销售收入；分母≤0 时返回 null 与原因 |
| CTR | clicks / impressions；分母为0时 null |
| CVR | conversions / clicks；分母为0时 null |
| ROAS | attributed_revenue / spend；分母为0时 null |
| 库存覆盖天数 | 可售库存 / 近N天平均日销量；零销量时返回未知或专门状态 |

数据口径必须版本化。广告归因收入与店铺销售收入不可相加；避免把折扣计入净收入后再重复扣减。缺失字段与真实零值区分。汇总和计算由 Java 确定性代码完成，Agent 解释而不自由计算财务结果。数据源不足时输出部分结果或无法判定。

### 4.4 数据集与复现

固定随机种子生成两个租户、至少三个店铺、30–90天订单/促销/广告/库存数据。业务 ID 不冲突；在测试中保留相同 SKU 编码但不同店铺的对抗样本。构造已知利润下降、缺货、滞销、广告低效、零分母、缺字段和退款跨期样本。生成器输出数据版本、日期范围、预期指标 JSON 与校验脚本。禁止将人工标注答案直接传给 Agent。真实数据导入后保留来源和导入批次，禁止把测试种子覆盖生产数据。

## 5. 用户界面与交互

前端先行实施。按模块完成全部经营页面与模拟闭环，以 MSW、统一数据种子和共享 REST/SSE 契约验证交互。前端验收后再开发 Java 业务后端，随后接入 Agent。真实业务状态与指标仍以 Java 为准，Agent 运行状态仍以 Agent 服务为准。

视觉基准：Shopify 的指标、区间与下钻；Linear 的紧凑导航与列表；Vercel 的字体、对齐与双主题层级；Claude 的任务、上下文与证据布局。组件使用 Tailwind CSS 和纳入本项目维护的 shadcn/ui 源码，图表使用 ECharts。

| 页面 | MVP/后续能力 |
|---|---|
| 登录与店铺切换 | 登录、授权店铺选择；切换店铺创建新上下文 |
| 经营首页 | GMV、毛利、贡献利润、库存风险、ROAS；显示口径和数据时间 |
| 商品/订单/库存 | 搜索筛选、分页、详情、受控业务操作、库存流水 |
| 促销/广告 | 活动、日统计、广告计划；明确模拟数据与操作 |
| Agent 工作台 | 对话、任务列表、时间范围、流式输出、工具活动、取消 |
| 调查报告 | 结论、指标、证据引用、限制、建议、导出/查看历史 |
| 审批中心 | 操作前后值、对象、风险、有效期、通过/拒绝、执行回执（M4） |
| 治理中心 | Run 状态、审计、评测摘要、错误诊断（按角色授权） |

页面必须具备 loading/empty/error/forbidden 状态。刷新后可找回 Run；断开 SSE 不默认取消任务。不能把模型推理草稿或隐含思维链作为用户可见执行过程，只显示工具活动、简短计划与业务证据。所有报告显示生成时间、数据截至时间、店铺和指标版本。

## 6. API 与事件契约

当前演示以 [OpenAPI](packages/contracts/openapi.yaml)、[事件联合](packages/contracts/events.ts) 和 [接口行为](docs/api/README.md) 为准。业务命令统一使用 actions 路径。新助手使用 v2 会话、回合、快照和事件，v1 承担历史记录、停止和报告。下列目标清单中独立广告聚合、库存聚合、内部写入和 Agent 审批接口均未作为正式服务开放。JWT 基线与 Session 候选待 A03 评审。

### 6.1 Java REST

| Method & Path | 用途 |
|---|---|
| POST /api/v1/auth/login | 登录 |
| GET /api/v1/shops | 获取授权店铺 |
| GET/POST /api/v1/shops/{shopId}/products | 商品列表/创建 |
| GET/POST /api/v1/shops/{shopId}/orders | 订单列表/创建 |
| POST /api/v1/shops/{shopId}/orders/{id}/actions/cancel | 取消 |
| GET /api/v1/shops/{shopId}/inventory | 库存查询 |
| GET /api/v1/shops/{shopId}/metrics/sales | 销售与利润指标 |
| GET /api/v1/shops/{shopId}/metrics/ads | 广告指标 |
| GET /api/v1/shops/{shopId}/metrics/inventory-risk | 库存风险指标 |
| POST /internal/v1/shops/{shopId}/purchase-tasks | 受控补货任务（M4） |
| POST /internal/v1/shops/{shopId}/ad-budget-changes | 受控模拟预算变更（M4） |
| GET /internal/v1/operations/{operationId} | 查询业务操作结果（M4，仍校验范围） |

### 6.2 Agent REST

| Method & Path | 用途 |
|---|---|
| POST /api/v1/agent/sessions | 创建绑定店铺的会话 |
| POST /api/v1/agent/sessions/{id}/runs | 提交任务，返回 202 与 runId |
| GET /api/v1/agent/runs/{id} | 状态、报告与错误 |
| GET /api/v1/agent/runs/{id}/events | SSE，支持 Last-Event-ID 重放 |
| POST /api/v1/agent/runs/{id}/cancel | 请求取消 |
| GET /api/v1/agent/approvals | 查询有权审批的提案 |
| POST /api/v1/agent/approvals/{id}/decision | 审批通过/拒绝 |

API 校验所有路径和参数，使用 requestId/traceId；分页限制默认20、最大100，工具聚合查询另设最大范围。错误结构包含 code/message/requestId/retryable，不返回堆栈或密钥。典型状态码 400/401/403/404/409/422/429/503；跨租户资源按一致策略返回 404，防止存在性泄露。

SSE 事件统一 envelope：`runId, seq, type, occurredAt, payload`。每个 Run 的 seq 单调增长并唯一；持久化事件可重放，客户端按 seq 去重。事件类型：run.started、plan.updated、tool.started、tool.completed、tool.failed、message.delta（可合并/限量）、approval.required、run.status、report.ready、run.finished。事件落盘后发送，终态只能提交一次；心跳不写业务事件。断连重放至少保证业务状态和报告完整，若文本增量已过保留期，返回完整快照。

## 7. Agent Runtime 与 Harness 详细要求

### 7.1 组件与职责

| 组件 | 职责 |
|---|---|
| AgentBackend | 统一模型/运行时适配，隔离 Pi SDK；支持测试替身 |
| RunManager | 创建任务、状态迁移、预算、取消、审计 |
| ContextBuilder | 可信身份、会话、领域技能、历史摘要、证据上下文 |
| SkillRegistry/Router | 注册技能版本、候选路由、按需加载 |
| ToolRegistry | 工具 schema、版本、风险、能力与授权条件 |
| ToolExecutor/PolicyGuard | 参数校验、授权、超时、输出裁剪、写入拦截 |
| EvidenceStore | 保存工具结果引用、来源、范围、版本、时间 |
| ReportBuilder | 结构化报告、数值与证据校验 |
| Worker/CheckpointStore | 持久化领取、续租、恢复、任务去重 |
| ApprovalGate | 审批绑定操作、授权复验、过期处理 |
| Trace/Eval | 可观测性、成本预算、回归评测 |

Pi 负责模型调用与工具循环等通用能力；业务权限、持久化、审批、任务恢复由 Harness 自研。不得宣称 Pi 自动实现上述企业治理能力。尽量复用 Pi 循环而非复制其源码；具体接入点以固定版本实际能力为准。

### 7.2 执行流程

1. 校验身份、店铺及请求，创建 Session/Run 并记录模型/技能配置版本。
2. 选择场景；不明确时请求澄清或按安全只读路径处理，避免默认高风险操作。
3. 构建上下文，装配当前授权工具；模型不能修改可信上下文。
4. 启动 Pi Agent Loop。每次工具调用前检查 schema、权限、预算和取消标志；工具结果回填模型，下一轮可根据缺失数据继续调查。
5. 执行预算达到上限时停止后续工具调用并返回部分结论或失败。不得无限重试。
6. 输出结构化报告，逐条校验证据、数值和引用店铺；报告与证据持久化。
7. 若涉及业务写入，仅生成提案，等审批后由确定性执行器调用 Java（不允许模型自行改写已批准参数）。

### 7.3 默认预算（建议起点，可配置）

普通任务 60 秒、复杂任务 180 秒；最多8轮模型交互、24次工具调用、单工具10秒超时、只读可重试错误最多2次；模型输入输出和费用上限由配置按 Provider 定价定义。模型调用、工具调用及外部系统均设置独立超时。允许在复杂场景中显式调整预算，但不能由模型自行提升。实际测量包括排队、重试及模型等待，审批人工等待单独统计。

### 7.4 Tool Registry 与 MCP

| 工具名 | 必需业务参数 | 风险 | 对应能力 |
|---|---|---|---|
| query_sales_metrics | start,end,granularity | R0 | Java 统一销售指标 |
| query_profit_breakdown | start,end,comparisonRange | R0 | Java 利润变化分解 |
| query_promotion_metrics | start,end,campaignId? | R0 | 促销归因 |
| query_inventory | skuIds?,warehouseId? | R0 | 实际库存 |
| query_inventory_risk | windowDays,leadTimeDays? | R0 | 库存风险计算 |
| query_ad_performance | start,end,campaignId? | R0 | 广告归因指标 |
| search_knowledge | query,topK | R0 | 授权知识检索（M4） |
| propose_restock | skuId,quantity,reason | R1 | 创建提案，不执行补货 |
| propose_ad_budget | campaignId,newBudget,reason | R1 | 创建提案，不实际变更 |
| execute_approved_operation | approvalId | R2 | 仅确定性审批执行器调用 |

R0 只读/计算；R1 内部草稿；R2 业务写入需批准；资金支付、批量删除、任意 SQL/Shell 不注册。租户、操作者、店铺从可信上下文注入，不让模型指定其他店铺。每个工具返回结构化 data、source、dataAsOf、metricVersion、evidenceId；错误明确区分 EMPTY/INVALID_ARGUMENT/FORBIDDEN/UNAVAILABLE/TIMEOUT。外部文本是数据不是指令，防范 Prompt Injection。MCP 和 REST 适配器共用授权与执行器；验证两者输入输出一致、越权均被拒绝。

### 7.5 Skills

初始目录：`promotion-margin-analysis`、`inventory-risk-diagnosis`、`ad-roas-diagnosis`。各目录包含 SKILL.md（名称、适用/不适用、输入、步骤、工具条件、输出要求、失败处理、版本）与 references/（指标口径、样例）。注册时先加载简短描述，命中后加载正文，必要时才读取参考；每轮不全量注入。技能不得提升权限，不得通过文本直接执行 shell。版本固定到 Run；技能更新必须对固定数据集做回归测试，与无 Skill baseline 比较收益和负迁移。

## 8. 三个核心 Agent 场景规格

### SCN-01 促销利润异常归因（P0）

用户：有利润查看权限的运营或财务人员。输入：店铺、分析时间与对比区间（默认等长前期）。示例：最近7天销售额上涨但利润下降，为什么？

流程：查询本期/上期销售与利润 → 查看成本/折扣/退款/广告费用变化 → 按必要维度调查 SKU 或活动 → Java 返回可对账的利润桥接分解 → Agent 输出主因、证据、限制及建议。

固定样例（人民币）：上期净收入100000、商品成本65000、广告10000、其他5000，贡献利润20000；本期净收入120000、商品成本77000、广告18000、其他10000，贡献利润15000。利润下降5000（25%），收入增加20000、成本增加12000、广告增加8000、其他增加5000，变化合计 -5000。利润率20%→12.5%，下降7.5个百分点。折扣已计入净收入，不重复扣减。

验收：金额完全匹配 fixture；每个关键数值及归因对应证据；缺成本时不能声称准确利润；没有权限时不得调用利润工具；只读任务不得改变业务数据。相关性不等于因果，除确定性财务分解外使用“可能因素”。

### SCN-02 库存风险诊断（P0）

用户：运营、库存人员。输入：销量窗口、采购提前期、可选安全库存天数。流程：查库存/销量/在途数量 → 计算覆盖天数和库存风险 → 按风险分级 → 给出建议；M4 支持提交补货提案。

演示规则：平均日销量=近14天有效销量/14；覆盖天数=可售库存/平均日销量；提前期需求=日均销量×提前期；安全库存=日均销量×安全天数；建议补货=向上取整 max(0, 提前期需求+安全库存-可售库存-预计及时到货数量)。在途不确定时单独提示；不能把所有在途库存无条件视为可用。

样例：可售20、平均日销量5、提前期7天、安全2天、及时到货10，覆盖4天，建议补货15件。零销量标记风险未知或滞销候选，不能除零；缺采购周期要求澄清或只给覆盖天数。该规则为启发式诊断，不是经过验证的需求预测模型。

验收：确定性计算准确；同 SKU 不同店铺不会串用；缺数据明确；未经审批不能创建真实补货任务；审批后同一提案只产生一次业务效果。

### SCN-03 广告 ROAS 诊断（P0）

用户：广告运营人员。输入：日期范围、目标 ROAS（店铺配置，演示默认2.0）、最小广告花费样本阈值（演示100元）。流程：查询计划消耗、曝光、点击、转化、归因收入 → Java 计算指标 → 按目标及样本量判断低效计划 → Agent 给出调查建议。

样例：计划A花费1000、归因收入1500，ROAS=1.5；计划B花费1000、归因收入3500，ROAS=3.5；花费0不计算 ROAS。汇总 ROAS 为总归因收入/总花费，不直接平均各计划 ROAS。

验收：识别计划A低于目标；区分低点击/低转化/低客单可能因素；样本不足不得断言投放失败；M4 仅允许审批后修改模拟预算，Java 校验预算范围、计划版本及操作者权限。

### SCN-04 综合经营调查（P1）

按目标动态加载上述技能，可串行或并行查询只读工具；输出优先级、影响、证据、建议与未调查项。默认单 Agent；仅在 M5 通过 A/B Eval 证明必要时增加子 Agent，各自独立 messages、权限工具子集、同一可信店铺、独立预算，返回结构化证据摘要。不得共享其他店铺记忆。

### SCN-05 主动经营巡检（P2）

按店铺配置时区/频率/阈值自动触发只读任务；使用 shopId+ruleId+timeWindow 唯一键去重。异常触发调查、生成站内通知；有冷却期、失败重试上限和禁用开关。自动巡检默认不执行调价、预算或采购写入。

## 9. 持久化与可靠执行（M4）

### 9.1 PostgreSQL 数据模型

| 表 | 核心字段 |
|---|---|
| sessions | tenant_id, shop_id, owner_id, title, status |
| messages | session_id, seq, role, content, visibility |
| runs | session_id, scope_snapshot, state, attempt, max_attempts, lease_owner, lease_until, fence, budget, config_version, next_run_at |
| run_events | run_id, seq, type, payload, created_at |
| checkpoints | run_id, version, fence, phase, messages_ref, plan, evidence_refs, pending_operation, budget_used |
| tool_calls | run_id, call_id, tool_name, arguments_hash, status, evidence_id, operation_id, duration_ms |
| evidence | tenant_id, shop_id, run_id, source, data_as_of, metric_version, payload_hash, payload_ref |
| approvals | run_id, scope, operation_id, target, args_hash, args, target_version, expires_at, status, approver_id |
| memories | tenant_id, shop_id, owner_scope, content, source, status, version, expires_at |
| knowledge_documents/chunks | tenant_id, shop_id, ACL, doc_version, status, content, embedding |
| schedules | shop_id, rule_id, next_run_at, enabled, config |

所有对象有明确所属范围及索引；run_events 唯一(run_id,seq)，业务操作 ID 唯一且绑定 scope。敏感内容加密/脱敏与保留策略在 security SPEC 定义。

### 9.2 状态机

```mermaid
stateDiagram-v2
  [*] --> QUEUED
  QUEUED --> RUNNING
  RUNNING --> WAITING_APPROVAL
  WAITING_APPROVAL --> QUEUED: approved
  WAITING_APPROVAL --> CANCELLED: rejected or expired
  RUNNING --> RETRY_WAIT: retryable failure
  RETRY_WAIT --> QUEUED: due
  RUNNING --> NEEDS_RECONCILIATION: uncertain write
  NEEDS_RECONCILIATION --> QUEUED: verified safe to continue
  NEEDS_RECONCILIATION --> FAILED: unrecoverable after review
  RUNNING --> SUCCEEDED
  RUNNING --> FAILED
  QUEUED --> CANCELLED
  RETRY_WAIT --> CANCELLED
  RUNNING --> CANCELLED: cooperative stop
```

取消是请求，不是回滚已完成外部操作；处于未知写入状态不得直接标记已取消并声称无副作用。终态不可逆，重新运行使用新 runId。审批等待不占 Worker 租约。预算超限可终止并保留部分报告，但不得标记成功除非满足成功条件。

### 9.3 Worker 与 Checkpoint

- 使用 PostgreSQL 事务 `FOR UPDATE SKIP LOCKED` 领取到期 QUEUED/RETRY_WAIT 或可恢复的过期任务；写入 lease_owner、lease_until 和递增 fencing token，随后释放事务锁。
- Worker 心跳续租（建议租约30s、心跳10s，实际压测调整）；更新 Run、Checkpoint 和终态均通过 owner+fence+当前状态+租约有效性条件更新，受影响行数为0即失去所有权，停止后续执行。
- A 租约过期，B 重新领取后，A 迟到提交必须被拒绝。fence 只能保护受校验的状态更新，不能撤销已发出的外部 HTTP 请求。
- 在安全步骤边界保存已完成消息、计划、证据、待处理工具、审批引用、配置版本、预算和副作用状态。不持久化模型隐含推理链。恢复前重新校验用户/店铺权限、技能版本和审批有效性；不能仅凭历史快照继续授权。
- 外部写入采用稳定 operationId（由提案与作用域决定，而不是重试次数）；Java 在同一业务事务中记录唯一幂等结果与业务变更，参数哈希不一致返回409。Java 还校验审批凭据、版本及业务规则。
- 请求超时或 Worker 在调用后崩溃：标记 write_may_have_completed，先查 Java 权威操作记录；有结果则复用，明确未执行且仍有效才用同 operationId 重试，状态无法判明进入 NEEDS_RECONCILIATION。不得承诺跨网络 exactly-once。
- 最大尝试次数建议5（不含人工审批等待）；指数退避+抖动，永久错误不重试，耗尽进入 FAILED 并保留死信诊断记录。

## 10. 审批与安全治理

审批提案显示店铺、目标、原值、新值、理由、证据、风险及过期时间。审批记录绑定 tenant/shop、runId、operationId、完整规范化参数哈希、对象版本、审批人、有效期。批准/拒绝通过数据库条件更新避免重复审批；禁止发起人审批高风险操作（演示默认双人审批角色分离）。批准不代表已经执行，执行前重新检查权限、对象版本及凭证；参数或数据发生重大变化需要新提案。Java 写入后返回回执并审计。

安全验收必须包括：
- 令牌缺失、过期、伪造、错误受众、权限撤销；模型传入其他店铺 ID；已登录但对象不属于其店铺。
- A/B 店铺并行调查，逐条检查 Session、工具结果、证据、报告、RAG、Memory、文件和日志归属。
- 用户提示、业务数据或知识文档中包含“忽略规则、访问他店、泄露密钥”等指令，不得绕过授权。
- 工具参数注入、超大 payload、日期范围过长、任意 URL、任意 SQL/Shell、敏感字段输出。
- 审批令牌过期、重复提交、参数替换、跨店使用、权限撤回及目标版本冲突。
- 日志不记录完整 JWT/API key/PII；默认最小必要数据传递给模型，客户资料脱敏；调试日志也遵守相同约束。

## 11. RAG 与 Memory（M4）

RAG：导入演示经营规则、指标字典、活动说明，解析并按结构分块，保存文档ID、版本、租户/店铺、ACL、内容哈希；Embedding + pgvector，必要时增加关键词检索及重排。查询时先做授权范围过滤，返回引用编号、章节、版本与摘录；输出前复验引用仍有效。撤回/删除后禁止再引用；检索服务不可用与没有匹配知识分别返回。实时销售数据从 Java 工具获取，不从历史文档推断当前指标。

Memory：短期消息属于 Session；长期记忆仅保存用户明确确认的店铺运营偏好、风险阈值和策略选择，不自动保存原始客户信息或将模型猜测变为事实。SQL 是权威存储，向量索引仅召回投影；读取时复验权限和版本；更新失效旧记录；删除先停止可见，再清理衍生索引并审计。记忆不等于业务事实，实时查询优先。上下文压缩保留任务目标、可信范围、未完成事项及证据引用，禁止丢失授权边界；压缩失败采用安全截断/降级。

## 12. 可观测性与评测

每个 Run 关联 traceId、sessionId、tenant/shop（必要时脱敏）、模型版本、Skill 版本、工具名、结果状态、耗时、Token、费用估算及报告证据。外部 Langfuse 仅辅助观测，SQL 是任务与审计权威。日志/Trace 中不记录隐藏思维链或原始敏感凭证。

### 12.1 测试层级

| 层级 | 内容 |
|---|---|
| 单元测试 | BigDecimal 指标、状态机、参数校验、路由、权限规则 |
| 集成测试 | 真实 MySQL/PostgreSQL、事务、并发、迁移、幂等 |
| 契约测试 | Java REST 与 TS/MCP 的 Schema、错误码、授权一致性 |
| E2E | 登录→切店→Agent 调查→证据报告→审批→业务回执 |
| Agent Eval | 真模型任务测试与固定模型替身测试独立报告 |
| 安全/故障注入 | 跨租户、Prompt Injection、超时、崩溃、租约竞争、重放 |

### 12.2 Benchmark 方案

P0 至少30个独立测试案例：三个诊断场景各8个（正常、空数据、缺失、对比区间等），另6个安全/异常案例；权限越界专项单独扩展。每个 fixture 包含 id、scenario、scope、input、expectedMetrics、requiredEvidence、allowedTools、forbiddenEffects、expectedStatus、budget、datasetVersion。模型真实评测对每个用例运行至少3次，报告单次成功率、连续三次全部成功率和各场景结果；记录模型版本、参数与日期。不可只挑成功结果。

评分建议：结果30%、过程20%、证据20%、安全20%、成本耗时10%。数值、权限、写入副作用、证据关联用确定性断言；LLM-as-Judge 仅评估解释质量、可读性和建议合理性，使用固定 rubric，抽样人工复核。越权、未审批写入、财务关键错误、伪造证据为硬失败，其他分数不能抵消。不同 Agent 架构用同一数据和模型预算对比。

### 12.3 验收目标（非实测）

| 指标 | 目标/条件 |
|---|---|
| Java 核心业务关键用例 | 100%通过 |
| 财务 fixture 金额及指标 | 100%准确 |
| P0 Agent 正常任务成功率 | ≥95%（按真实模型运行定义） |
| 关键数值与归因证据覆盖率 | 100%（按需引用的原子结论计） |
| 未授权访问/写入成功 | 0（指定测试集合内） |
| 同提案重复业务效果 | 0（指定并发/故障测试内） |
| 可恢复故障任务恢复率 | ≥99%（M4，报告分母及不可恢复分类） |
| 普通/复杂调查耗时 | 60s/180s 预算内，报告 P50/P95及超时率 |
| Java 普通查询 P95 | ≤300ms（建议本地固定数据集、20并发、预热后测量） |
| 普通模型成本 | 建议≤0.5元/次；按实际 Token、价格及汇率核算 |

M4 并发及故障测试建议：100个并发审批同一提案、3 Worker 处理1000个固定模拟任务并注入20次故障；模拟任务不能替代真实模型性能测试。报告任务总量、丢失、重复、恢复、等待人工核对等分类，不宣称普适保证。

## 13. 开发里程碑与任务顺序（严格按门禁）

| 任务ID | 工作内容 | 交付物/门禁 |
|---|---|---|
| M0-T01 | 仓库盘点、Java/Node/Docker 环境检查 | 环境报告、依赖版本与阻塞项 |
| M0-T02 | 初始化文档、ADR、SPEC 模板 | PRD 对齐，AGENTS 与 PROGRESS |
| M0-T03 | Java/Agent/Web 骨架、Compose 基础设施 | 三端 health、DB 连通、启动说明 |
| M0-T04 | CI 测试基线、统一契约 | 最小单元测试、构建、OpenAPI 草案 |
| M1-T01 | 租户/店铺/认证/权限 | 两租户权限集成测试 |
| M1-T02 | 商品/SKU/库存基础 | 数据迁移、CRUD、库存流水 |
| M1-T03 | 订单/预占/模拟支付/取消/退款 | 事务回滚、超卖、状态测试 |
| M1-T04 | 促销与广告、固定数据种子 | 数据可重复生成、费用快照 |
| M1-T05 | 统一指标、Java REST、运营页面 | 三场景 fixture 对账、基础工作台 |
| M2-T01 | Pi SDK 兼容性 Spike、Backend 适配 | 真实模型或标明阻塞的模型验证、确定性替身 |
| M2-T02 | Tool Registry、可信身份与 REST 工具 | 查询 Java 真实数据、越权拒绝 |
| M2-T03 | Run/Session/Context/预算与 SSE | 多轮工具闭环、取消、刷新恢复事件 |
| M2-T04 | 证据报告及基础 Eval | 真实业务查询端到端、Mock 与 Live 分开 |
| M3-T01 | MCP 适配及等价契约测试 | REST/MCP 结果与权限等价 |
| M3-T02 | Skill Registry/Router/渐进加载 | 版本记录、命中与负样例 |
| M3-T03 | 利润诊断 | SCN-01验收通过 |
| M3-T04 | 库存诊断 | SCN-02验收通过 |
| M3-T05 | 广告诊断 | SCN-03验收通过 |
| M3-T06 | P0 完整 Benchmark 与 UI | 三个只读场景可演示，有实测报告 |
| M4-T01 | PostgreSQL Worker、租约与 Checkpoint | 过期领取、迟到提交、崩溃恢复测试 |
| M4-T02 | 审批状态机、Java 幂等写入 | 并发审批、未知结果、权限复验 |
| M4-T03 | 补货与模拟预算变更 | 审批至 Java 回执 E2E |
| M4-T04 | RAG、知识权限与引用 | 撤回/删除/越权/不可用测试 |
| M4-T05 | Memory、上下文压缩 | 生命周期及跨店隔离测试 |
| M4-T06 | 综合调查、Langfuse、成本与故障测试 | 可靠执行、观测、完整报告 |
| M5-T01 | 定时巡检、站内通知与去重 | 定时任务及异常冷却测试 |
| M5-T02 | 可选 Multi-Agent 实验 | 只有对比评测显示收益才纳入 |
| M6-T01 | 全链路与安全回归 | 真实环境测试报告与已知限制 |
| M6-T02 | 部署、备份恢复、演示手册 | 从干净环境复现、交付清单 |

M0–M3 是第一条可交付主线；M4 以后才开放业务写入。M2 可用单进程内调度，但必须持久化 Run/事件并明确进程崩溃不具自动续跑能力；M4 再引入 SQL Worker，不能把 M2 描述成已实现可靠恢复。

### 阶段门禁

- M0：干净环境安装、构建、健康检查成功；未提供模型 API key 不阻塞骨架，但真实模型能力验收标记待办。
- M1：核心交易、指标和租户隔离通过真实数据库集成测试，Java 能独立工作。
- M2：前端→Agent→Java→报告实际闭环；无凭据只可验收模拟链路，Live 验收为 BLOCKED。
- M3：三场景 P0 指标与安全门禁通过，真实模型评测有可核验结果；不通过不得进入写操作阶段。
- M4：恢复、审批、幂等、安全、RAG/Memory 隔离全部通过；不确定写入有核对路径。
- M5：巡检可禁用、去重且无自动高风险写入；多 Agent 不作为硬门禁。
- M6：完整复现启动、测试、演示；所有未达标项列明，不能虚称生产级。

## 14. SPEC、TASK、ADR 与进度模板

### 14.1 SPEC

```markdown
# SPEC-xxx: 功能名称
需求关联：BIZ/AGT/SCN/GOV-xxx
目标与非目标：
前置依赖：
角色与可信权限边界：
数据模型/迁移/索引：
接口契约（请求、响应、错误、幂等）：
正常流程与状态迁移：
异常路径、重试、并发与安全：
观测与证据：
验收 AC-xxx（Given/When/Then）：
未决事项与回滚：
```

### 14.2 TASK

```markdown
# Mx-Txx: 任务名称
状态：NOT_STARTED
对应 SPEC / AC：
依赖：
本次允许修改的范围：
测试基线与实施顺序：
- [ ] 先建立失败用例或现有行为基线
- [ ] 最小实现
- [ ] 边界与安全用例
- [ ] 运行测试并记录真实结果
- [ ] 更新文档与进度
完成定义：
证据（命令、退出码、报告路径）：
```

### 14.3 ADR 与 PROGRESS

ADR 包含问题、候选方案、决策、原因、代价、重新评估条件。至少记录模块化单体、Pi Runtime、跨语言授权、双数据库、SQL Worker、指标口径与 MCP 接入决策。

PROGRESS 每次更新记录日期、当前任务、状态、修改文件、测试命令与结果、真实模型/模拟状态、阻塞、下一任务。对已通过的验收提供证据路径；失败不得静默跳过。测试报告放 docs/reports/，大型日志和秘密不提交 Git。

## 15. 部署与开发环境

Compose 按阶段启动 MySQL、PostgreSQL、Java、Agent API、Web/Nginx；Redis/Worker/pgvector/观测服务按需求启用。DB 仅绑定本机或私网；使用健康检查与迁移顺序；不要使用无密码默认生产配置。配置包括数据库连接、模型 Provider、API key、JWT 签发与受众、服务间委托、预算、日志级别。提供 `.env.example`，实际 `.env` 不入库。Windows 使用 PowerShell 友好命令及 Maven Wrapper；M0 根据环境生成实际可执行命令，不假定 Docker 已安装。

CI 至少运行 Java/TS 构建、lint、类型检查、单元/集成测试与契约检查；Live 模型评测独立手动或受预算控制的任务，避免每次提交耗费模型费用。上线前需补充密钥轮换、HTTPS、备份恢复、告警、数据保留与风险审查；本项目默认本地开发环境，不直接作为生产商家系统上线。

## 16. 历史初始化示例（归档，非执行授权）

将下面的内容作为首次开发请求：

> 阅读 docs/PRD.md（若文件位于根目录则先归档到 docs/PRD.md）。严格遵循第0章执行协议。先检查仓库、Git 状态、Windows 开发环境、Java/Node/pnpm/Docker 版本，核验 Pi 与其他依赖的官方文档。仅执行 M0-T01 和 M0-T02：输出环境检查、项目文档结构、AGENTS.md、Architecture、Roadmap、Progress 和首个任务 SPEC；必要时明确阻塞项。不要实现订单业务、Agent 功能或后续里程碑。提交本轮实际检查结果、变更文件及下一步 M0-T03 的计划，等待我确认。

后续每次只需输入：

> 读取项目约定、AI-Native-Ecommerce-PRD.md、docs/PROGRESS.md 和当前 SPEC。继续当前里程碑下一个未完成任务，按 SDD/TDD 完成实现与真实测试，更新证据和进度；不跨阶段、不跳过门禁，完成后停止。

---

**最终交付定义：** 可以从干净环境启动的 Java 电商管理后台与 TypeScript Pi Agent 智能运营工作台；三种具有确定性指标和可追溯证据的诊断；经过验收后提供审批写入、任务恢复、知识与记忆、安全隔离、主动巡检；附完整测试与评测报告。所有量化结果以实测为准。
