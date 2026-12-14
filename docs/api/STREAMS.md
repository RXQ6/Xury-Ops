# 助手传输、事件与恢复

[事件类型](../../packages/contracts/events.ts)与 [OpenAPI](../../packages/contracts/openapi.yaml) 中 RunEvent 描述同一信封。模型、向量检索和持久化 Worker 均未接入。

1. 在 `/api/v2/agent/shops/{shopId}` 下创建会话，提交 `clientSessionId`。使用 UUID，同标识同范围可恢复。无消息的空会话暂不进入摘要列表。
2. 向 `/sessions/{sessionId}/turns` 提交 `clientTurnId`、`text`、可选 `context`。1–500 字，归档后只读。v2 统一返回 202 与 turnId，普通回复含 noteId，调查含 runId。相同标识与参数复用，内容变化或另一调查运行中返回 409。
3. 先 GET `/runs/{runId}` 获取 run、events、lastSeq，再订阅 `/runs/{runId}/events?after=lastSeq`。重连以 Last-Event-ID 为先，非负整数。旧固定 profit-demo 只使用请求头。
4. 历史普通问答仍由 v1 messages 提供，运行列表、取消和报告同样走 v1。取消只针对运行中状态，终态冲突刷新快照。断开浏览器连接不代表已取消。

```text
id: 8
data: {"runId":"r","seq":8,"occurredAt":"2026-12-06T00:00:00Z","type":"run.finished","payload":{"status":"succeeded"}}

```

| 事件 | 客户端处理 |
|---|---|
| run.started / plan.updated | 显示任务标题及最新计划版本 |
| tool.started / tool.completed / tool.failed | 以 callId 关联工具与证据，失败展示可重试提示 |
| message.delta | 按 messageId 拼接文本，先去重 |
| report.ready | 记录报告标识，若还未可读则等待终态快照 |
| run.finished | succeeded、failed、cancelled 三选一，关闭订阅并核对最终状态 |
| approval.required / run.status | 已声明的扩展事件，不能据此宣称已接入真实审批或调度 |

**恢复测试**：先消费 1–4，断线后重放 4–8，输出只应包含一次 4。收到其他 Run 事件应忽略。模拟失败可从 4 跳到 8，取消也可跳号，不能等待每一个连续序号。正式端应保留可重放的已提交事件，游标超期时重新取快照。证据链接必须重新验证当前店铺与用户权限。
