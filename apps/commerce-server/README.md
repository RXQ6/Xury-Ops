# Xury Ops · Java 交易服务

本机开发版。Java 21、Spring Boot 4.0.10、PostgreSQL 18、Spring Security + JDBC Session、Flyway、Quartz。登录限流支持 Redis，消息投递可选 RocketMQ。模拟支付、退款和预算动作不连接外部平台。

[测试记录](../../docs/backend/VERIFICATION.md) · [正式 HTTP 契约](../../packages/contracts/commerce.openapi.yaml) · [任务规格](../../docs/specs/JAVA-01.md)

## 本机启动

在本目录执行，使用 JDK 21、Docker Desktop 的 Linux 引擎和 Python 3.12。Maven Wrapper 版本为 3.9.14。默认 Maven 测试需要 Docker，或者将 PG_BIN 指向本机 PostgreSQL 18 的 bin 目录。测试会在 target 下创建全新临时库并在结束时关闭。禁止用业务数据做测试。

```powershell
.\mvnw.cmd -B -ntp verify
python -m pip install -r verification/requirements.txt
python -B verification/invariants.py
python -B verification/contract.py
```

首次使用一次性开发库时生成随机口令。不要覆盖已有 .env。后续启动沿用同一 .env 和卷。不要把 .env 提交到 Git。

```powershell
if (!(Test-Path .env)) {
  foreach ($key in 'XURY_PASSWORD','XURY_OWNER_PASSWORD','DB_ROOT_PASSWORD','XURY_DEMO_PASSWORD','GRAFANA_PASSWORD') {
    Add-Content .env "$key=$([guid]::NewGuid().ToString('N'))" -Encoding ascii
  }
}
$env:XURY_DEMO_PASSWORD = ((Get-Content .env | Where-Object { $_ -like 'XURY_DEMO_PASSWORD=*' }) -split '=',2)[1]
$env:COMPOSE_PROJECT_NAME = 'xury-commerce'
docker compose up --build -d
curl.exe --retry 30 --retry-all-errors --retry-delay 2 --max-time 5 -fsS http://127.0.0.1:8080/actuator/health
if ($LASTEXITCODE) { throw 'API 未就绪，请检查 docker compose logs api' }
docker compose exec -T -e XURY_DEMO_PASSWORD db psql -v ON_ERROR_STOP=1 -U postgres -d xury_commerce -f /opt/demo.sql
python -B verification/routes.py
```

routes.py 会在指定项目内写入测试店铺、交易和广告样本。只对隔离环境执行。通过 curl 或前端访问时先 GET /api/v1/auth/session，保存 Cookie 和响应 csrf。登录为 POST /api/v1/auth/login，表单 username、password，头 X-CSRF-TOKEN。登录后重新 GET session 取得新令牌。其他写请求使用 JSON、CSRF 和稳定的 Idempotency-Key。使用返回的 version 编辑或执行业务动作。见 [Python 示例](verification/smoke.py)。

演示账户 platform 用于建店，admin 是可选首任店长，reviewer 和 operator 必须先被分配到店。账户仅由显式 demo.sql 创建。应用进程使用 xury_app，Flyway 迁移用 xury_owner。部署到已有数据库前应由 DBA 建立相应账户及权限，不能直接执行开发种子。

## 组件与开关

- Compose 默认启用 API、本地 PostgreSQL、Redis。缓存服务在这一版用于登录限流。Redis 不可用时降级为进程内限制。单独启动 Java 时需提供 XURY_URL、XURY_USER、XURY_PASSWORD、XURY_OWNER、XURY_OWNER_PASSWORD，默认 JDBC 会话和本地限流。
- 可选消息环境，在 compose.yaml 后叠加 compose.events.yaml。开启代理后创建主题和消费组。支付成功时事务内始终写入 payment_event，未启用 broker 时保留待发事件。客户端只传事件 ID，消费者回查原事件及有效收件关系。租约过期后可重领，最多十次。超过上限需人工核对后再处理。线上须另配持久化 broker 集群和访问控制。
- 可选监控环境叠加 compose.monitor.yaml 后，健康检查移到内部 api:9091，使用 `docker compose exec -T prometheus wget -qO- http://api:9091/actuator/health`。Prometheus 只从内部网络采集数据，Grafana 绑定 127.0.0.1:13001，用户 admin，密码取自 GRAFANA_PASSWORD。
- 可选代理叠加 compose.proxy.yaml，本机 18091 端口只转发 /api/v1/。静态演示仍使用 MSW。生产入口、域名、TLS 与密钥轮换需独立配置。

```powershell
$stack = @('-f','compose.yaml','-f','compose.events.yaml','-f','compose.monitor.yaml','-f','compose.proxy.yaml')
docker compose @stack up -d
# 等 broker 就绪后首次执行
docker compose @stack exec -T broker sh mqadmin updateTopic -n nameserver:9876 -c DefaultCluster -t XuryPayments -r 2 -w 2
docker compose @stack exec -T broker sh mqadmin updateSubGroup -n nameserver:9876 -c DefaultCluster -g XuryPaymentNotices
# 小数据读取压测，先执行 routes.py 创建数据
docker run --rm --network xury-commerce_default --env XURY_DEMO_PASSWORD --volume "${PWD}/verification:/tests:ro" grafana/k6:0.57.0 run /tests/load.js
# 用临时表隔离索引实验
Get-Content verification/index.sql | docker compose exec -T db psql -v ON_ERROR_STOP=1 -U postgres -d xury_commerce
# 仅停止本项目，不删除数据卷
docker compose @stack stop
```

## 数据边界

- 服务端固定 CNY，单店默认仓。单订单支持多行。退款按累计目标金额计算。成本与收入分别依据验收日和退款成功日冲回。库存流水不可由运行账号改写。
- 目录查询按成员关系授权。店铺事务使用事务局部上下文及 PostgreSQL 行级安全。不要将连接复用自动视为身份继承。Quartz 每轮每店最多关闭 50 单，下一轮继续。当前无自动扩容。
- 通用查询由显式资源清单分发。MyBatis-Plus Starter 下的 Mapper 负责库存风险查询，大部分事务使用 Spring JDBC 参数化 SQL。版本迁移见 src/main/resources/db/migration 及 Java Flyway V4。升级 Quartz 前需验证其附带的 PostgreSQL DDL 与 V4 的兼容性。
- 这里只针对隔离开发环境。尚未获得生产上线验收。
