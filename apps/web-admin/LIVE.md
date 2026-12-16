# Xury Ops · Java 联调工作区

在独立端口上启动前端。默认演示继续使用 MSW，live 构建按编译模式选择 React 入口，代理失败时显示错误，绝不切回演示数据。两个模式共享设计组件、业务模块名称和角色定义。原演示的经营助手、调查报告和模拟场景没有连接 Java。

1. 在 backend 分支按 commerce-server 的 README 启动数据库、Redis 和 Java 服务，执行开发环境账号初始化。使用 V12 或更高版本。默认 API 端口为 8080。
2. 在 fronted 分支的 apps/web-admin 下执行以下命令。使用 Node 24，其他端口可通过环境变量覆盖。

```powershell
npm.cmd ci
$env:XURY_API_TARGET='http://127.0.0.1:8080'
npm.cmd run dev:live
```

打开 http://127.0.0.1:4293/ 。用 platform 开店，选择 admin 为店长。退出后以 admin 登录，选择店铺，创建分类、商品、SKU 和客户，再导入期初库存。SKU 成本为空时不推测利润。库存导入填写目标现货总数，非增量。支付、退款和广告预算均为系统内模拟动作，会实际修改所连接数据库。

## 回归

停止占用 4293 的开发进程，确认目标是独立的已初始化演示库。使用环境变量 XURY_DEMO_PASSWORD 提供演示账号密码，勿写入 VITE_ 变量。测试每次都会新建两个店铺并保留数据。

```powershell
npm.cmd test
npm.cmd run build:live
npx.cmd playwright install chromium
npm.cmd run test:live
```

可用 COMMERCE_CHROMIUM_PATH 指定本地 Chromium。测试禁止 Service Worker，关闭含登录请求的 trace 录制。通过真实浏览器验证会话、跨店切换、订单支付、履约、退款验收、指标、库存、补货、预算审批及撤权。默认演示单独执行 npm run build 和 npm run test:e2e。

## 部署边界

dist-live 需要同源 /api/ 反向代理到 Java。部署时启用 HTTPS，独立于演示站点并配置静态文件及会话安全策略。开发代理仅供本机使用。生产部署和真实支付未启用。
