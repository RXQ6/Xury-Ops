# 前端验收记录

运行方式见[验收指南](../OPERATIONS.md)。范围以[页面与接口索引](../api/README.md)为准。

## 历史批次

基础工程的 4、5 条浏览器用例，业务批次的 17 条，以及工作台迭代后的 25 条属于不同时间的回归集，不能相加。[第一批](FOUNDATION.md)保留历史说明。当前运行结果以下方最新记录为准。

## 验收边界

浏览器通过 MSW 模拟业务与调查。手动触发巡检能够验证通知流程，不能证明定时调度。真实模型调用、并发事务、线上性能和部署需分别验收。

## 2026-12-14 · WEB-02 验收

[规格与验收场景](../specs/WEB-02.md) · [复现步骤](../OPERATIONS.md) · [接口说明](../api/README.md)

| 检查 | 本轮结果 |
|---|---|
| TypeScript 与构建 | noEmit、noUnusedLocals 和 Vite 子路径构建通过 |
| Vitest | 3 个文件共 6 项通过，含跨页收集与异常中断 |
| Chromium | 34 项通过，4 个 worker，39.3 秒。覆盖角色与店铺、查询与导出、订单与库存、指标、模拟会话和审批等 |
| 契约 | 96 个操作、21 类资源、10 类事件。14 份样例加 21 份列表与 1 份指标 Mock 响应通过，未逐一验证所有写操作的运行时响应 |
| 本地静态预览 | /Xury-Ops/ 下商品第 2 页进详情、返回、刷新，概览指定日期刷新均通过，无页面异常 |

### 实际截图

[概览](screenshots/overview-light.png) · [深色](screenshots/overview-dark.png) · [390 宽度](screenshots/overview-390.png) · [商品](screenshots/products-light.png) · [经营助手](screenshots/workbench-light.png) · [证据核对](screenshots/workbench-evidence.png)

### 生产构建对比

同一工作区，Node 24.15.0，Vite 7.3.8，相同 base。每个路由用独立 Chromium 上下文采样一次。下表单位为字节。

| 范围 | 改造前 | 本轮 | 减少 |
|---|---:|---:|---:|
| 入口 JS 原始 | 449664 | 373996 | 16.83% |
| 入口 JS gzip | 140013 | 120235 | 14.13% |
| 商品第 2 页请求的 JS 原始总量 | 788258 | 722566 | 8.33% |
| 概览图表出现时请求的 JS 原始总量 | 1285476 | 1223216 | 4.84% |

按浏览器收到的 assets 下 JS 文件名去重，再读取构建文件大小。未计 CSS、HTML、Worker 脚本和网络协议开销。路由拆分让商品页和概览页的 JS 请求数分别从 2、3 增至 7、8。入口 CSS 从约 32.58 kB 增至 44.41 kB，另有页面样式。图表和模拟服务仍占主要体积。未测线上时延、INP 或吞吐量。

### 如何核验改动

1. 在旗舰店概览切换到 14 天，点净销售收入并选择单日，刷新后应保留明细。销售构成可进入同区间利润构成。运营成本按毛利减贡献利润推算，不将差额全归因于广告。
2. 进入广告分析。用指标返回的本期日期集合过滤广告日明细，按计划 ID 聚合，ROAS 取归因收入合计除以消耗合计。旗舰店 14 天仅 5 天有记录。下方计划列表明确标注累计口径。
3. 在商品页选择在售商品，打开预览，Esc 关闭，导出所选记录。选择范围限当前页。切到库存角色后检索成员页，验证结果受权限约束。
4. 从待支付队列取消订单，返回概览核对计数。模拟经营助手中可追问并打开证据，真实模型和后端仍未接入。

### 改动位置与技术要点

以下前端路径相对 apps/web-admin。文档入口与角色阅读路径见[开发手册](../README.md)。

| 文件或目录 | 职责 |
|---|---|
| index.html、src/app 下的 app、workspace、navigation、quick-search、notices、missing | 路由分包、权限导航、搜索与焦点恢复、通知、异常路径 |
| src/design 下的 theme.css、shell.css、brand、module-ui、ui/button | 双主题、品牌、侧栏、按钮与页面状态 |
| src/features 下的 overview、overview.css、metric-strip、signals、sales-trend、breakdown、analytics | 指标与日期联动，图表、经营洞察、销售与利润构成、区间广告分析 |
| src/api/pages.ts、src/features/business-pages.tsx、src/features/commerce 下的 records、form、detail、list、csv、product-preview | 全量分页校验、业务表单与列表拆分、选择导出、预览、订单进度 |
| src/features/agent-pages.tsx、src/features/agent 下的 reports、runtime、workbench.css | 拆分报告与会话执行逻辑，调整输入区 |
| tests 下的 workspace.spec.ts、storefront.spec.ts、pagination.test.ts、scripts/check-pages.mjs | 回归、响应采集和静态构建检查 |
| 根目录的 packages/contracts 下的 openapi.yaml、examples.json、check.py | 契约、样例和离线校验工具 |

### 复盘与面试

- 为什么从详情返回还能保留页码？列表用路由 location 保存搜索条件，BrowserRouter 和 HashRouter 都读取同一套路由状态。浏览器原生 location.search 读不到井号后的参数。
- 如何防止总计只算了前 100 条？按页拉取，核对页码、总数、重复 ID 与空页。中途失败显示错误。数据规模增大后还需服务端聚合与一致性快照。
- 为什么权限过滤不能代替鉴权？隐藏入口只影响交互，服务端仍须逐请求校验角色、店铺和对象归属。目前只验证了模拟路径。
- 为什么分包不能直接推导提速倍数？还要看请求数量、压缩、缓存命中、解析和绘制。当前证据仅支持构建体积及操作路径结论。

## 2026-12-14 · WEB-03 控件验收

[规格](../specs/WEB-03.md) · [设计与交互](DESIGN-SYSTEM.md) · [专项用例](../../apps/web-admin/tests/controls.spec.ts)

| 入口 | 浅色桌面 | 深色窄屏 |
|---|---|---|
| 旗舰店顶部切换 | [店铺菜单](screenshots/picker-store.png) | [390px](screenshots/picker-store-dark.png) |
| 登录页角色选择 | [演示角色](screenshots/picker-role.png) | [390px](screenshots/picker-role-dark.png) |
| 成员页状态筛选 | [全部状态](screenshots/picker-status.png) | [390px](screenshots/picker-status-dark.png) |

其他场景包括[关联商品检索](screenshots/lookup.png)和[促销日期选择](screenshots/calendar.png)。截图来自本地 Chromium 与 MSW。

### 验收证据

- 旧版未通过三处展开菜单与状态提交共 4 项测试。日期与半选两项新增测试也在对应实现前失败。调整后 TypeScript 未使用变量检查、6 项单测、44 项 Chromium 测试全部通过。运行命令为 npm run test:e2e -- --workers=3 --output=test-results/web03-final。
- 29 个管理页面检查标题及可见原生选择器。专项覆盖 390px 深色、焦点恢复、点击外部、屏幕底部滚动、必填未选、无匹配、搜索选择、半选、日历和原生对话框内的嵌套菜单。未在 Safari、Firefox 或移动真机验收。
- 子路径生产构建与 node scripts/check-pages.mjs 通过。预览验证商品列表返回、概览刷新、店铺选项与 Esc 还焦。本地契约校验沿用 96 个操作、21 类资源、10 类事件和 36 份样例与响应。
- WEB-02 至 WEB-03 的 JS 入口原始大小从 373996 增至 475298 字节，gzip 从 120235 增至 155374 字节。商品第 2 页与概览首次请求的 assets 脚本原始总量分别为 825255 和 1323318 字节。该批次增加组件依赖，未对线上响应时间作结论。

### 改动位置

前端路径相对 apps/web-admin。新增或更新 package.json、package-lock.json、src/design 下的 tokens.css、controls.css、theme.css、shell.css、module-ui.tsx 和 ui 目录。接入位置包括 src/app 的 app、workspace、notices，src/features 的 overview、analytics、platform-shops、commerce 下的 form、detail、list、product-preview，以及 agent-pages、agent/reports、agent/workbench.css。同步维护 tests/choose.ts、controls、agent-chat、commerce、foundation、shop-creation、workspace 测试及 scripts/check-pages.mjs。文档更新涉及两份 README、WEB-03、设计系统、交付记录、进度与浏览器截图。

### 技术复盘与面试

- 为什么不能只换选择框颜色？原生菜单显示受操作系统和浏览器控制。现在触发器、选项和焦点由可组合组件管理，导航和提交行为分开测试。
- 为什么交互测试先取得触发器位置？打开模态选择器后，辅助技术只应遍历菜单区域。展开前记录位置，关闭后再验证还焦，可避免错误定位。
- 业务值和文案如何分离？下拉组件内部给选项加标记，允许把空字符串作为清空筛选的业务值。提交时使用原始 ID。状态文案同时出现在选项和详情中时，测试限定详情字段，防止误读。
