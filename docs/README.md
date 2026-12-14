# Xury Ops 开发手册

2026-12-14 · 适用范围为本地前端、MSW 演示和后续服务设计。页面可操作、接口已模拟、服务已联调是三个不同结论。

| 要解决的问题 | 先读 | 再核对 |
|---|---|---|
| 做什么、谁可操作、何时算完成 | [产品基线](../AI-Native-Ecommerce-PRD.md) | [执行与验收](PROGRESS.md) |
| 从页面追查一次请求 | [前端开发](frontend/README.md) | [接口手册](api/README.md)与[字段定义](../packages/contracts/openapi.yaml) |
| 从零理解服务边界 | [架构与决策](ARCHITECTURE.md) | [数据字典](backend/DATA.md)与[Java 手册](backend/DESIGN-MANUAL.md) |
| 开店后账号看不到店铺 | [开店规则](frontend/SHOP-CREATION.md) | 平台角色管理目录，绑定首任管理员的经营身份进入新店 |
| 调查失败、刷新或没收到报告 | [工作台](frontend/AGENT-WORKBENCH.md) | [事件恢复](api/STREAMS.md)与[智能层设计](agent/DEVELOPMENT-PLAN.md) |
| 改样式、交互或做性能比较 | [设计系统](frontend/DESIGN-SYSTEM.md) | [变更规格](specs/WEB-02.md)与[验收指南](OPERATIONS.md) |

## 如何做一次变更

1. 选定 PRD 需求编号，写出角色、店铺、输入、预期状态与禁止的副作用。文档中未来时的接口不能直接当作实现依据。
2. 先写反例。例如其他店铺的 SKU，即使编码相同，也不能用于当前订单。HTTP 形状改动同步修改 OpenAPI 和正反例，事件改动同步检查 TypeScript 联合。
3. 先复现失败，再实现最小改动。分别验证正常路径、异常恢复、移动端和无权限身份。真实事务、模型和负载测试需单独环境。
4. 记录执行命令、结果与限制。更新验收记录和对应文档。提交、公开发布、下一里程碑分别由项目负责人授权。

## 查证顺序

产品意图看 PRD，演示行为看 MSW 及真实页面请求，字段看 OpenAPI，差异登记在接口手册。新旧记录矛盾时保留历史日期，以可复现结果更新当前结论。
