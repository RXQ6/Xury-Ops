import { AlertTriangle, ArrowRight, Boxes, ClipboardCheck, Warehouse } from 'lucide-react';
import { Link } from 'react-router-dom';
import { lazy, Suspense } from 'react';
import type { Shop } from '../../api/client';
import { inventoryAvailable, type Session } from '../../api/commerce';
import { Button } from '../../design/ui/button';
import { XuryBot } from '../../design/xury-bot';
import { KpiCard, QueryErrorNotice, RoleBanner, useResourceList } from './shared';
const InventorySkuChart = lazy(() => import('../analytics-charts').then((m) => ({ default: m.InventorySkuChart })));

/** 2. 库存人员（周悦）：分仓盘点、缺货风险覆盖天数与补货入库工作台 */
export function InventoryWorkbench({
  shop,
  profile,
  dark,
  onInvestigate,
}: {
  shop: Shop;
  profile: Session;
  dark: boolean;
  onInvestigate?: (prompt: string) => void;
}) {
  const scope = '/shops/' + shop.id;
  const inventory = useResourceList(shop.id, 'inventory');
  const ledger = useResourceList(shop.id, 'ledger');
  const tasks = useResourceList(shop.id, 'purchase-tasks');
  const approvals = useResourceList(shop.id, 'approvals');

  const invRows = inventory.data ?? [];
  const ledgerRows = ledger.data ?? [];
  const taskRows = tasks.data ?? [];
  const restockApprovals = (approvals.data ?? []).filter((a) => a.kind === 'restock');

  const totalOnHand = invRows.reduce((s, r) => s + Number(r.onHand ?? 0), 0);
  const totalReserved = invRows.reduce((s, r) => s + Number(r.reserved ?? 0), 0);
  const totalAvailable = totalOnHand - totalReserved;
  const riskySkus = invRows.filter((r) => r.status === '缺货风险');
  const missingDataSkus = invRows.filter((r) => r.status === '数据待补充');
  const warehouseTotals = new Map<string, number>();
  for (const r of invRows) {
    const wh = String(r.warehouse ?? '默认仓');
    warehouseTotals.set(wh, (warehouseTotals.get(wh) ?? 0) + inventoryAvailable(r));
  }
  const topWarehouses = [...warehouseTotals.entries()].sort((a, b) => b[1] - a[1]);
  const whA = topWarehouses[0];
  const whB = topWarehouses[1];
  const pendingInbound = taskRows.filter((t) => t.status === '待入库');
  const pendingRestockApprovals = restockApprovals.filter((a) => a.status === '待审批');

  const sortedForChart = [...invRows]
    .sort((a, b) => inventoryAvailable(a) - inventoryAvailable(b))
    .map((r) => ({
      name: String(r.name),
      available: inventoryAvailable(r),
      reserved: Number(r.reserved ?? 0),
      dailySales: Number(r.dailySales ?? 0),
    }));

  return (
    <div className="overview">
      <RoleBanner
        profile={profile}
        role="inventory"
        badge="仓配补货专席 · 财务与订单隔离"
        tone="amber"
        summary="仅展示授权门店的仓库 SKU 现货、预占流水与补货入库任务（已按权限隔离订单金额、客户隐私与广告数据）"
      />
      <header className="overview-head">
        <div>
          <h1>仓配库存工作台</h1>
          <p>{shop.name} · 实时分仓现货、安全库存覆盖天数与补货入库闭环</p>
        </div>
        <div className="period">
          <Button asChild variant="outline" className="min-h-8 h-8 px-3 text-xs">
            <Link to={`${scope}/approvals/new`}>
              <ClipboardCheck size={14} aria-hidden /> 发起补货提案
            </Link>
          </Button>
          {onInvestigate && (
            <Button
              variant="accent"
              className="min-h-8 h-8 px-3 text-xs"
              onClick={() => onInvestigate('哪些 SKU 即将缺货？')}
            >
              <XuryBot size={17} />
              排查缺货与补货优先级
            </Button>
          )}
        </div>
      </header>

      <QueryErrorNotice queries={[inventory, ledger, tasks, approvals]} />

      <div className="crystal-summary-strip mb-0">
        <KpiCard
          label="全仓可售 / 现货总量"
          value={`${totalAvailable.toLocaleString('zh-CN')} 件`}
          pill={`预占 ${totalReserved} 件`}
          tone="indigo"
          sub={`物理现货总计 ${totalOnHand.toLocaleString('zh-CN')} 件 · 覆盖 ${invRows.length} 个在管 SKU`}
        />
        <KpiCard
          label="缺货风险 SKU"
          value={`${riskySkus.length} 项预警`}
          pill={missingDataSkus.length ? `${missingDataSkus.length} 项待补` : '日销完整'}
          tone={riskySkus.length > 0 ? 'rose' : 'emerald'}
          sub={
            riskySkus[0]
              ? `最紧急：${String(riskySkus[0].name)}（可售 ${inventoryAvailable(riskySkus[0])} 件 / 仅够 ${(inventoryAvailable(riskySkus[0]) / Math.max(1, Number(riskySkus[0].dailySales))).toFixed(1)} 天）`
              : '全部 SKU 可售天数均高于 7 天采购提前期'
          }
        />
        <KpiCard
          label="分仓可售分布"
          value={
            whA && whB
              ? `${whA[1]} / ${whB[1]}`
              : whA
                ? `${whA[1]} 件`
                : '—'
          }
          pill={
            whA && whB
              ? `${whA[0].replace(/仓$/, '')} · ${whB[0].replace(/仓$/, '')}`
              : (whA?.[0] ?? '暂无仓库')
          }
          tone="emerald"
          sub={
            topWarehouses.length
              ? topWarehouses
                  .slice(0, 2)
                  .map(([name, qty]) => `${name} ${qty} 件 (${totalAvailable ? Math.round((qty / totalAvailable) * 100) : 0}%)`)
                  .join(' · ')
              : '暂无分仓库存数据'
          }
        />
        <KpiCard
          label="收货与补货提案"
          value={`${pendingInbound.length} 单待收`}
          pill={`${pendingRestockApprovals.length} 单待批`}
          tone="amber"
          sub="审批通过并执行后，可在此直接确认采购收货入库"
        />
      </div>

      <div className="overview-body">
        <section className="trend-panel" aria-label="低水位SKU可售与预占堆叠图">
          <header className="flex flex-wrap items-center justify-between gap-3 pb-3">
            <div>
              <h2>重点监控 SKU 可售与预占水位（按库存从低到高）</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                优先展示库存水位最低的 6 个 SKU，悬浮柱体查看每日销量与预计覆盖天数
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                <i className="inline-block size-2.5 rounded-sm bg-[#6366f1]" aria-hidden /> 可售现货
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                <i className="inline-block size-2.5 rounded-sm bg-[#f59e0b]" aria-hidden /> 订单预占
              </span>
            </div>
          </header>
          <figure className="relative h-[268px] min-w-0" aria-label="SKU库存水位柱状图">
            {sortedForChart.length ? (
              <Suspense fallback={<p className="grid h-full place-items-center text-sm text-muted-foreground">正在绘制库存水位…</p>}>
                <InventorySkuChart items={sortedForChart} dark={dark} />
              </Suspense>
            ) : (
              <p className="grid h-full place-items-center text-sm text-muted-foreground">暂无库存记录</p>
            )}
          </figure>
        </section>

        <aside className="signals-stack" aria-label="紧急补货与库存流水">
          <section className="side-card">
            <div className="side-card-head">
              <h2>补货建议与收货待办</h2>
              <small>7 天采购期基准</small>
            </div>
            <div className="grid gap-2.5">
              {riskySkus.map((item) => {
                const avail = inventoryAvailable(item);
                const daily = Number(item.dailySales ?? 0);
                const lead = Number(item.leadDays ?? 7);
                const cover = daily > 0 ? (avail / daily).toFixed(1) : '—';
                const suggest = Math.max(0, Math.ceil(daily * (lead + 2) - avail));
                return (
                  <Link
                    key={item.id}
                    to={`${scope}/inventory/${item.id}`}
                    className="rounded-xl border border-rose-500/30 bg-rose-500/[0.06] p-3 text-xs transition hover:border-rose-500/50"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
                        <AlertTriangle size={13} className="text-negative" aria-hidden />
                        {String(item.name)} ({String(item.skuId)})
                      </span>
                      <span className="crystal-tag" data-tone="rose">仅够 {cover} 天</span>
                    </div>
                    <p className="mt-1.5 text-muted-foreground">
                      {String(item.warehouse)} · 可售 {avail} 件 / 日销 {daily} 件 · 建议补货{' '}
                      <strong className="text-foreground">+{suggest} 件</strong>
                    </p>
                  </Link>
                );
              })}

              {restockApprovals.slice(0, 2).map((ap) => (
                <Link
                  key={ap.id}
                  to={`${scope}/approvals/${ap.id}`}
                  className="flex items-center justify-between gap-2 rounded-xl border border-border/70 bg-muted/35 px-3 py-2.5 text-xs transition hover:border-emphasis/40"
                >
                  <div>
                    <div className="font-semibold text-foreground">{String(ap.name)} (+{String(ap.after)} 件)</div>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">{ap.id} · 补货提案跟踪</p>
                  </div>
                  <span className="crystal-tag" data-tone={ap.status === '待审批' ? 'amber' : 'emerald'}>
                    {String(ap.status)}
                  </span>
                </Link>
              ))}

              {ledgerRows.slice(0, 2).map((lg) => (
                <div
                  key={lg.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-border/60 bg-card/50 px-3 py-2 text-xs"
                >
                  <span className="text-muted-foreground">
                    流水 <strong className="text-foreground">{String(lg.name)}</strong> ({String(lg.inventoryId)})
                  </span>
                  <strong className="tabular-nums">{Number(lg.delta) > 0 ? `+${lg.delta}` : String(lg.delta)} 件</strong>
                </div>
              ))}
            </div>
            <div className="mt-3 flex gap-2">
              <Button asChild variant="outline" className="min-h-8 h-8 flex-1 text-xs">
                <Link to={`${scope}/inventory/purchase-tasks`}>
                  <Warehouse size={13} aria-hidden /> 补货收货单 ({taskRows.length})
                </Link>
              </Button>
              <Button asChild variant="outline" className="min-h-8 h-8 flex-1 text-xs">
                <Link to={`${scope}/inventory/ledger`}>
                  <Boxes size={13} aria-hidden /> 库存流水
                </Link>
              </Button>
            </div>
          </section>
        </aside>
      </div>

      <section className="daily-panel" aria-label="全仓SKU库存健康度明细">
        <header className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Warehouse size={15} className="text-emphasis" aria-hidden />
            全仓 SKU 安全库存与覆盖天数盘点表
          </h2>
          <Link to={`${scope}/inventory`} className="inline-flex items-center gap-1 text-xs font-medium text-emphasis hover:underline">
            打开完整库存列表 <ArrowRight size={12} aria-hidden />
          </Link>
        </header>
        <div className="overflow-x-auto">
          <table className="crystal-table">
            <thead>
              <tr>
                <th>商品名称</th>
                <th>SKU 编码</th>
                <th>所属仓库</th>
                <th>现货 / 预占 / 可售</th>
                <th>日销与预计可售天数</th>
                <th>风险状态</th>
              </tr>
            </thead>
            <tbody>
              {invRows.slice(0, 8).map((row) => {
                const avail = inventoryAvailable(row);
                const daily = Number(row.dailySales ?? 0);
                const lead = Number(row.leadDays ?? 7);
                const coverDays = daily > 0 ? avail / daily : null;
                const pct = coverDays !== null ? Math.min(100, Math.round((coverDays / (lead * 2)) * 100)) : 35;
                return (
                  <tr key={row.id}>
                    <td>
                      <Link to={`${scope}/inventory/${row.id}`} className="font-semibold text-foreground hover:text-emphasis">
                        {String(row.name)}
                      </Link>
                    </td>
                    <td><span className="crystal-code">{String(row.skuId)}</span></td>
                    <td>{String(row.warehouse)}</td>
                    <td className="tabular-nums">
                      {String(row.onHand)} / {String(row.reserved)} / <strong className="text-foreground">{avail}</strong> 件
                    </td>
                    <td>
                      <div className="flex items-center gap-2.5">
                        <div className="h-1.5 w-20 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${pct}%`,
                              background:
                                row.status === '缺货风险' ? '#e11d48' : row.status === '正常' ? '#10b981' : '#94a3b8',
                            }}
                          />
                        </div>
                        <span className="text-xs tabular-nums text-muted-foreground">
                          {coverDays !== null ? `${coverDays.toFixed(1)} 天 (${daily}/日)` : '待补日销'}
                        </span>
                      </div>
                    </td>
                    <td>
                      <span
                        className="crystal-tag"
                        data-tone={row.status === '缺货风险' ? 'rose' : row.status === '正常' ? 'emerald' : 'amber'}
                      >
                        {String(row.status)}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
