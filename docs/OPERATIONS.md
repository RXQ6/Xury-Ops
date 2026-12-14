# 测试、联调与部署手册

## 本地验收

从 apps/web-admin 执行。新环境使用锁文件 npm ci，浏览器测试需安装匹配版本 Chromium。已有依赖时直接使用下列命令。

| 命令 | 通过依据 |
|---|---|
| `npm test` | 指标、库存、事件和状态测试全部通过 |
| `npm run build` | tsc --noEmit 和 Vite 均成功 |
| `npm run test:e2e -- --workers=4` | Chromium 交互通过，查看 test-results 内截图与失败 trace |
| `npm run build -- --base /Xury-Ops/` | 从子路径提供 dist，打开 /Xury-Ops/#/shops/flagship/overview，刷新仍可操作 |
| `python ../../packages/contracts/check.py` | OpenAPI 结构、资源和事件检查及正反例通过 |

## 性能与可复现性

对比同一 Node 版本、相同 base、相同数据与视口的生产构建。入口、异步块、首屏实际下载分别记录。原始字节与 gzip 不可混用。浏览器用独立上下文区分冷启动与返回访问，记录中位数与样本量。实验室数据不足以证明线上 INP 或用户分位数。无数据留空，禁止从构建体积推算加载倍数。

## 故障定位和发布

- Vite 端口冲突检查 COMMERCE_PLAYWRIGHT_PORT。找不到 Chromium 时核对 PLAYWRIGHT_BROWSERS_PATH 或指定 COMMERCE_CHROMIUM_PATH。
- 演示初始化失败先核对访问来源与 mockServiceWorker.js 路径、响应类型和 Service Worker 注册。浏览器清除站点数据会丢失模拟交易和会话，先使用隔离上下文复现。
- Pages 工作流使用 fronted 分支。发布前核对 public 文件不含私密信息、完整 Mock、子路径刷新、报告链接与权限切换。工作流内构建与单测不包含全套浏览器回归。未经授权不推送。
- 若部署异常，停止继续发布，记录失败版本和资源响应，授权后重新部署已验收版本。静态文件回滚不能保证本地存储兼容，版本升级要先验证旧数据读取。

## 未来服务启用条件

按资源关闭对应 MSW 拦截，核对网络请求实际到达 Java，测试未登录、异店对象、过期、重复提交和库存并发。数据库升级前在隔离环境演练恢复与对账。后续启用 Agent 前先用可复放的工具结果核验权限、成本预算、失败恢复、证据一致性。生产密钥不进入 Vite 构建、公开日志或演示存储。

## WEB-02 复现

在 apps/web-admin 执行以下 PowerShell 命令。先准备本地依赖和 Chromium。契约校验使用包含 PyYAML、jsonschema 和 openapi-spec-validator 的 Python 环境。

```powershell
npm test
npm run test:e2e -- --workers=4 --output=test-results/web02-final
$sample = Get-ChildItem -Path test-results/web02-final -Recurse -Filter mock-responses.json
if (@($sample).Count -ne 1) { throw '缺少本次回归的唯一响应文件' }
python -X utf8 ../../packages/contracts/check.py $sample.FullName
npm run build -- --base /Xury-Ops/
node scripts/check-pages.mjs
```

静态验证使用本机 4299 端口。若已有相同 base 的独立旧构建，可把其目录作为 check-pages.mjs 的参数。脚本先测旧版，再验证当前 dist。浏览器只访问本地预览。历史构建可单独保存，避免放到下一次会被测试框架清理的输出目录。
