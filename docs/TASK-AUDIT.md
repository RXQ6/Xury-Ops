# B0–B5 任务核查索引

依据 POSTGRESQL-REVIEW §8.1，顺序与原计划一致。索引用于定位复验入口，不代表已逐项验收。Java 类位于 apps/commerce-server/src，脚本路径相对服务目录。V 表示数据库迁移，JAVA 指 docs/specs。

[验收记录](backend/VERIFICATION.md) · [浏览器、压测和恢复证据](evidence/java-08) · [阶段门禁](backend/POSTGRESQL-REVIEW.md)

| 任务 | 核查入口 | 复验范围 |
|---|---|---|
| B0-T01　环境与检出核对 | 环境与分支 README.md | 按阶段门禁复验 |
| B0-T02　ADR 决策与 A03 | 架构决策 docs/backend/POSTGRESQL-REVIEW.md | 独立 ADR 复核 |
| B0-T03　Java 契约基线与迁移表 | 契约 packages/contracts/commerce.openapi.yaml | 按阶段门禁复验 |
| B0-T04　Java 工程与构建锁定 | 构建 apps/commerce-server/pom.xml | 按阶段门禁复验 |
| B0-T05　PostgreSQL、Flyway 与角色 | 角色 deploy/roles.sql | 按阶段门禁复验 |
| B0-T06　异常、日志与观测基线 | 请求追踪 RequestTrace.java | 按阶段门禁复验 |
| B0-T07　Testcontainers 与 CI | 集成测试 .github/workflows/commerce.yml | 按阶段门禁复验 |
| B0-T08　模块依赖检查 | 模块依赖 pom.xml | 自动约束 |
| B0-T09　前端联调开关 | 联调入口 JAVA-07 | 原演示页面逐页复验 |
| B1-T01　用户、租户、成员 | 组织 Directory.java | 按阶段门禁复验 |
| B1-T02　登录、会话、退出 | 认证 Security.java | 按阶段门禁复验 |
| B1-T03　RBAC、范围与 RLS | 授权 Access.java | 跨租户全矩阵 |
| B1-T04　平台开店与首任管理员 | 开店 Directory.java | 按阶段门禁复验 |
| B1-T05　切店与身份隔离 | 切店 JAVA-07 | 原演示页面逐页复验 |
| B1-T06　角色与成员保护 | 管理员保护 V7 | 按阶段门禁复验 |
| B1-T07　商品、分类与 SKU | 商品 Catalog.java | 按阶段门禁复验 |
| B1-T08　成本与价格 | 历史价格 V8 | 按阶段门禁复验 |
| B1-T09　默认仓和零库存 | 库存初始化 Catalog.java | 按阶段门禁复验 |
| B1-T10　客户最小档案 | 客户 Browse.java | 按阶段门禁复验 |
| B1-T11　Redis 限流与缓存试验 | 登录限流 LoginLimit.java | 业务缓存收益未验证 |
| B1-T12　身份商品页面联调 | 页面 JAVA-07 | 原演示页面逐页复验 |
| B2-T01　余额与双增量流水 | 库存流水 Trade.java | 按阶段门禁复验 |
| B2-T02　统一幂等与回执 | 幂等 Store.java | 按阶段门禁复验 |
| B2-T03　下单预占 | 下单 Trade.java | 按阶段门禁复验 |
| B2-T04　模拟支付 | 支付 Trade.java | 按阶段门禁复验 |
| B2-T05　取消释放 | 取消 Trade.java | 按阶段门禁复验 |
| B2-T06　履约与剩余量 | 履约 Trade.java | 按阶段门禁复验 |
| B2-T07　部分退款与尾差 | 退款 Money.java | 按阶段门禁复验 |
| B2-T08　仓内与退回验收 | 验收 Trade.java | 按阶段门禁复验 |
| B2-T09　库存导入 | 导入 Catalog.java | 按阶段门禁复验 |
| B2-T10　Quartz 持久调度试验 | 调度 Jobs.java | 按阶段门禁复验 |
| B2-T11　到期关闭与兜底 | 过期 Expiry.java | 按阶段门禁复验 |
| B2-T12　Outbox 恢复与租约 | 租约 PaymentEvents.java | 按阶段门禁复验 |
| B2-T13　RocketMQ 投递与去重试验 | 消息 PaymentRelay.java | 按阶段门禁复验 |
| B2-T14　并发与故障注入 | 故障 JAVA-08 | 故障组合 |
| B2-T15　完整交易页面联调 | 页面 JAVA-07 | 原演示页面逐页复验 |
| B3-T01　促销活动 | 活动 Catalog.java | 按阶段门禁复验 |
| B3-T02　折扣承担与分摊 | 优惠 Trade.java | 按阶段门禁复验 |
| B3-T03　广告计划 | 广告 Catalog.java | 按阶段门禁复验 |
| B3-T04　广告日统计 | 日数据 verification/routes.py | 广告数据由脚本注入 |
| B3-T05　固定数据生成器 | 样本 verification/scale.sql | 完整三场景造数 |
| B3-T06　直接运营费用 | 费用 V3 | 费用录入入口 |
| B3-T07　销售口径 | 销售 Metrics.java | 按阶段门禁复验 |
| B3-T08　贡献利润与冲回 | 利润 Metrics.java | 按阶段门禁复验 |
| B3-T09　广告 ROAS | 广告指标 Metrics.java | 按阶段门禁复验 |
| B3-T10　库存风险 | 风险 RiskMapper.java | 按阶段门禁复验 |
| B3-T11　客户消费净额 | 客户净额 Browse.java | 按阶段门禁复验 |
| B3-T12　按日汇总与重建试验 | 日报 V10 | 按阶段门禁复验 |
| B3-T13　缓存与 SQL 对照 | 缓存 JAVA-06 | 缓存对照 |
| B3-T14　三场景对账及联调 | 对账 JAVA-07 | 三场景签收 |
| B4-T01　人工提案 | 提案 Governance.java | 按阶段门禁复验 |
| B4-T02　异人审批 | 审批 Governance.java | 按阶段门禁复验 |
| B4-T03　拒绝与过期 | 过期 Governance.java | 按阶段门禁复验 |
| B4-T04　版本复验与执行 | 执行 Governance.java | 按阶段门禁复验 |
| B4-T05　补货任务 | 补货 Governance.java | 按阶段门禁复验 |
| B4-T06　补货验收 | 入库 Governance.java | 按阶段门禁复验 |
| B4-T07　模拟预算变更 | 预算 Governance.java | 按阶段门禁复验 |
| B4-T08　回执与未知结果核对 | 回执 Governance.java | 按阶段门禁复验 |
| B4-T09　审计查询 | 审计 Store.java | 按阶段门禁复验 |
| B4-T10　通知与逐人已读 | 通知 Governance.java | 按阶段门禁复验 |
| B4-T11　库存规则巡检选配 | 巡检 Governance.java | 自动调度范围另审 |
| B4-T12　治理页面联调 | 页面 JAVA-07 | 原演示页面逐页复验 |
| B5-T01　契约全量回归 | 接口 verification/routes.py | 异常契约 |
| B5-T02　真实业务 E2E | 场景 JAVA-07 | 原演示页面逐页复验 |
| B5-T03　跨租户复验 | 隔离 CommerceITTest.java | 跨租户全矩阵 |
| B5-T04　缓存与消息故障演练 | 故障 JAVA-08 | 按阶段门禁复验 |
| B5-T05　k6 压测 | 压测 verification/mixed.js | 长稳与多店 |
| B5-T06　SQL 执行计划对比 | 执行计划 JAVA-08 | 按阶段门禁复验 |
| B5-T07　Prometheus 与 Grafana | 监控 compose.monitor.yaml | 生产告警 |
| B5-T08　备份恢复演练 | 恢复 JAVA-08 | 时间点恢复 |
| B5-T09　Compose 交付 | 交付 compose.yaml | 按阶段门禁复验 |
| B5-T10　同源代理验证 | 代理 compose.proxy.yaml | 按阶段门禁复验 |
| B5-T11　手册与验收报告 | 手册 README.md | 按阶段门禁复验 |
