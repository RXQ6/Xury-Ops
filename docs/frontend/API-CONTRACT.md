# 前端 Mock 接口

前端演示通过 MSW 拦截同源请求。当前 96 个操作见 [OpenAPI](../../packages/contracts/openapi.yaml)，[资源索引与动作](../api/README.md)和[事件恢复](../api/STREAMS.md)记录实际行为，事件负载的可辨识联合类型见 packages/contracts/events.ts。Java 与 Agent 在后续阶段接入。

## 店铺资源

GET /api/v1/shops/{shopId}/{resource} 返回 items、page、pageSize、total。搜索 q 和 status 可组合。按资源使用 warehouse、skuId、productId、orderId、inventoryId、campaignId 或 customerId 过滤关联记录。详情 GET 使用记录 ID。

| 资源 | 写入字段或命令 |
|---|---|
| products、skus、categories | 创建与更新品名、分类、状态及规格。SKU 还需商品 ID、编码与售价。 |
| orders | 创建需要 SKU、客户、数量。动作 pay、cancel、fulfill、refund。refund 需要数量与原因。 |
| refunds、purchase-tasks | receive 确认验收或补货入库。 |
| promotions、ads | 编辑活动区间、折扣承担与费用，或广告计划名称与投放状态。预算走提案。 |
| approvals | 创建提交 kind、targetId、after、description。approve、reject、execute、reconcile 为显式动作。演示身份使用角色区分发起与审批，审批决定和执行回执独立保存。 |
| imports | csv 以 skuId,onHand 为表头。校验全部行通过后一次写入。 |
| members、inspections | 成员填写身份及角色。巡检填写阈值和启用状态，run 手动触发模拟巡检。 |
| notices | read 持久化已读状态。 |

失败响应包含 code、message、requestId、retryable。403 表示角色无权限，404 表示店铺或记录不可见，409 表示非法迁移或变更冲突，422 表示输入不满足约束。演示订单与预算使用限定的小额人民币样本，生产金额精度、事务及跨设备并发由服务端契约进一步约束。

## 调查与证据

本节记录已运行的 v1 演示接口。改版设计见下方 [经营助手新版契约草案](#经营助手新版契约草案)。

真实 Agent 服务的开发设计和联调顺序见 [经营智能助手开发方案](../agent/DEVELOPMENT-PLAN.md)。

对话通过 GET /api/v1/agent/sessions?shopId=… 找回近期会话。发送消息使用 POST /api/v1/agent/sessions/{sessionId}/messages，在演示规则能匹配业务问题时返回 202 与 runId。普通问候或含糊输入返回 201 与 noteId，并可从同一路径的 GET 读取助手提示。会话按店铺隔离。支持按当前问题和上一轮调查判断场景及区间；任意自然语言推理由后续模型实现。

创建 Session 提供 shopId。提交 Run 提供 shopId、scenario、question、period，可带 target。报告、运行快照与证据记录的范围由店铺限定。Mock 使用固定规则执行已选类型，文本保存为任务背景。SSE 使用顺序号作帧 ID，带 Last-Event-ID 时重放剩余事件。报告中包含结论、摘要、建议、限制、生成时间与各证据来源路径。

## 经营助手新版契约草案

> 联调注意：当前 v2 列表为数组，搜索在前端完成。模拟回合响应为 turnId 配 noteId 或 runId。下表描述目标能力，只有 OpenAPI 明列的路径已模拟。message.completed 与 evidence.available 尚未加入共享联合。

以下为正式契约的规划。当前前端已通过 MSW 实现 v2 会话列表、创建、更新、回合提交、运行快照与事件订阅，采用 `/api/v2/agent/shops/{shopId}` 前缀。会话历史读取、停止、重试、报告与审批暂用已有接口。游标分页、统一的正式回合响应以及完整错误契约待联调定稿。

| 前端功能 | 方法与相对路径 | 返回及约束 |
| --- | --- | --- |
| 会话列表与创建 | `GET /sessions?q=&cursor=&limit=`、`POST /sessions` | 返回按更新时间倒序的游标列表；创建绑定当前登录人和授权店铺。客户端提交稳定的 `clientSessionId`，重复提交返回同一会话。 |
| 恢复或管理会话 | `GET /sessions/{sessionId}?before=`、`PATCH /sessions/{sessionId}` | 读取消息、回合、运行摘要及分页游标；允许更改标题和归档状态。归档会话可读，恢复后可继续发送。 |
| 发问与追问 | `POST /sessions/{sessionId}/turns` | 提交 `clientTurnId`、`text`、可选 `context`。返回 `202` 与已保存的 `turnId`、`runId`、用户消息、初始状态。普通回复、澄清或调查均走同一回合语义。 |
| 运行快照与事件 | `GET /runs/{runId}`、`GET /runs/{runId}/events` | 快照包含已生成回复、公开步骤、引用、提案和 `lastSeq`。SSE 在授权后提供后续增量。 |
| 停止、再跑 | `POST /runs/{runId}/cancel`、`POST /runs/{runId}/retry` | 取消返回当前状态，客户端等待终态。再次调查仅对可重跑的终态开放，提交新幂等标识，返回新运行，关联原运行。 |
| 报告与证据 | `GET /reports/{reportId}`、`GET /evidence/{evidenceId}` | 返回标题、结构化正文、引用元数据、时间口径、单位、来源和限制。服务端校验读权限，前端渲染站内业务跳转。 |
| 审批与回执 | Agent 返回 `approvalId`，使用既有店铺审批 REST | Agent 产生提案，通过审批和执行状态同步回执。批准与执行由 Java 权限、参数版本校验及业务幂等控制。 |
| 记忆和知识 | 后续批次增加 `GET /memories`、`PATCH /memories/{id}`、`DELETE /memories/{id}` 和 `GET /knowledge/documents/{id}` | 保存偏好需用户确认，引用文档按版本与权限读取。导入、发布及撤回另行细化。 |

**数据约定。** `context` 仅接受业务对象类型及 ID、主区间、可选对比区间。服务端依据认证身份、店铺与实时权限生成可信范围。资源查询检查对象所属店铺。服务端保存实际采用的范围和店铺时区，指标计算口径以 Java 返回为准。回复以可校验的文本、表格、证据引用、报告入口和提案入口组成，前端渲染类型化内容。每个会话首版允许一个活动运行。相同幂等标识和相同参数返回原结果，相同标识与不同参数返回 `409`。

**事件与恢复。** 事件信封沿用 `runId / seq / type / occurredAt / payload`。事件设计包括 `run.status`、`plan.updated`、`tool.started`、`tool.completed`、`tool.failed`、`message.delta`、`message.completed`、`evidence.available`、`report.ready`、`approval.required`、`run.finished`。SSE 帧 `id` 使用 `seq`。客户端先读快照，再以 `after=lastSeq` 首次订阅，浏览器重连携带 `Last-Event-ID`。服务端先持久化再推送。客户端按 `runId + seq` 去重，游标超窗或快照失配时重新读取完整快照。断线和后台运行状态分别呈现。待澄清问题保存为会话消息，用户补充后形成新回合。

**错误和审批边界。** 错误体拟包含 `code`、`message`、`retryable`、`requestId`。统一处理无权限、找不到资源、活动运行冲突、输入校验失败、超时和预算耗尽。审批事件可展示提案；执行时再次验证审批决策、目标版本及权限。取消仅停止尚未发生的步骤，已提交的副作用通过回执与核对流程呈现。

**兼容与验收。** 现有 v1 页面与报告深链接保留。前端通过 transport adapter 切换旧 Mock、新 Mock 和后续正式服务。新接口先做契约测试，再用 Playwright 验证刷新、重复发送、切店、断线重连、澄清、失败重跑及审批回执。当前版本的验收与正式服务验收分别记录。
