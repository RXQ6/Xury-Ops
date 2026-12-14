# Xury Ops 前端开发指南

[在线演示](https://rxq6.github.io/Xury-Ops/) · [产品体验与截图](../../README.md) · [页面与接口索引](../../docs/api/README.md) · [组件规范](../../docs/frontend/DESIGN-SYSTEM.md) · [验收记录](../../docs/frontend/DELIVERY.md)

应用位于 `apps/web-admin`。浏览器启动 MSW 后再渲染工作区，HTTP 和 SSE 请求由本地模拟处理器响应。开发、测试和静态演示都不需要模型密钥、数据库或 Java 进程。

## 运行应用

建议使用 Node.js 22.12+ 和 npm。首次获取代码时克隆整个仓库，应用会引用仓库根目录的 [SSE 事件类型](../../packages/contracts/events.ts)。

```bash
git clone --branch fronted --single-branch https://github.com/RXQ6/Xury-Ops.git
cd Xury-Ops/apps/web-admin
npm ci
npm run dev
```

已经检出代码时，直接进入 `apps/web-admin` 运行后两条命令。以下命令均在该目录执行。

打开 Vite 输出的地址，通常为 `http://127.0.0.1:5173`。首次访问以店铺管理员身份进入青禾旗舰店。按 **Ctrl + K** 或 **⌘ + K** 输入 `SO-10482`，可验证搜索、订单详情和店铺上下文是否正常。

## 按改动目标找代码

| 想改什么 | 从这里开始 | 需要保持的行为 |
| --- | --- | --- |
| 应用启动与导航 | [main.tsx](src/main.tsx) · [会话入口](src/app/app.tsx) · [工作区路由](src/app/workspace.tsx) · [导航配置](src/app/navigation.ts) | 切换店铺后使用新店数据，查询结果服从当前身份的访问范围 |
| 经营指标 | [概览](src/features/overview.tsx) · [指标条](src/features/metric-strip.tsx) · [趋势图](src/features/sales-trend.tsx) · [经营分析](src/features/analytics.tsx) | 统计区间、选中指标和日期可从 URL 恢复。广告 ROAS 用归因收入合计除以消耗合计 |
| 商品、订单、库存等业务页 | [模块配置](src/features/business-config.ts) · [列表](src/features/commerce/list.tsx) · [表单](src/features/commerce/form.tsx) · [详情](src/features/commerce/detail.tsx) | 从详情返回保留筛选和页码。写操作后刷新当前店铺的关联查询 |
| 开店与权限 | [平台店铺](src/features/platform-shops.tsx) · [演示身份](src/mocks/access.ts) · [授权逻辑](src/mocks/platform-store.ts) | 更换租户时重选管理员。平台管理员只管理目录，首任管理员用被分配的身份进入新店 |
| 经营助手 | [会话](src/features/agent-pages.tsx) · [运行状态](src/features/agent/runtime.ts) · [报告](src/features/agent/reports.tsx) · [模拟调查](src/mocks/investigation-handlers.ts) | 同一会话可追问，刷新后恢复历史。重复事件不能导致同一回合重复显示 |
| 样式与交互 | [主题](src/design/theme.css) · [交互变量](src/design/tokens.css) · [控件样式](src/design/controls.css) · [公共组件](src/design/ui) | 同时检查浅色、深色、键盘焦点、窄屏和减少动效偏好 |

React 19 与 TypeScript 负责页面和类型，Vite 负责开发与构建。React Router 管理可分享的地址，TanStack Query 管理请求、缓存与失效。界面采用 Tailwind CSS、Radix、自建 shadcn/ui 风格组件和 Lucide 图标，趋势图使用 ECharts。具体版本见 [package.json](package.json) 和 [锁文件](package-lock.json)。

## 复用交互组件

| 场景 | 组件 | 注意事项 |
| --- | --- | --- |
| 店铺、角色、状态、区间 | [Picker](src/design/ui/select.tsx) | 展示文案用 `label`，提交使用 `value`。允许重置的筛选器提供空字符串选项，必填字段使用占位提示 |
| SKU、客户等关联对象 | [Lookup](src/design/ui/combobox.tsx) | 支持按名称或编号检索。加载失败可重试，未选必填项时应聚焦可见控件 |
| 促销起止时间 | [DatePicker](src/design/ui/date-picker.tsx) | 提交本地日历日期 `YYYY-MM-DD`。方向键移动日期，PageUp 和 PageDown 切换月份 |
| 批量选择与分页 | [Checkbox](src/design/ui/checkbox.tsx) · [Pagination](src/design/ui/pagination.tsx) | 半选与全选分开显示。翻页后导出范围限当前查询 |
| 弹层与提示 | [Modal](src/design/ui/dialog.tsx) · [FieldPopover](src/design/ui/popover.tsx) · [ActionMenu](src/design/ui/dropdown-menu.tsx) · [Toast](src/design/ui/toast.tsx) | 嵌套弹层挂载到最近的原生 dialog。Esc 先关闭内层，成功提示可关闭，错误留在表单中 |

[关联对象搜索截图](../../docs/frontend/screenshots/lookup.png) · [促销日期截图](../../docs/frontend/screenshots/calendar.png) · [深色筛选截图](../../docs/frontend/screenshots/picker-status-dark.png)

### 追踪一次成员状态筛选

1. 在[成员管理](https://rxq6.github.io/Xury-Ops/#/shops/flagship/settings/members)展开「全部状态」，用方向键移动。确认选择前，URL 和列表应保持不变。
2. 按 Enter 确认后，[业务列表](src/features/commerce/list.tsx)写入 `status` 查询参数并重置页码。TanStack Query 按店铺、资源和查询条件读取成员列表。
3. [业务处理器](src/mocks/business-handlers.ts)响应 `GET /api/v1/shops/{shopId}/members`。若列表为空，先检查当前身份、店铺和筛选条件。点击「清除筛选」回到完整列表。
4. 修改后运行 [controls.spec.ts](tests/controls.spec.ts)。用 [choose](tests/choose.ts) 打开可见控件并点击选项，避免测试依赖内部表单代理。

## 接口与模拟数据

- **HTTP**　[请求封装](src/api/client.ts) → [MSW 注册入口](src/mocks/browser.ts) → [模拟业务数据](src/mocks/commerce-store.ts)。[OpenAPI 3.1](../../packages/contracts/openapi.yaml) 描述 96 个操作、21 类业务资源。跨页汇总使用 [collectPages](src/api/pages.ts)，中途失败时不要展示部分总计。
- **SSE**　[事件契约](../../packages/contracts/events.ts)定义 10 类事件。[事件处理](src/api/events.ts)与[恢复协议](../../docs/api/STREAMS.md)说明顺序、重复事件与快照恢复。模拟助手支持停止、重试、报告和证据查看。
- **接入边界**　演示权限与业务规则在浏览器中模拟。未来对接真实服务时，逐项移除相应的 MSW 拦截，并由服务端校验身份、店铺权限和操作。真实模型、Harness、长期记忆及知识库尚未接入。参阅[前端契约](../../docs/frontend/API-CONTRACT.md)和[助手设计](../../docs/frontend/AGENT-WORKBENCH.md)。

## 验证改动

```bash
npm test
npm run build
npx playwright install chromium
npm run test:e2e -- --workers=3
```

首次运行浏览器测试时安装 Chromium。只验证控件可运行 `npm run test:e2e -- tests/controls.spec.ts`。Playwright 会启动本地 Vite，默认端口为 `4193`。可用 `COMMERCE_PLAYWRIGHT_PORT` 更换端口，或用 `COMMERCE_CHROMIUM_PATH` 指定浏览器。截图与失败追踪默认在 `test-results/`。

**2026-12-14 本地验收**通过 6 项 Vitest 单测、44 项 Chromium 浏览器测试、TypeScript 检查与生产构建。浏览器测试覆盖 29 个管理页面及关键业务流程。Safari、Firefox 和移动真机尚未验收。复现 14 份契约样例与 22 份模拟响应校验的步骤见[验收手册](../../docs/OPERATIONS.md)。

### 验证 GitHub Pages 子路径

```bash
npm run build -- --base /Xury-Ops/
node scripts/check-pages.mjs
```

本地根路径使用 BrowserRouter。Pages 版本使用 HashRouter，深链形如 `/Xury-Ops/#/shops/flagship/overview`。[静态预览脚本](scripts/check-pages.mjs)使用 `4299` 端口，验证商品列表返回、日期刷新及店铺菜单还焦。[发布工作流](../../.github/workflows/pages.yml)在推送到 `fronted` 后执行依赖安装、单测、构建和部署，完整 Playwright 回归需另行运行。

## 常见问题

| 现象 | 排查方式 |
| --- | --- |
| 演示接口未能启动 | 使用 Vite 输出的本地地址或 HTTPS 演示地址。检查浏览器是否允许 Service Worker，并确认 [mockServiceWorker.js](public/mockServiceWorker.js) 可从应用基路径加载 |
| 没有可进入的经营店铺 | 检查是否选择了平台管理员。创建店铺后用首任管理员对应的身份登录，详见[开店流程](../../docs/frontend/SHOP-CREATION.md) |
| 本地和线上数据不同 | 身份、业务变更和会话按浏览器站点保存。需要干净的演示数据时，使用新的浏览器配置文件，保留原站点记录 |
| 页面刷新后找不到路由 | 先确认部署时的 `--base` 与站点子路径一致，并保留地址中的 `#` |
