# Xury Ops · Java 后端

[![后端 CI](https://github.com/RXQ6/Xury-Ops/actions/workflows/commerce.yml/badge.svg?branch=backend)](https://github.com/RXQ6/Xury-Ops/actions/workflows/commerce.yml?query=branch%3Abackend)

Xury Ops 为多店铺电商运营团队提供交易、库存和经营分析服务。通过 `backend` 分支可以在本地开店、创建商品、导入库存、下单和模拟支付，再用同一笔交易核对库存与利润。

[运行手册](apps/commerce-server/README.md) · [OpenAPI 3.1 契约](packages/contracts/commerce.openapi.yaml) · [验收报告](docs/backend/VERIFICATION.md) · [测试证据](docs/evidence/java-06)

**当前阶段为后端联调。** 支付、退款和广告预算操作均在系统内模拟。[前端静态演示](https://rxq6.github.io/Xury-Ops/) 使用浏览器模拟数据，独立维护在 [fronted 分支](https://github.com/RXQ6/Xury-Ops/tree/fronted)。本地 fronted 分支已增加独立的真实联调工作区，未接入 Agent 服务。

## 真实页面与最新验收

本地开发版需要 backend 和 fronted 两份工作区。启动下方 Java 服务并初始化演示账号后，在 fronted 的 `apps/web-admin` 执行 `npm ci`、`npm run dev:live`，浏览器访问 http://127.0.0.1:4293/ 。只有平台账号可开店，店长负责经营。接口默认指向本机 8080。操作会写入 PostgreSQL。

[JAVA-07](docs/specs/JAVA-07.md) 已通过真实 Chromium 交易和委托审批测试。[JAVA-08](docs/specs/JAVA-08.md) 引入 V11、V12 数据库迁移。升级前备份并预留维护窗口。百万档 k6 混合读取 P95 为 18.65 ms，写入 P95 为 20.35 ms。测试负载、失败记录及适用范围见[验收报告](docs/backend/VERIFICATION.md)。

## 快速开始

准备 JDK 21、Docker Compose v2 和可运行 Linux 容器的 Docker 引擎。以下命令使用 PowerShell。项目自带 Maven Wrapper，运行接口验证脚本还需要 Python 3.12。

### 1. 构建与测试

```powershell
git clone --branch backend --single-branch https://github.com/RXQ6/Xury-Ops.git
Set-Location Xury-Ops/apps/commerce-server
.\mvnw.cmd -B -ntp verify
```

已有本地检出时，直接进入 `apps/commerce-server`。默认测试通过 Testcontainers 启动临时 PostgreSQL。看到 `BUILD SUCCESS` 后再启动 Compose，Dockerfile 会复制刚生成的 JAR。

### 2. 启动 API、PostgreSQL 和 Redis

首次启动时为本地开发库生成随机口令。后续启动请沿用同一份 `.env` 和数据卷，勿将口令提交到版本库。

```powershell
if (-not (Test-Path -LiteralPath .env)) {
  foreach ($key in 'XURY_PASSWORD','XURY_OWNER_PASSWORD','DB_ROOT_PASSWORD','XURY_DEMO_PASSWORD','GRAFANA_PASSWORD') {
    Add-Content -LiteralPath .env -Value "$key=$([guid]::NewGuid().ToString('N'))" -Encoding ascii
  }
}
docker compose up --build -d
curl.exe --retry 30 --retry-all-errors --retry-delay 2 --max-time 5 -fsS http://127.0.0.1:8080/actuator/health
```

默认健康检查应返回 `"status":"UP"`。若启动失败，运行 `docker compose logs api db` 查看日志。API 默认地址为 `http://127.0.0.1:8080/api/v1`。

### 3. 跑通第一笔交易

**仅在隔离的演示库执行。** 以下命令会创建演示账户、店铺、订单和广告数据。完整路由测试还会模拟支付通知投递失败，请保持默认配置，关闭 RocketMQ 转发。

```powershell
python -m venv .work/venv
$python = '.\.work\venv\Scripts\python.exe'
& $python -m pip install -r verification/requirements.txt
$env:XURY_DEMO_PASSWORD = ((Get-Content .env | Where-Object { $_ -like 'XURY_DEMO_PASSWORD=*' }) -split '=',2)[1]
$env:COMPOSE_PROJECT_NAME = 'xury-commerce'
docker compose exec -T -e XURY_DEMO_PASSWORD db psql -v ON_ERROR_STOP=1 -U postgres -d xury_commerce -f /opt/demo.sql
& $python -B verification/routes.py
```

成功时末行显示 `PASS 86 routes and response shapes`。[首单脚本](apps/commerce-server/verification/smoke.py)会导入 20 件库存，购买 4 件并模拟付款，断言可售库存为 16 件、贡献利润为 12.40 元。[路由测试](apps/commerce-server/verification/routes.py)随后继续验证退款、验收、审批和事件恢复。

使用完毕后运行 `docker compose stop`，保留数据库卷。可选的 RocketMQ、Nginx、Prometheus 和 Grafana 配置见[组件与开关](apps/commerce-server/README.md#组件与开关)。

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

## 验证结果与限制

[JAVA-06](docs/specs/JAVA-06.md) 已在本地完成 PostgreSQL 持久化销售日报。每分钟按店刷新，有待处理变更时回到实时流水。新增验证见[验收报告](docs/backend/VERIFICATION.md)。

下表保留 JAVA-05 的本地测试结果。可在 [GitHub Actions](https://github.com/RXQ6/Xury-Ops/actions/runs/49706135720) 查看对应代码提交的远程验证。

| 检查 | 结果 |
|---|---|
| [构建与数据库](docs/evidence/java-05/verify.txt) | 33 项测试通过，0 失败、0 跳过。空库执行 9 次迁移 |
| [HTTP 契约](docs/evidence/java-05/routesFinal.txt) | 86 条成功路径及已声明结构通过，部分接口仍使用通用 Record |
| [形式化检查](docs/evidence/java-05/proof05.txt) | 在给定模型前提下验证 24 项性质，另找到 4 个错误设计的反例 |
| [小型演示库混合压测](docs/evidence/java-05/mixedFinal.txt) | 20 个虚拟用户，30 秒共 6,617 个请求，零失败。读 P95 22.96 ms，写 P95 14.55 ms |
| [百万订单 SQL 实验](docs/evidence/java-05/million05.txt) | 待支付计数单次耗时从 401.164 ms 降至 27.664 ms，近 14 天销售查询仍需约 2.12 秒 |

百万档实验使用 100 万笔订单和 100 万条明细，测量数据库查询。上表的 HTTP 压测使用小型演示库。JAVA-06 在新一轮百万档实验中，原始流水查询耗时 5,206.906 ms，检查待处理变更耗时 134.033 ms，日报查询耗时 0.274 ms。[完整 SQL 记录](docs/evidence/java-06/scale06.txt)包含重建开销。持续写入下的命中率、多实例恢复和生产部署仍待验证。

## 继续开发

从[实施规格](docs/specs)和[验收报告](docs/backend/VERIFICATION.md)核对需求。修改行为前先补失败测试，接口变更同步更新[契约生成脚本](apps/commerce-server/verification/contract.py)与[正反例](apps/commerce-server/verification/check_contract.py)。复验命令见[服务手册](apps/commerce-server/README.md)，自动化流程见 [commerce.yml](.github/workflows/commerce.yml)。
