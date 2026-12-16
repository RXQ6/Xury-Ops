# Xury Ops · Java 交易服务

本机开发版。Java 21、Spring Boot 4.0.10、PostgreSQL 18、Spring Security + JDBC Session、Flyway、Quartz。登录限流支持 Redis，消息投递可选 RocketMQ。模拟支付、退款和预算动作不连接外部平台。

[测试记录](../../docs/backend/VERIFICATION.md) · [正式 HTTP 契约](../../packages/contracts/commerce.openapi.yaml) · [任务规格](../../docs/specs/JAVA-01.md)

## JAVA-02 门店权限

[实施规格](../../docs/specs/JAVA-02.md)适用于 V7 迁移后的数据库。平台账号按租户建店，经营接口按当前店铺的成员身份重新授权。店长在成员创建及修改请求中可选填 `canApprove`。库存人员只可获授补货审批，广告人员只可获授预算审批。停用会清除授权，换角色时须显式重新授权。审批人不能是提案人，执行和核对由店长负责。

库存人员通过原有退款列表、详情和验收路径获取 `ReceivingWork`。该视图只含工作单 ID、版本、状态、SKU、仓库、数量、可售数、验收时间。列表参数仅支持 page、pageSize 和 status。运营可申请退款，不能验收。客户端遇到权限变化后应重新读取当前店铺状态。

全局账号停启与凭据更新保留在数据库管理端。变更 active 或 password_hash 会清除已有 JDBC 会话。停用全局账号前，先为其独自管理的每家店铺增加有效管理员。店铺成员停用只影响该店铺。

## JAVA-03 至 JAVA-06

V8 为已有 SKU 记录一条迁移时点的价格基线。V9 保留支付事件的原有租约序号，另计尝试次数。进入已有数据库前先备份。在服务目录执行下文命令。全部路径使用 `/api/v1/shops/{shopId}` 前缀。

| 接口 | 约定 |
|---|---|
| PATCH customers/{id} | 店长、运营可修改名称、联系方式及 ACTIVE / INACTIVE。停用后禁止创建新单，仍允许已有订单售后 |
| GET skus/{id}/prices | 按版本倒序分页，成本仅店长和财务可见。BASELINE 为迁移基线，INSERT 为创建，UPDATE 为价格或成本变更 |
| PATCH purchase-tasks/{id} | 库存或店长编辑待入库任务，expectedDate 是店铺日期，传 null 取消。不能修改采购数量或在验收后重排 |
| GET metrics/inventory-risk | leadDays 1–365，safetyDays 0–365。按近 14 天销量，建议量仅抵扣当前至提前期截止日内的预计到货。逾期、日期未知或缺提前期的待入库计入 uncertain，已知迟到计入 late。无销量或缺提前期返回空建议。此结果仅供参考 |
| GET metrics/sales | interval、comparison 使用左闭右开日期。dataVersion 是脱敏后可见序列的哈希，dataAsOf 为事务时间。实时 operations 不属于历史版本。integrity 区分 COMPLETE、RESTRICTED 和 MISSING_COST |
| GET delivery-failures | 仅店长可查本店已用完 10 次发送机会且租约已过期的未确认事件 |
| POST delivery-failures/{id}/actions/retry | 店长核实故障已解除并提交 version 和 reason。已消费返回 RECONCILED，其他返回 QUEUED。使用原事件 ID，等待正常发送器处理。该接口不重做付款或改变库存 |

## 本机启动

在本目录执行，使用 JDK 21、Docker Desktop 的 Linux 引擎和 Python 3.12。Maven Wrapper 版本为 3.9.14。默认 Maven 测试需要 Docker，或者将 PG_BIN 指向本机 PostgreSQL 18 的 bin 目录。测试会在 target 下创建全新临时库并在结束时关闭。禁止用业务数据做测试。

```powershell
.\mvnw.cmd -B -ntp verify
python -m pip install -r verification/requirements.txt
python -B verification/invariants.py
python -B verification/contract.py
python -B verification/check_contract.py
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
# 在未启用 RocketMQ 的一次性库中运行。脚本会模拟本次测试订单的事件发送耗尽。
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

## 隔离压测

只使用可丢弃的本地 Compose 环境。mixed.js 会产生真实的测试订单、取消流水和审计记录。把 XURY_TEST_SHOP 设为本轮 routes.py 第一条 PASS 末尾的店铺 ID。以下命令沿用上文默认项目名。测试结束应检查新建订单全部取消、库存与流水相符、预占与待支付订单数量相符。

```powershell
$env:XURY_TEST_RUN = [guid]::NewGuid().ToString('N')
docker run --rm --network xury-commerce_default --env XURY_DEMO_PASSWORD --env XURY_TEST_SHOP --env XURY_TEST_RUN --volume "${PWD}/verification:/tests:ro" grafana/k6:0.57.0 run /tests/mixed.js
Get-Content verification/rollup.sql | docker compose exec -T db psql -X -v "shop=$env:XURY_TEST_SHOP" -U postgres -d xury_commerce
Get-Content verification/scale.sql | docker compose exec -T db psql -X -v n=1000 -U postgres -d xury_commerce
```

scale.sql 接受 1000、10000、100000、1000000。使用真实表与约束，装载后用应用角色和默认计划器查询。事务回滚保留业务数据，但 WAL、文件占用和统计信息会受到影响。百万档应独占测试库，并预留足够磁盘和时间。该脚本只建订单、订单行等查询样本，不模拟所有支付消息与流水。rollup.sql 在独立事务内验证演示店铺的迟到补录、回滚和时区修改，最终撤销测试数据。scale.sql 使用 V10 持久化日报，逐日对比全量事实，并验证迟到费用会触发重新计算。

## 销售日报运维

V10 安装事实变更触发器，为已有店铺登记首次全量重建。Quartz 的 `update-sales` 每分钟按店铺独立提交。后续重算从最早至最晚受影响日期的连续区间。任何一笔未处理变更都会让该店销售请求回到实时流水，接口保持同一事务快照。待付款数量始终实时查询。

用只读运维账号或数据库管理员在隔离库检查积压和作业状态。应用角色需在相应租户和店铺作用域内查询。

```sql
select shop_id,count(*) as tickets from sales_dirty group by shop_id order by tickets desc;
select trigger_name,trigger_state, to_timestamp(next_fire_time/1000.0)
from qrtz_triggers where trigger_name='sales-days';
```

持续积压时先检查 Quartz、数据库超时和 `Sales refresh failed` 日志。失败会回滚该店事务，后续周期自动重试。不要直接清空标记或截断事实表。批量恢复或绕过触发器的导入须在恢复流量前为相关店铺写入全量重建标记，确认与事实对账一致。

## 数据边界

- 服务端固定 CNY，单店默认仓。单订单支持多行。退款按累计目标金额计算。成本与收入分别依据验收日和退款成功日冲回。库存流水不可由运行账号改写。
- 目录查询按成员关系授权。店铺事务使用事务局部上下文及 PostgreSQL 行级安全。不要将连接复用自动视为身份继承。Quartz 每轮每店最多关闭 50 单，下一轮继续。当前无自动扩容。
- 通用查询由显式资源清单分发。MyBatis-Plus Starter 下的 Mapper 负责库存风险查询，大部分事务使用 Spring JDBC 参数化 SQL。版本迁移见 src/main/resources/db/migration 及 Java Flyway V4。升级 Quartz 前需验证其附带的 PostgreSQL DDL 与 V4 的兼容性。
- 这里只针对隔离开发环境。尚未获得生产上线验收。

## V11 / V12 与百万档验证

V11 新增 32 个分片的订单计数与库存销量小时表，V12 回填精确付款时间表。两次升级都对订单和明细加写入互斥锁，先备份并安排维护窗口。导入历史数据时需保留触发器，不要修改订单归属或直接编辑汇总表。需要回退时在隔离库恢复升级前备份并验证一致性。生产在线迁移仍需另行演练。

`verification/scale.sql` 默认回滚。仅在独立一次性 Compose 库中可通过 `-v persist_http_fixture=1` 提交样本，用于运行上文的 mixed.js。该模式会写入整套数据。脚本生成的订单时间集中，库存以导入和逐单预占建立期初余额。使用新的测试库和足够磁盘空间，禁止对业务库执行。

```powershell
Get-Content verification/scale.sql | docker compose exec -T db psql -X -v n=1000000 -v persist_http_fixture=1 -U postgres -d xury_commerce
# 将最后一行 HTTP_FIXTURE 后的店铺 ID 赋给 XURY_TEST_SHOP，运行 mixed.js，再复核原始数据
Get-Content verification/reconcile.sql | docker compose exec -T db psql -X -v "shop=$env:XURY_TEST_SHOP" -U postgres -d xury_commerce
```

`verification/failover.py` 专用于 xury-java07-fault 本地测试项目。先用 compose.yaml 和 compose.events.yaml 启动含消息投递的双应用实例并初始化演示账户、主题和消费组。设置 COMPOSE_PROJECT_NAME、XURY_PORT、XURY_SECONDARY_PORT 和 XURY_DEMO_PASSWORD。第二实例须独立于主 api 服务，例如使用 docker compose run --no-deps 启动。脚本会停止主 api 服务，以已有登录会话在第二实例完成支付并核对通知。
