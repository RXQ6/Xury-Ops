# Xury Ops · Java 后端

[![后端 CI](https://github.com/RXQ6/Xury-Ops/actions/workflows/commerce.yml/badge.svg?branch=backend)](https://github.com/RXQ6/Xury-Ops/actions/workflows/commerce.yml?query=branch%3Abackend)

Xury Ops 为多店铺电商运营团队提供交易、库存和经营分析服务。通过 `backend` 分支可以在本地开店、创建商品、导入库存、下单和模拟支付，再用同一笔交易核对库存与利润。

[运行手册](apps/commerce-server/README.md) · [OpenAPI 3.1 契约](packages/contracts/commerce.openapi.yaml) · [验收报告](docs/backend/VERIFICATION.md) · [测试证据](docs/evidence/java-08)

**第一次使用，推荐按下面 5 步操作。** 本地联调会写入 PostgreSQL。支付、退款和广告预算均在系统内模拟，尚未接入 Agent 或外部支付渠道。

| 目标 | 操作 |
|---|---|
| 只想体验界面 | 打开[在线演示](https://rxq6.github.io/Xury-Ops/)，使用浏览器模拟数据 |
| 只启动 API | 完成步骤 1–3，用[首单脚本](#smoke)验证 |
| 连接真实前端 | 完成步骤 1–5，需要同时检出 `backend` 和 `fronted` |
| Linux 或 macOS 开发 | [Bash 启动命令](apps/commerce-server/README.md#bash) |
| 本机调试 Java 或增加中间件 | [IDE 调试](apps/commerce-server/README.md#ide) · [Docker 组件部署](apps/commerce-server/README.md#stack) |

## 1. 准备环境与代码

以下使用 Windows PowerShell。首次运行需要联网下载 Maven 依赖、容器镜像和前端依赖。先启动 Docker Desktop 的 Linux 引擎。

| 工具 | 检查方式 |
|---|---|
| Git | `git --version` |
| JDK 21 | `java -version` 和 `javac -version`。项目自带 Maven Wrapper |
| Docker Engine 和 Compose v2 | `docker info --format '{{.OSType}}'` 应显示 `linux`，再运行 `docker compose version` |
| Node.js 24 和 npm（前端） | `node -v`、`npm.cmd -v` |
| Python 3.12（可选验证） | `python --version` |

在空的父目录中执行一次。前端分支名是 `fronted`。已有两份检出时直接进入下方目录。

```powershell
git clone --branch backend --single-branch https://github.com/RXQ6/Xury-Ops.git xury-ops-backend
git clone --branch fronted --single-branch https://github.com/RXQ6/Xury-Ops.git xury-ops-fronted
```

```text
工作目录/
├── xury-ops-backend/apps/commerce-server/    终端 A，所有后端命令
└── xury-ops-fronted/apps/web-admin/          终端 B，所有前端命令
```

## 2. 终端 A · 构建并启动 Docker 后端

[Dockerfile](apps/commerce-server/Dockerfile) 会复制本地 JAR。**先运行 Maven 构建，再执行 Docker 构建。** 默认测试通过 Testcontainers 启动临时 PostgreSQL，不需要在宿主机安装数据库、Redis 或 Maven。

```powershell
Set-Location .\xury-ops-backend\apps\commerce-server
.\mvnw.cmd -v
.\mvnw.cmd -B -ntp verify
if ($LASTEXITCODE -ne 0) { throw '构建失败，请检查 Java 21、Docker 和 Maven 下载日志' }
Get-Item .\target\commerce-server-0.1.0.jar
```

看到 `BUILD SUCCESS` 后，首次启动生成随机开发口令。已有 `.env` 时跳过生成。请与原数据卷配套保存，不要提交到 Git。各变量含义见[配置表](apps/commerce-server/README.md#env)。

```powershell
if (-not (Test-Path -LiteralPath .env)) {
  foreach ($key in 'XURY_PASSWORD','XURY_OWNER_PASSWORD','DB_ROOT_PASSWORD','XURY_DEMO_PASSWORD','GRAFANA_PASSWORD') {
    Add-Content -LiteralPath .env -Value "$key=$([guid]::NewGuid().ToString('N'))" -Encoding ascii
  }
}
$env:COMPOSE_PROJECT_NAME = 'xury-commerce'
$env:XURY_PORT = '8080'
docker compose config --quiet
if ($LASTEXITCODE -ne 0) { throw '请检查 .env 和 compose.yaml' }
docker compose up --build -d
if ($LASTEXITCODE -ne 0) { throw '请检查镜像下载、JAR 和端口占用' }
docker compose ps
curl.exe --retry 40 --retry-all-errors --retry-delay 2 --max-time 5 -fsS "http://127.0.0.1:$env:XURY_PORT/actuator/health"
if ($LASTEXITCODE -ne 0) { throw 'API 未就绪，请运行 docker compose logs --tail 100 api db' }
```

默认启动 `db`、`cache`、`api` 三个服务。首次启动会执行 Flyway 迁移，等到健康响应含 `"status":"UP"` 再继续。以下两条命令分别检查最新迁移和 Redis，当前预期为版本 12 成功及 `PONG`。

```powershell
docker compose exec -T db psql -U postgres -d xury_commerce -c "SELECT version,success FROM flyway_schema_history ORDER BY installed_rank DESC LIMIT 1;"
docker compose exec -T cache redis-cli ping
```

## 3. 终端 A · 初始化演示账号

**仅在自己的开发库执行。** [demo.sql](apps/commerce-server/deploy/demo.sql) 创建 `demo` 租户和四个账号。首次执行后还没有店铺。再次执行会保留已有账号的密码。

```powershell
$env:XURY_DEMO_PASSWORD = ((Get-Content .env | Where-Object { $_ -like 'XURY_DEMO_PASSWORD=*' }) -split '=',2)[1]
if (-not $env:XURY_DEMO_PASSWORD) { throw '.env 缺少 XURY_DEMO_PASSWORD' }
docker compose exec -T -e XURY_DEMO_PASSWORD db psql -v ON_ERROR_STOP=1 -U postgres -d xury_commerce -f /opt/demo.sql
if ($LASTEXITCODE -ne 0) { throw '账号初始化失败，请检查迁移和数据库日志' }
```

看到 `COMMIT` 后，在本机编辑器中打开 `apps/commerce-server/.env`。**四个账号的初始登录密码都是 `XURY_DEMO_PASSWORD=` 后面的值。**

| 登录名 | 用法 |
|---|---|
| `platform` | 开店，指定首任店长 |
| `admin` | 开店时选为首任店长，随后登录管理该店 |
| `reviewer`、`operator` | 先由店长在成员管理中加入店铺并分配岗位，账号名本身不授予权限 |

<a id="smoke"></a>
如果只需要验证 API，可在终端 A 运行 `python -B verification/smoke.py`。仅需 Python 标准库。脚本每次新建一间测试店，完成登录、导入、下单、支付并核对库存与利润。成功输出以 `PASS session, shop` 开头。需要完整接口验证时见[回归手册](apps/commerce-server/README.md#checks)。

## 4. 终端 B · 启动真实前端

在第 1 步的父目录打开另一个 PowerShell 窗口。目标地址只填协议、主机和端口。如果终端 A 修改了 `XURY_PORT`，这里同步修改。

```powershell
Set-Location .\xury-ops-fronted\apps\web-admin
npm.cmd ci
if ($LASTEXITCODE -ne 0) { throw '前端依赖安装失败' }
$env:XURY_API_TARGET = 'http://127.0.0.1:8080'
npm.cmd run dev:live
```

打开 **[http://127.0.0.1:4293/](http://127.0.0.1:4293/)**，保持终端 B 运行。真实模式显示账号和密码输入框。`npm run dev` 使用 MSW 静态演示。

```text
浏览器 127.0.0.1:4293 → Vite /api/ → Java 127.0.0.1:8080 → PostgreSQL 和 Redis
```

在浏览器开发者工具的 Network 中查看 `/api/v1/auth/session`。登录前 `user` 为空，登录后应为当前账号。请求显示 4293 端口是正常的，Vite 在服务端转发。修改代理变量后需重启 Vite。

## 5. 从空店到第一笔交易

选一间没有其他交易、广告或费用的新店，方便核对结果。

1. 用 `platform` 登录，点击「开设店铺」。名称填「茶样店」，编码填未用过的 `tea-01`，首任店长选 `admin`，提交后退出。
2. 用 `admin` 登录，选择刚创建的店铺。在「商品分类」新建「茶叶」，在「商品管理」新建「白茶」并关联分类。
3. 在「SKU 规格」新增「茶包」，关联白茶，编码 `TEA`，售价 `4.35`，成本 `1.25`。成本为空时系统不会推算利润。
4. 在「客户管理」新增一名客户。在「库存导入」选择茶包，填 `20`。导入值为目标现货总数，重复导入不会再增加 20 件。
5. 在「订单管理」选择客户和茶包，数量 `4`，不使用促销。提交后点击「模拟支付」并确认。
6. 刷新页面，核对订单为「已支付」、可售库存 **16 件**，经营概览的贡献利润为 **¥12.40**，即 `(4.35 − 1.25) × 4`。

体验补货审批时，可以把 `reviewer` 加入同店并分配店长岗位。由 `admin` 提交补货申请，再切换到 `reviewer` 审批和执行。提案人不能自审。

## 日常启停与排错

终端 B 按 `Ctrl+C` 停止 Vite。下表命令在终端 A 执行，适用于默认三项服务。启用额外组件后请沿用[同一组 Compose 文件](apps/commerce-server/README.md#stack)。

| 操作 | 命令 |
|---|---|
| 停止并保留数据库 | `docker compose stop` |
| 再次启动 | `docker compose up -d`，等待 API 就绪，再到终端 B 运行 `npm.cmd run dev:live` |
| 修改 Java 或迁移文件后更新 | `.\mvnw.cmd -B -ntp verify` 成功后运行 `docker compose up -d --build api` |
| 查看启动日志 | `docker compose logs --tail 100 api db cache` |
| 跟踪业务请求 | `docker compose logs -f api` |

同一数据库无需重新生成密码或初始化账号。新终端若使用自定义端口或项目名，请恢复对应环境变量。**`docker compose down -v` 会删除数据库卷。**

| 症状 | 排查方法 |
|---|---|
| 找不到 JAR 或 Maven 使用错误 JDK | 确认当前目录有 `pom.xml` 和 `compose.yaml`，用 `.\mvnw.cmd -v` 确认 Java 21，重新构建 |
| 8080 被占用 | 终端 A 执行 `$env:XURY_PORT='18080'` 后重新 `docker compose up -d`，终端 B 更新代理目标并重启 |
| 显示「选择演示身份」 | 重新使用 `dev:live`，访问 4293 |
| 无法连接、502 | 先检查 API 健康，再检查代理目标。启用监控后健康端点移到内部 9091 |
| 登录 401 或没有店铺 | 核对 `demo.sql`、首次初始化密码、开店与成员授权 |
| 403、409、429 | 分别检查 CSRF 和店铺权限、记录版本和幂等键、登录限流 |
| 修改 `.env` 后数据库认证失败 | 旧卷保留原角色密码。恢复配套配置或在数据库中按计划轮换密码 |

## 技术栈与部署入口

| 组件 | 启动方式与用途 |
|---|---|
| Java 21、Spring Boot 4.0.10、Spring Security、JDBC Session | 默认 API 容器中运行，[本机 Java 调试](apps/commerce-server/README.md#ide) |
| PostgreSQL 18.7、Flyway、Spring JDBC、MyBatis、Quartz | 数据库独立容器，其余随 Java 启动。[角色、迁移和调度](apps/commerce-server/README.md#db) |
| Redis 7 | 默认启用登录限流，会话由 PostgreSQL 保存 |
| RocketMQ 5.3.2 | 可选。[启动 Broker、创建主题与消费组](apps/commerce-server/README.md#events) |
| Nginx 1.28 | 可选。[反向代理和静态部署](apps/commerce-server/README.md#proxy) |
| Prometheus 3.5、Grafana 12.3.3 | 可选。[采集指标和查看仪表盘](apps/commerce-server/README.md#monitor) |

## 业务规则与代码入口

服务使用 Java 21、Spring Boot 4、PostgreSQL 18 和 Flyway。数据访问以 Spring JDBC 为主，库存风险查询使用 MyBatis。Spring Security 与 JDBC Session 管理登录，Redis 用于登录限流，Quartz 负责订单超时扫描。

| 业务 | 关键规则 | 实现 |
|---|---|---|
| 身份与店铺 | 平台账号按租户开店。经营权限按当前店铺重新判断，PostgreSQL 行级安全隔离数据 | [Access](apps/commerce-server/src/main/java/com/xury/ops/Access.java) · [Directory](apps/commerce-server/src/main/java/com/xury/ops/Directory.java) |
| 商品与客户 | 保存 SKU 价格历史，限制成本字段，停用客户后保留历史售后 | [Catalog](apps/commerce-server/src/main/java/com/xury/ops/Catalog.java) · [Browse](apps/commerce-server/src/main/java/com/xury/ops/Browse.java) |
| 交易与库存 | 下单预占，付款扣减，取消或超时释放。部分退款按累计金额分摊，验收后只恢复可售数量 | [Trade](apps/commerce-server/src/main/java/com/xury/ops/Trade.java) · [Money](apps/commerce-server/src/main/java/com/xury/ops/Money.java) |
| 经营与补货 | 按店铺时区计算利润。近 14 天销量用于估算覆盖天数，只有预计及时到货的采购量能抵扣补货建议 | [Metrics](apps/commerce-server/src/main/java/com/xury/ops/Metrics.java) · [RiskMapper](apps/commerce-server/src/main/java/com/xury/ops/RiskMapper.java) |
| 审批与事件 | 提案禁止自审，执行前复核版本。支付事件与交易同时落库，恢复投递时沿用原事件 ID | [Governance](apps/commerce-server/src/main/java/com/xury/ops/Governance.java) · [PaymentEvents](apps/commerce-server/src/main/java/com/xury/ops/PaymentEvents.java) |

## 接入 API

1. 请求 `GET /api/v1/auth/session`，保留会话 Cookie 和响应中的 `csrf`。
2. 向 `POST /api/v1/auth/login` 提交表单字段 `username`、`password`，通过 `X-CSRF-TOKEN` 发送令牌。登录成功后重新获取 Session 和令牌。
3. 调用 `GET /api/v1/shops` 查询经营账号可访问的店铺。店铺接口使用 `/api/v1/shops/{shopId}` 前缀。
4. 业务写请求携带 CSRF 令牌和 `Idempotency-Key`。重试同一操作时保持请求键与正文一致。需要版本校验的操作使用最近一次读取的 `version`。

演示账号 `platform` 负责开店，`admin` 可担任首任店长。`reviewer` 和 `operator` 需要先分配店铺角色。具体字段、参数和响应以[后端契约](packages/contracts/commerce.openapi.yaml)为准。

## 验收与部署边界

[验收报告](docs/backend/VERIFICATION.md)记录了 V12 的 35 项 Java 测试、86 条 HTTP 成功路径、两个真实浏览器场景和百万订单混合压测。结果适用于报告中的数据分布和请求组合。

默认配置面向本机开发和隔离验收。生产环境需另行配置域名、TLS、密钥管理、监控告警和备份恢复。V11、V12 回填期间会阻塞订单与明细写入，升级已有数据库前请先备份并安排维护窗口。

## 继续开发

从[实施规格](docs/specs)和[验收报告](docs/backend/VERIFICATION.md)核对需求。修改行为前先补失败测试，接口变更同步更新[契约生成脚本](apps/commerce-server/verification/contract.py)与[正反例](apps/commerce-server/verification/check_contract.py)。复验命令见[服务手册](apps/commerce-server/README.md)，自动化流程见 [commerce.yml](.github/workflows/commerce.yml)。
