# 前端 Mock 接口

前端演示通过 MSW 拦截同源请求。协议骨架见 packages/contracts/openapi.yaml，事件负载的可辨识联合类型见 packages/contracts/events.ts。Java 与 Agent 在后续阶段接入。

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

对话通过 GET /api/v1/agent/sessions?shopId=… 找回近期会话。发送消息使用 POST /api/v1/agent/sessions/{sessionId}/messages，在演示规则能匹配业务问题时返回 202 与 runId。普通问候或含糊输入返回 201 与 noteId，并可从同一路径的 GET 读取助手提示。会话按店铺隔离。支持按当前问题和上一轮调查判断场景及区间；任意自然语言推理由后续模型实现。

创建 Session 提供 shopId。提交 Run 提供 shopId、scenario、question、period，可带 target。报告、运行快照与证据记录的范围由店铺限定。Mock 使用固定规则执行已选类型，文本保存为任务背景。SSE 使用顺序号作帧 ID，带 Last-Event-ID 时重放剩余事件。报告中包含结论、摘要、建议、限制、生成时间与各证据来源路径。
