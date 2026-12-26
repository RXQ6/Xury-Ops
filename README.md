<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/frontend/screenshots/readme-hero-dark.webp" />
  <source media="(prefers-color-scheme: light)" srcset="docs/frontend/screenshots/readme-hero-light.webp" />
  <img alt="Xury Ops — AI-Native 液态晶莹多店铺经营工作台" src="docs/frontend/screenshots/readme-hero-light.webp" width="100%" />
</picture>

<br />

<p>
  <a href="https://rxq6.github.io/Xury-Ops/"><img alt="Live Demo" src="https://img.shields.io/badge/在线演示-Live_Demo-4f46e5?style=for-the-badge" /></a>
  <img alt="React 19" src="https://img.shields.io/badge/React-19-0f172a?style=for-the-badge&logo=react&logoColor=61dafb" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5-1e293b?style=for-the-badge&logo=typescript&logoColor=818cf8" />
  <img alt="Vite 7" src="https://img.shields.io/badge/Vite-7-312e81?style=for-the-badge&logo=vite&logoColor=a5b4fc" />
  <img alt="Playwright" src="https://img.shields.io/badge/E2E-44%2F44_Passed-059669?style=for-the-badge" />
</p>

<p>
  <b>面向电商运营团队的多店铺 AI-Native 经营工作台</b><br />
  围绕销售、利润、库存与广告四大视图展开，搭配右侧可伸缩的 <b>Xury 经营助手</b> 与全屏 <b>3D 立体玻璃 AI Studio</b>，<br />
  让运营同学从异常指标出发、核对数据证据，再回到订单、库存与审批流程闭环处理。
</p>

<p>
  <a href="https://rxq6.github.io/Xury-Ops/"><b>打开在线演示</b></a> ·
  <a href="apps/web-admin/README.md">前端开发指南</a> ·
  <a href="AI-Native-Ecommerce-PRD.md">产品需求</a> ·
  <a href="docs/api/README.md">接口手册</a> ·
  <a href="docs/frontend/DELIVERY.md">验收记录</a>
</p>

</div>

> [!TIP]
> `npm run dev:live` 可打开独立的 [Java 联调工作区](apps/web-admin/LIVE.md)，连接真实会话与 PostgreSQL 数据。

> [!NOTE]
> 默认 `npm run dev` 和在线演示提供可交互的前端演示模式。业务请求与经营助手由 MSW 在浏览器内模拟，无需 API Key、Java 服务或数据库；请仅使用演示数据，避免输入真实客户信息。

[![青禾旗舰店浅色经营概览，包含五项波浪微图 KPI、立体利润趋势、浮雕瀑布拆解与右侧经营助手](docs/frontend/screenshots/overview-light.png)](https://rxq6.github.io/Xury-Ops/#/shops/flagship/overview)

<div align="center">

[深色概览](docs/frontend/screenshots/overview-dark.png) · [手机视图](docs/frontend/screenshots/overview-390.png) · [利润分析](docs/frontend/screenshots/analytics-profit.png) · [销售分析](docs/frontend/screenshots/analytics-sales.png) · [库存管理](docs/frontend/screenshots/inventory-light.png) · [商品预览](docs/frontend/screenshots/product-preview.png) · [运行诊断](docs/frontend/screenshots/governance-run.png) · [店铺设置](docs/frontend/screenshots/settings-shop.png) · [AI Studio](docs/frontend/screenshots/workbench-light.png)

</div>

## 界面亮点

- **液态晶莹（Liquid Crystal）双主题工作台**：浅色采用「冰川珠光」微光底景与高透磨砂玻璃卡片（`#F2F5FB` + `#4F46E5` 钴蓝主色），深色切换为「曜石琉璃」高对比暗色玻璃；悬浮胶囊导航、凹槽分段筛选轨、顶部高光倒角内描边与统一 `36px` 居中图标搜索框覆盖全站。
- **真实商品图与双栏快速预览**：全部 12 款演示商品配备统一极简棚拍 WebP 主图（共 140 KB），列表内嵌圆角高光缩略图，预览弹窗与详情页展示完整商品描述、卖点副标题与规格参数卡。
- **立体波浪图表与即时毛玻璃提示**：KPI 卡片内置平滑波浪 Sparkline（激活项呈现双波叠加），趋势曲线与复合柱图支持丝滑过渡动画；利润变动拆解使用渐变浮雕瀑布条，悬停任意折线点、柱体、瀑布条或助手成本条均即时弹出毛玻璃数值提示。
- **独立的「经营分析」四视图**：与「经营概览」职责分离，重构为 **销售、利润、库存、广告** 四个专页（零后端改动），配备两期利润桥接瀑布图、GMV/净收入复合柱线图、库存健康与 SKU 分布图、广告计划消耗与日波动波浪图。
- **可观测治理追踪与偏好设置**：运行诊断升级为双栏布局（3 节点横向执行管道 + `XuryBot` 结论摘要 + 发光垂直时间轴 + 一键复制任务 ID）；店铺设置提供实时生效的主题、导航栏、助手收起与浮标复位控制。
- **可隐藏、可调宽的右侧经营助手**：桌面端默认停靠右侧，支持顶栏按钮或 **`Ctrl + J` / `⌘ + J`** 一键收起/展开，拖拽边框自由调节宽度（`280–520px`，双击复位并自动记住偏好），窄屏自动切换为不透明覆盖抽屉。回复卡片内含分段立体成本横条、`E1`/`E2` 可核验证据胶囊与快捷追问芯片。
- **灵动的 Xury 吉祥物浮标**：收起助手时，右下角常驻可自由拖动的 `xury ›` 机器人浮标——支持眼神跟随鼠标、拖拽倾斜与情绪反馈、双击复位默认位置、单击唤出经营助手。

| 深色概览与停靠助手 | 手机自适应视图 |
| :---: | :---: |
| ![深色主题经营概览与右侧经营助手](docs/frontend/screenshots/overview-dark.png) | ![390px 移动端经营概览与可拖动 Xury 浮标](docs/frontend/screenshots/overview-390.png) |

| 利润分析 · 桥接瀑布与毛利双柱 | 销售分析 · GMV 与净收入复合图 |
| :---: | :---: |
| ![利润分析页面，展示两期利润桥接瀑布图、逐日毛利与贡献利润双柱及利润构成](docs/frontend/screenshots/analytics-profit.png) | ![销售分析页面，展示 GMV 与净销售收入立体双柱、毛利率波浪线与销售构成](docs/frontend/screenshots/analytics-sales.png) |

| 库存管理 · 液态晶莹列表与健康条 | 商品预览 · 棚拍主图与规格卡 |
| :---: | :---: |
| ![液态晶莹库存管理列表，展示动态摘要条、单行胶囊工具栏、SKU 编码胶囊与可售进度条](docs/frontend/screenshots/inventory-light.png) | ![商品快速预览弹窗，左侧棚拍商品图与右侧完整描述及规格参数](docs/frontend/screenshots/product-preview.png) |

| 运行诊断 · 双栏链路追踪 | 店铺设置 · 偏好与会话工作台 |
| :---: | :---: |
| ![治理运行诊断双栏视图，展示 3 节点执行管道、结论摘要、垂直时间轴与调查上下文](docs/frontend/screenshots/governance-run.png) | ![店铺设置双栏工作台，支持外观主题、导航栏与助手偏好实时切换](docs/frontend/screenshots/settings-shop.png) |

| 经营助手 · 浅色立体玻璃 AI Studio | 经营助手 · 深色曜石蓝玻璃 AI Studio |
| :---: | :---: |
| ![全屏经营助手浅色三栏立体玻璃工作台与居中 Xury 浮雕舱](docs/frontend/screenshots/workbench-light.png) | ![全屏经营助手深色曜石蓝玻璃工作台](docs/frontend/screenshots/workbench-dark.png) |

## 先试一次利润调查

初次访问默认进入 **青禾旗舰店**，演示身份为 **店铺管理员**。示例数据中，最近 7 天净销售收入上涨 20%，经营贡献利润却下降了 25%。

1. 打开[经营概览](https://rxq6.github.io/Xury-Ops/#/shops/flagship/overview)，点击不同 KPI 卡片切换立体波浪趋势，悬停趋势点、右侧「利润变动拆解」瀑布条或下方「逐日明细」差额条核对本期与对比期数据。
2. 点击 **调查利润变化**（或收起后点击右下角 **`xury ›`** 浮标），右侧助手将自动发起 **最近 7 天利润为什么下降？**，展示分段成本横条与 `E1` / `E2` 证据编号；也可以点击顶部扩展按钮进入全屏[经营助手](https://rxq6.github.io/Xury-Ops/#/shops/flagship/agent)查看完整调查过程与证据面板。
3. 在同一会话中点击追问芯片 **查看过去两周**，再前往[利润分析](https://rxq6.github.io/Xury-Ops/#/shops/flagship/analytics/profit?window=fortnight)查看两期桥接瀑布图。演示模式下毛利与贡献利润的差额合并了广告费及其他直接运营成本，不能全部归因于广告。

![全屏经营助手中的调查结论与证据面板](docs/frontend/screenshots/workbench-evidence.png)

## 还可以体验什么

| 入口 | 推荐操作 | 可以核对的结果 |
| --- | --- | --- |
| [销售分析](https://rxq6.github.io/Xury-Ops/#/shops/flagship/analytics/sales) | 在 7 天与 14 天之间切换，悬停复合柱体与毛利率曲线 | 查看 GMV、净销售收入、折让差额与逐日成交结构 |
| [利润分析](https://rxq6.github.io/Xury-Ops/#/shops/flagship/analytics/profit) | 核对两期桥接瀑布图与下方毛利/贡献利润双柱 | 净收入、商品成本、广告及其他合计精确对账至利润变动 |
| [库存分析](https://rxq6.github.io/Xury-Ops/#/shops/flagship/analytics/inventory) | 查看库存健康分布与低库存 SKU 图表 | 快速识别需要补货的风险 SKU 并跳回库存流水 |
| [广告分析](https://rxq6.github.io/Xury-Ops/#/shops/flagship/analytics/ads) | 在 7 天与 14 天之间切换 | 区分有记录区间的消耗/归因收入与下方计划累计数据 |
| [商品](https://rxq6.github.io/Xury-Ops/#/shops/flagship/products) | 筛选在售商品，勾选一项并预览导出 | CSV 仅包含当前页勾选的商品 |
| [订单](https://rxq6.github.io/Xury-Ops/#/shops/flagship/orders) | 新建订单、模拟支付与履约，再申请部分退款、验收入库 | 在[库存流水](https://rxq6.github.io/Xury-Ops/#/shops/flagship/inventory/ledger)核对库存变动 |
| [审批](https://rxq6.github.io/Xury-Ops/#/shops/flagship/approvals) | 以广告运营身份提交预算提案，再切换店铺管理员 | 提案人无法自行批准；批准后需单独执行才能看到模拟回执 |
| [成员管理](https://rxq6.github.io/Xury-Ops/#/shops/flagship/settings/members) | 展开「全部状态」，用方向键移动、`Enter` 选择、`Esc` 关闭 | 查看状态标记、选中反馈与筛选结果 |

### 快捷键

- **`Ctrl + K` / `⌘ + K`**：打开全局搜索，支持跳转页面；输入至少两个字符可按权限查找商品、订单和库存记录（例如 `SO-10482`）。
- **`Ctrl + J` / `⌘ + J`**：收起或展开右侧经营助手面板。

### 切换身份与新增店铺

点击左下角身份栏退出按钮或打开[演示角色选择](https://rxq6.github.io/Xury-Ops/#/login)（已登录时可随时点击 **返回上一界面**）。选择「平台管理员」后进入「平台店铺管理 → 新增店铺」，选择租户、填写店铺名称与编码并指定首任店铺管理员；切换为首任管理员身份即可进入新店。详见[店铺创建与授权规则](docs/frontend/SHOP-CREATION.md)。

| 切换店铺 | 演示角色 | 成员状态 |
| :---: | :---: | :---: |
| ![切换店铺](docs/frontend/screenshots/picker-store.png) | ![选择演示角色](docs/frontend/screenshots/picker-role.png) | ![筛选成员状态](docs/frontend/screenshots/picker-status.png) |

## 本地运行

建议使用 **Node.js 22.12+** 和 **npm**。

```bash
git clone --branch fronted --single-branch https://github.com/RXQ6/Xury-Ops.git
cd Xury-Ops/apps/web-admin
npm ci
npm run dev
```

打开终端输出的地址（默认 `http://127.0.0.1:5173`）。本地与线上演示各自保存在浏览器的本地存储中；如需恢复初始演示数据，使用新的浏览器配置文件或清除站点数据即可。

如需连接真实 Java 后端与 PostgreSQL，请查看 [Java 联调工作区说明](apps/web-admin/LIVE.md)（运行 `npm run dev:live`）。

## 技术栈与验收

前端采用 **React 19**、**TypeScript**、**Vite 7**、**React Router** 和 **TanStack Query**，界面与可视化基于 **Tailwind CSS**、**Radix UI**、自建 shadcn/ui 风格组件、**Lucide** 和 **ECharts**；演示 API 与经营助手流式调查通过 **MSW** 在浏览器端驱动。

| 目标 | 入口 |
| --- | --- |
| 修改页面、复用控件 | [前端 README](apps/web-admin/README.md) · [设计系统](docs/frontend/DESIGN-SYSTEM.md) |
| 对照业务和接口 | [开发手册](docs/README.md) · [OpenAPI 3.1](packages/contracts/openapi.yaml) · [SSE 事件](docs/api/STREAMS.md) |
| 复现验收与部署 | [测试与部署手册](docs/OPERATIONS.md) · [GitHub Pages 工作流](.github/workflows/pages.yml) |

推送到 `fronted` 分支后，GitHub Actions 会自动执行 `npm ci` → `npm test` → `npm run build -- --base "$PAGES_BASE_PATH/"` 并部署至 GitHub Pages。

**2026-12-26 本地回归**通过 **9 项 Vitest 单元测试**、**44 项 Playwright 端到端浏览器测试**、TypeScript 类型检查与 `/Xury-Ops/` 生产构建。历史验收记录见[前端交付记录](docs/frontend/DELIVERY.md)。

> 当前在线演示与 `npm run dev` 中的经营助手根据预设规则和模拟数据生成回复与报告，尚未接入真实大模型、Agent Harness、长期记忆或知识库。
