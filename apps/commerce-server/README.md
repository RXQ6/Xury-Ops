# Xury Ops · Java 交易服务

本机开发版。Java 21、Spring Boot 4.0.10、PostgreSQL 18、Spring Security + JDBC Session、Flyway、Quartz。登录限流支持 Redis，消息投递可选 RocketMQ。模拟支付、退款和预算动作不连接外部平台。

[测试记录](../../docs/backend/VERIFICATION.md) · [正式 HTTP 契约](../../packages/contracts/commerce.openapi.yaml) · [任务规格](../../docs/specs/JAVA-01.md)

[返回首页快速启动](../../README.md) · [Bash](#bash) · [配置](#env) · [IDE 调试](#ide) · [组件部署](#stack) · [自动化验证](#checks)

所有命令从 `backend` 分支的 `apps/commerce-server` 目录执行。PowerShell 用户先完成[首页第 1–3 步](../../README.md)，再按需添加组件。默认 Compose 使用 Linux 容器，宿主机只发布 Java API 端口。

<a id="bash"></a>
## Linux 和 macOS 快速启动

准备 JDK 21、Docker Compose v2、curl 和 Git。在父目录检出代码。测试和构建会用到 Docker 引擎。

```bash
git clone --branch backend --single-branch https://github.com/RXQ6/Xury-Ops.git xury-ops-backend
git clone --branch fronted --single-branch https://github.com/RXQ6/Xury-Ops.git xury-ops-fronted
cd xury-ops-backend/apps/commerce-server
sh mvnw -B -ntp verify
```

只有构建成功后再执行下方脚本。它使用 openssl 生成本机口令，已有 .env 时保留。脚本中的演示账号初始化仅适用于隔离开发库。

```bash
(
  set -eu
  umask 077
  if [ ! -e .env ]; then
    for key in XURY_PASSWORD XURY_OWNER_PASSWORD DB_ROOT_PASSWORD XURY_DEMO_PASSWORD GRAFANA_PASSWORD; do
      value=$(openssl rand -hex 16)
      printf '%s=%s\n' "$key" "$value" >> .env
    done
  fi
  export COMPOSE_PROJECT_NAME=xury-commerce XURY_PORT=8080
  XURY_DEMO_PASSWORD=$(sed -n 's/^XURY_DEMO_PASSWORD=//p' .env | tr -d '\r')
  test -n "$XURY_DEMO_PASSWORD"
  export XURY_DEMO_PASSWORD
  docker compose config --quiet
  docker compose up --build -d
  curl --retry 40 --retry-all-errors --retry-delay 2 --max-time 5 -fsS http://127.0.0.1:8080/actuator/health
  docker compose exec -T -e XURY_DEMO_PASSWORD db psql -v ON_ERROR_STOP=1 -U postgres -d xury_commerce -f /opt/demo.sql
)
```

在父目录打开另一个终端，使用 Node.js 24。启动后访问 http://127.0.0.1:4293/ ，按[首页](../../README.md)的开店流程登录。

```bash
cd xury-ops-fronted/apps/web-admin
npm ci && XURY_API_TARGET=http://127.0.0.1:8080 npm run dev:live
```

<a id="env"></a>
## 配置从哪里来

[compose.yaml](compose.yaml) 从当前环境和服务目录的 .env 取值，终端中已导出的同名变量优先。直接启动 Java 时，需在进程或 IDE 里单独设置环境变量。不要把密码写入前端代码、VITE_ 变量或版本库。

| 变量 | 谁用 | 默认部署约定 |
|---|---|---|
| `DB_ROOT_PASSWORD` | PostgreSQL | 首次初始化 postgres 管理账号 |
| `XURY_PASSWORD` | 应用和数据库 | 业务角色 xury_app 的密码 |
| `XURY_OWNER_PASSWORD` | Flyway 和数据库 | 迁移角色 xury_owner 的密码 |
| `XURY_DEMO_PASSWORD` | 演示初始化、测试 | 由终端显式传入 demo.sql，服务不会自动创建演示账号 |
| `GRAFANA_PASSWORD` | Grafana | 监控组合首次启动的 admin 密码 |
| `XURY_PORT` | Compose、Python 验证脚本 | 宿主机 API 端口，默认 8080。只改 .env 时需同步导出给 Python |
| `XURY_URL`、`XURY_USER`、`XURY_OWNER` | Java | 默认 jdbc:postgresql://db:5432/xury_commerce、xury_app、xury_owner |
| `XURY_BIND` | Java | 容器内 0.0.0.0，直接运行默认 127.0.0.1 |
| `XURY_REDIS`、`SPRING_DATA_REDIS_HOST` | 登录限流 | 默认 Compose 传入 true 和 cache，直接运行默认本地限流 |
| `XURY_BROKER` | 消息发送与消费 | 默认空，叠加消息配置后为 broker:8081 |
| `XURY_API_TARGET` | 前端 Vite 进程 | 默认 http://127.0.0.1:8080，不带 /api/v1 |

<a id="db"></a>
## 默认数据库、Redis 与定时任务

- **PostgreSQL** 使用命名卷 `commerce-data`。仅首次初始化空卷时执行 [roles.sql](deploy/roles.sql)，创建业务和迁移角色、pgcrypto 和 pg_stat_statements。应用按请求设置店铺与租户范围，使用行级安全。替换已有库前需由 DBA 配置相应权限，不能使用演示种子初始化生产库。
- **Flyway** 随 Java 启动，从[迁移目录](src/main/resources/db/migration)和 Java 迁移加载版本。V11、V12 回填期间会阻塞订单写入。升级步骤见文末。
- **Redis** 默认仅在容器网络开放 cache:6379，负责登录限流。Redis 失败时降级为进程内计数。登录会话由 Spring Session JDBC 保存，默认 30 分钟超时。健康检查不会单独报告 Redis 状态，可运行 `docker compose exec -T cache redis-cli ping`。
- **Quartz** 通过 JDBC 持久化，随应用启动。每分钟扫描超时订单及销售日报。可用下方命令确认调度器已登记两个触发器。

```powershell
docker compose exec -T db psql -U postgres -d xury_commerce -c "SELECT trigger_name,trigger_state,to_timestamp(next_fire_time/1000.0) FROM qrtz_triggers;"
```

<a id="ide"></a>
## 在 IntelliJ IDEA 或终端调试 Java

适用于已完成首页初始化、希望在 Java 中打断点的开发者。先停止容器内 API，避免同一端口和两套调度器同时运行。默认数据库没有发布端口，下面通过本地覆盖文件只绑定回环地址，沿用原卷。

```powershell
docker compose stop api
New-Item -ItemType Directory -Force .work | Out-Null
@'
services:
  db:
    ports: ["127.0.0.1:15432:5432"]
'@ | Set-Content .work/ide.yaml -Encoding ascii
docker compose -f compose.yaml -f .work/ide.yaml up -d --wait db
$env:XURY_URL = 'jdbc:postgresql://127.0.0.1:15432/xury_commerce'
$env:XURY_USER = 'xury_app'
$env:XURY_OWNER = 'xury_owner'
$env:XURY_PASSWORD = ((Get-Content .env | Where-Object { $_ -like 'XURY_PASSWORD=*' }) -split '=',2)[1]
$env:XURY_OWNER_PASSWORD = ((Get-Content .env | Where-Object { $_ -like 'XURY_OWNER_PASSWORD=*' }) -split '=',2)[1]
.\mvnw.cmd spring-boot:run
```

也可用 IDEA 打开 `pom.xml`，选 JDK 21，将上面五个 Java 变量的实际值填入 Run Configuration，运行 `com.xury.ops.Commerce`。终端里的变量不会自动传给已经打开的 IDE。此方案在本机使用进程内限流、关闭消息投递。用 `SERVER_PORT` 调整本机 Spring Boot 端口，前端代理目标随之更新。返回 Compose 时先停止 IDE 或按 Ctrl+C，再运行 `docker compose up -d`。

<a id="stack"></a>
## 可选中间件与 Docker 部署

只做交易联调时，默认三项服务足够。后续命令使用 PowerShell 的 `@stack` 展开参数。**先选组件，再启动。** 不需要的组件可跳过对应的 `$stack +=` 行和部署小节。以后在同一终端沿用这个数组，新开终端时需重新定义。

```powershell
$stack = @('-f','compose.yaml')
$stack += @('-f','compose.events.yaml')
$stack += @('-f','compose.monitor.yaml')
$stack += @('-f','compose.proxy.yaml')
docker compose @stack config --services
```

全选时应包含 db、cache、api、nameserver、broker、prometheus、grafana、proxy。Bash 中等价写法为 `stack=(-f compose.yaml -f compose.events.yaml -f compose.monitor.yaml -f compose.proxy.yaml)`，把下文的 `docker compose @stack` 换成 `docker compose "${stack[@]}"`。

<a id="events"></a>
### 1. RocketMQ 5.3.2

[消息配置](compose.events.yaml) 使用容器网络，NameServer 使用 9876，Broker 的 gRPC 代理使用 8081。启用时先启动消息服务，创建主题和消费组，再启动带发送器的 API。

```powershell
docker compose @stack up -d nameserver broker
docker compose @stack logs --tail 40 broker
docker compose @stack exec -T broker sh mqadmin updateTopic -n nameserver:9876 -c DefaultCluster -t XuryPayments -r 2 -w 2
docker compose @stack exec -T broker sh mqadmin updateSubGroup -n nameserver:9876 -c DefaultCluster -g XuryPaymentNotices
```

两条管理命令均应显示 `success`。若 Broker 尚未注册，检查 nameserver 和 broker 日志，待注册完成后重试。默认配置未为消息服务提供生产级持久化与访问控制。重建容器后需重新核对主题和消费组。

### 2. 启动选定组合

```powershell
docker compose @stack up -d --build
docker compose @stack ps
docker compose @stack logs --tail 60 api
```

支付成功时交易与 `payment_event` 一同落库。未开启 Broker 时事件保留待发。启用后可在演示店完成一笔支付，检查发送和消费数量，允许异步处理有短暂延迟。

```powershell
docker compose @stack exec -T db psql -U postgres -d xury_commerce -c "SELECT count(*) AS events,count(sent_at) AS sent,count(c.event_id) AS consumed FROM payment_event e LEFT JOIN consumed_payment c ON c.event_id=e.id;"
```

若持续积压，检查 `api` 与 `broker` 日志。耗尽十次重试后由店长核实并恢复，见文末接口约定。

<a id="monitor"></a>
### 3. Prometheus 与 Grafana

[监控配置](compose.monitor.yaml) 将管理端点移到容器内的 `api:9091`。此时宿主机 8080 仍服务业务 API，原健康检查地址会失效。以下命令在 Prometheus 容器内检查健康和采集状态。

```powershell
docker compose @stack exec -T prometheus wget -qO- http://api:9091/actuator/health
docker compose @stack exec -T prometheus wget -qO- http://127.0.0.1:9090/api/v1/targets
```

[抓取配置](deploy/prometheus.yml) 每 10 秒采集一次。等待一个周期后，在目标结果中确认 `api:9091` 的 health 为 up。打开 [Grafana](http://127.0.0.1:13001/)，使用账号 `admin` 和 `GRAFANA_PASSWORD`。数据源 `Xury` 与[仪表盘](deploy/dashboard.json)通过挂载文件加载。未发布 Prometheus 宿主机端口。

<a id="proxy"></a>
### 4. Nginx 与前端静态文件

[代理配置](compose.proxy.yaml) 默认只把 `/api/v1/` 转发给 Java，浏览器直接访问 18091 根路径返回 404 是预期行为。以下请求应返回包含 `user` 和 `csrf` 的 JSON。若重建 API 后持续 502，确认 API 已就绪，再重启 proxy 刷新上游地址。

```powershell
curl.exe -fsS http://127.0.0.1:18091/api/v1/auth/session
```

开发时可在前端终端把 `$env:XURY_API_TARGET` 改为 `'http://127.0.0.1:18091'`，重新运行 `npm.cmd run dev:live`。若要在本机用 Nginx 同时托管页面和 API，按下面操作。

1. 在前端终端 B 的 `apps/web-admin` 中运行 `npm.cmd ci` 和 `npm.cmd run build:live`，生成 `dist-live`。
2. 在后端终端 A 执行下面命令。它基于原有 [default.conf](deploy/default.conf) 生成临时配置，保留 API 转发。示例假设两份检出目录按首页命名，且已选中 compose.proxy.yaml。

```powershell
New-Item -ItemType Directory -Force .work | Out-Null
$web = '../../../xury-ops-fronted/apps/web-admin/dist-live'
if (-not (Test-Path "$web/index.html")) { throw '请先在前端构建 dist-live' }
$conf = (Get-Content deploy/default.conf -Raw).Replace('location / { return 404; }','location / { root /usr/share/nginx/html; try_files $uri $uri/ /index.html; }')
$conf | Set-Content .work/live.conf -Encoding ascii
@'
services:
  proxy:
    volumes:
      - ./.work/live.conf:/etc/nginx/conf.d/default.conf:ro
      - ../../../xury-ops-fronted/apps/web-admin/dist-live:/usr/share/nginx/html:ro
'@ | Set-Content .work/web.yaml -Encoding ascii
$stack += @('-f','.work/web.yaml')
docker compose @stack up -d --force-recreate --no-deps proxy
docker compose @stack exec -T proxy nginx -t
curl.exe -fsS http://127.0.0.1:18091/api/v1/auth/session
```

打开 [Nginx 联调页面](http://127.0.0.1:18091/)，无需保留 Vite 进程。更新前端构建后重新加载页面。此配置供开发验收，公网部署需要单独设置 TLS、域名、密钥、持久化、网络策略和备份。

### 5. 停止与切回默认配置

```powershell
docker compose @stack stop
```

上述命令保留容器与数据库卷。切回基础模式时运行 `docker compose up -d --force-recreate api`，用 8080 的健康端点复核。此前额外组件仍为停止状态。切换组合时先停止旧组合，避免端口冲突。

<a id="checks"></a>
## API、属性测试与契约回归

在隔离开发环境运行。使用首页默认三服务配置，初始化演示账号后，保持 RocketMQ 关闭。`routes.py` 会创建店铺、交易和广告样本，并模拟支付消息发送耗尽。Python 进程必须指向同一 Compose 项目和端口。

```powershell
$env:COMPOSE_PROJECT_NAME = 'xury-commerce'
$env:XURY_PORT = '8080'
$env:XURY_DEMO_PASSWORD = ((Get-Content .env | Where-Object { $_ -like 'XURY_DEMO_PASSWORD=*' }) -split '=',2)[1]
python -m venv .work/venv
$python = '.\.work\venv\Scripts\python.exe'
& $python -m pip install -r verification/requirements.txt
& $python -B verification/invariants.py
& $python -B verification/contract.py
& $python -B verification/check_contract.py
& $python -B verification/routes.py
```

成功末行应为 `PASS 86 routes and response shapes`。`contract.py` 会重新生成契约文件，接口未修改时 `git diff -- ../../packages/contracts/commerce.openapi.yaml` 应为空。

真实浏览器回归在前端终端 B 执行。先停止 Vite 释放 4293。脚本会使用 Chromium 创建两个测试店铺。不要将演示口令放入前端构建变量。

```powershell
$envFile = '..\..\..\xury-ops-backend\apps\commerce-server\.env'
$env:XURY_DEMO_PASSWORD = ((Get-Content $envFile | Where-Object { $_ -like 'XURY_DEMO_PASSWORD=*' }) -split '=',2)[1]
$env:XURY_API_TARGET = 'http://127.0.0.1:8080'
npx.cmd playwright install chromium
npm.cmd run test:live
```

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
