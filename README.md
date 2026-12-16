# Xury Ops

**面向电商运营团队的多店铺经营工作台。** 从销售和利润的变化出发，查看每日明细，向经营助手追问，再回到订单、库存或广告计划核对数据。

[打开在线演示](https://rxq6.github.io/Xury-Ops/) · [前端开发指南](apps/web-admin/README.md) · [产品需求](AI-Native-Ecommerce-PRD.md) · [接口手册](docs/api/README.md) · [验收记录](docs/frontend/DELIVERY.md)

> `npm run dev:live` 打开独立的 [Java 联调工作区](apps/web-admin/LIVE.md)，使用真实会话和 PostgreSQL 数据。

> 默认 `npm run dev` 和在线演示提供可交互的前端演示。业务请求和经营助手由 MSW 在浏览器内模拟，无需 API Key、Java 服务或数据库。请使用演示数据，避免输入真实客户信息。

[![青禾旗舰店经营概览，包含五项指标、利润趋势、经营洞察和逐日明细](docs/frontend/screenshots/overview-light.png)](https://rxq6.github.io/Xury-Ops/#/shops/flagship/overview)

[深色概览](docs/frontend/screenshots/overview-dark.png) · [手机视图](docs/frontend/screenshots/overview-390.png) · [商品列表](docs/frontend/screenshots/products-light.png) · [经营助手](docs/frontend/screenshots/workbench-light.png)

## 先试一次利润调查

初次访问默认进入青禾旗舰店，演示身份为店铺管理员。示例数据中，最近 7 天净销售收入上涨 20%，经营贡献利润却下降了 25%。

1. 打开[经营概览](https://rxq6.github.io/Xury-Ops/#/shops/flagship/overview)，选中「经营贡献利润」。在逐日明细中选择一天，对照上期同一天的金额。
2. 点击「调查利润变化」，在[经营助手](https://rxq6.github.io/Xury-Ops/#/shops/flagship/agent)发送 **最近 7 天利润为什么下降？** 展开「调查过程」，点击证据编号，核对结论引用的数据。
3. 在同一会话中追问 **那过去两周呢？** 再打开[利润分析](https://rxq6.github.io/Xury-Ops/#/shops/flagship/analytics/profit?window=fortnight)，对照两期毛利与经营贡献利润。毛利与贡献利润的差额包含广告费及其他直接运营成本，不能全部归因于广告。

![经营助手中的调查结论与证据面板](docs/frontend/screenshots/workbench-evidence.png)

## 还可以体验什么

| 入口 | 推荐操作 | 可以核对的结果 |
| --- | --- | --- |
| [商品](https://rxq6.github.io/Xury-Ops/#/shops/flagship/products) | 筛选在售商品，勾选一项，打开预览并导出 | CSV 只包含当前页勾选的商品 |
| [订单](https://rxq6.github.io/Xury-Ops/#/shops/flagship/orders) | 新建订单，模拟支付和履约，再申请部分退款、验收入库 | 在[库存流水](https://rxq6.github.io/Xury-Ops/#/shops/flagship/inventory/ledger)核对库存变动 |
| [广告分析](https://rxq6.github.io/Xury-Ops/#/shops/flagship/analytics/ads) | 在 7 天与 14 天之间切换 | 查看有记录的天数、区间消耗及归因收入，并区分下方计划累计数据 |
| [审批](https://rxq6.github.io/Xury-Ops/#/shops/flagship/approvals) | 以广告运营身份从广告计划提交预算提案，再切换店铺管理员 | 提案人无法自行批准。批准后还需单独执行，才能查看模拟回执 |
| [成员管理](https://rxq6.github.io/Xury-Ops/#/shops/flagship/settings/members) | 展开「全部状态」，用方向键移动、Enter 选择、Esc 关闭 | 查看状态标记、选中反馈与筛选结果，清除筛选恢复列表 |

在工作区按 **Ctrl + K** 或 **⌘ + K** 搜索页面。输入至少两个字符，还可以查找当前身份有权访问的商品、订单和库存记录，例如 `SO-10482`。

### 切换身份与新增店铺

打开[演示角色选择](https://rxq6.github.io/Xury-Ops/#/login)，选择「平台管理员」后进入「平台店铺管理 → 新增店铺」。选择租户，填写店铺名称、编码并指定首任店铺管理员。创建后切换为首任管理员对应的演示身份，即可进入新店。

平台管理员负责店铺目录，默认没有可直接进入的经营店铺。详见[店铺创建与授权规则](docs/frontend/SHOP-CREATION.md)。

| 切换店铺 | 演示角色 | 成员状态 |
| :---: | :---: | :---: |
| ![切换店铺](docs/frontend/screenshots/picker-store.png) | ![选择演示角色](docs/frontend/screenshots/picker-role.png) | ![筛选成员状态](docs/frontend/screenshots/picker-status.png) |

## 本地运行

建议使用 Node.js 22.12+ 和 npm。

```bash
git clone --branch fronted --single-branch https://github.com/RXQ6/Xury-Ops.git
cd Xury-Ops/apps/web-admin
npm ci
npm run dev
```

打开终端输出的地址，通常为 `http://127.0.0.1:5173`。本地与线上演示分别保存各自的业务变更、身份和会话。需要查看初始数据时，可使用新的浏览器配置文件。

## 开发与验收

前端采用 React 19、TypeScript、Vite、React Router 和 TanStack Query。界面使用 Tailwind CSS、Radix、自建 shadcn/ui 风格组件、Lucide 和 ECharts。

| 目标 | 入口 |
| --- | --- |
| 修改页面、复用控件 | [前端 README](apps/web-admin/README.md) · [设计系统](docs/frontend/DESIGN-SYSTEM.md) |
| 对照业务和接口 | [开发手册](docs/README.md) · [OpenAPI 3.1](packages/contracts/openapi.yaml) · [SSE 事件](docs/api/STREAMS.md) |
| 复现验收与部署 | [测试与部署手册](docs/OPERATIONS.md) · [GitHub Pages 工作流](.github/workflows/pages.yml) |

**2026-12-14 本地验收**通过 6 项 Vitest 单元测试、44 项 Playwright 浏览器测试、TypeScript 检查和生产构建。覆盖范围及截图见[前端交付记录](docs/frontend/DELIVERY.md)。

经营助手根据预设规则和模拟数据生成回复与报告。当前版本尚未接入 Java 业务服务、真实模型、Agent Harness、长期记忆或知识库。
