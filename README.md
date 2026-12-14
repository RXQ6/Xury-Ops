# Xury Ops

Xury Ops 是面向电商运营团队的经营工作台。运营人员可以管理商品、订单、库存和营销活动，查看经营指标，并在「经营助手」里排查利润变化、库存风险和广告表现。助手在同一会话中展示调查进度、报告和可下钻的证据。

当前分支提供可交互的前端演示。业务操作和调查使用 MSW 模拟接口，本地运行无需 API Key、Java 服务或数据库。

**在线体验** [打开 Xury Ops 静态演示](https://rxq6.github.io/Xury-Ops/)。可直接进入旗舰店体验，演示修改和会话保存在当前浏览器。

## 开发导航

[产品基线](AI-Native-Ecommerce-PRD.md) · [开发手册](docs/README.md) · [接口索引](docs/api/README.md) · [验收记录](docs/PROGRESS.md)

## 经营助手

- **会话管理**支持搜索、重命名、归档和恢复。对话采用会话侧栏、居中阅读区和底部输入栏。
- **调查**可关联库存或广告对象、选择统计区间，并在同一会话里追问。展开「调查过程」查看执行记录，点击证据编号核对数据，或打开完整报告。
- **恢复与重试**支持停止、重试和刷新恢复。新版 MSW 接口用请求标识避免重复提交，并通过运行快照和 SSE 更新进度。

参阅 [工作台设计](docs/frontend/AGENT-WORKBENCH.md) 与 [新版接口契约](docs/frontend/API-CONTRACT.md#经营助手新版契约草案)。

## 快速启动

建议使用 Node.js 22.12 或以上版本和 npm。从空目录开始运行：

```bash
git clone --branch fronted --single-branch https://github.com/RXQ6/Xury-Ops.git
cd Xury-Ops/apps/web-admin
npm ci
npm run dev
```

打开终端显示的本地地址，通常是 `http://127.0.0.1:5173`。首次访问默认使用旗舰店演示管理员。顶部可切换店铺和主题，侧栏底部可切换演示角色。使用 Ctrl / ⌘ + K 搜索页面或业务记录。

## 推荐体验路径

| 场景 | 操作 |
| --- | --- |
| 经营分析 | 打开「经营分析 → 利润」，切换时间范围，查看对比指标和逐日明细。 |
| 经营助手 | 打开「经营助手」，问「最近 7 天利润为什么下降？」，查看进度与报告，点击结论旁的证据编号。接着追问「那过去两周呢？」。 |
| 订单与库存 | 新建订单，确认模拟支付和履约，再发起部分退款。进入库存流水查看预占、扣减、释放或退货记录。 |
| 新增店铺 | 切换到「平台管理员」，进入「平台店铺管理 → 新增店铺」，选择租户和首任管理员，再切换到对应身份查看店铺。 |
| 审批与治理 | 从库存或广告详情发起提案，在审批中心分别走批准和模拟执行，打开回执。治理中心可以查看运行、审计与巡检通知。 |

## 技术栈与代码入口

- **应用与导航**使用 React、TypeScript、Vite 和 React Router。应用外壳位于 [src/app](apps/web-admin/src/app)，业务页面位于 [src/features](apps/web-admin/src/features)。
- **界面与数据**使用 Tailwind CSS、Radix 交互原语、自建 shadcn/ui 风格组件、Lucide 和 ECharts。主题及组件位于 [src/design](apps/web-admin/src/design)，服务状态由 TanStack Query 管理。
- **演示接口**由 [src/mocks](apps/web-admin/src/mocks) 提供。共享 [OpenAPI](packages/contracts/openapi.yaml) 和 [SSE 事件类型](packages/contracts/events.ts) 用于后续联调。
- **设计与联调资料**见 [经营助手工作台](docs/frontend/AGENT-WORKBENCH.md)、[前端接口契约](docs/frontend/API-CONTRACT.md) 和 [新增店铺方案](docs/frontend/SHOP-CREATION.md)。

## 构建与测试

在 `apps/web-admin` 下运行：

```bash
npm run build
npm test
npx playwright install chromium
npm run test:e2e
```

`build` 执行 TypeScript 检查和生产构建，输出到 `dist/`。Vitest 执行单元测试。Playwright 自动启动 Vite，默认使用 4193 端口，测试截图和失败记录位于 `test-results/`。端口冲突时可以通过环境变量 `COMMERCE_PLAYWRIGHT_PORT` 指定其他端口。

2026-12-14 本地验收通过生产构建、6 项 Vitest 单元测试和 44 项 Playwright 浏览器测试。子路径构建完成后，可执行 `node scripts/check-pages.mjs` 验证静态路由。

## 演示数据与当前边界

MSW 在浏览器内拦截 HTTP 和 SSE 请求。经营助手按预设规则匹配问题，读取模拟经营数据，生成演示报告。历史记录与业务变更保存在当前浏览器的站点数据中，清除此站点的数据会恢复初始演示状态。若提示演示接口未能启动，先使用终端给出的本机地址并检查浏览器是否允许 Service Worker。

Java 业务服务和真实 Agent 服务待后续接入。模型调用、Harness、长期记忆与知识库仍在 Agent 服务的规划范围内。
