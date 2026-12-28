import { useQuery } from '@tanstack/react-query';
import { ArrowDownRight, ArrowRight, ArrowUpRight, Bot, Minus } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { getJson, type SalesOverview, type Shop } from '../api/client';
import { canRead, type DemoRole } from '../api/commerce';
import { allRecords } from '../api/pages';
import { Button } from '../design/ui/button';
import { Picker, periods } from '../design/ui/select';
import { GlassTip } from '../design/ui/tooltip';
import { amount } from './metric-strip';
import './overview.css';
import './analytics.css';

const SalesComboChart = lazy(() => import('./analytics-charts').then((m) => ({ default: m.SalesComboChart })));
const ProfitWaterfallChart = lazy(() => import('./analytics-charts').then((m) => ({ default: m.ProfitWaterfallChart })));
const ProfitDailyChart = lazy(() => import('./analytics-charts').then((m) => ({ default: m.ProfitDailyChart })));

function DeltaBadge({ cur, prev, unit = 'CNY' }: { cur: number; prev: number; unit?: 'CNY' | 'percent' }) {
  const diff = cur - prev;
  const tone = diff > 0 ? 'positive' : diff < 0 ? 'negative' : 'neutral';
  const Icon = diff > 0 ? ArrowUpRight : diff < 0 ? ArrowDownRight : Minus;
  const text =
    unit === 'percent'
      ? Math.abs(diff).toFixed(1) + ' pp'
      : prev
        ? Math.abs((diff / prev) * 100).toFixed(1) + '%'
        : '—';
  return (
    <span className="delta-pill" data-tone={tone}>
      <Icon size={11} aria-hidden />
      {text}
    </span>
  );
}

function useSalesData(shopId: string) {
  const [params, setParams] = useSearchParams();
  const range: 'week' | 'fortnight' = params.get('window') === 'fortnight' ? 'fortnight' : 'week';
  const query = useQuery({
    queryKey: ['sales', shopId, range, false, 'analytics'],
    queryFn: ({ signal }) => getJson<SalesOverview>(`/api/v1/shops/${shopId}/metrics/sales?window=${range}`, signal),
  });
  const setRange = (value: string) => {
    const next = new URLSearchParams(params);
    next.set('window', value);
    setParams(next);
  };
  return { range, setRange, query };
}

function pairOf(data: SalesOverview, id: string): [number, number] {
  const m = data.metrics.find((item) => item.id === id);
  return [Number(m?.current ?? 0), Number(m?.previous ?? 0)];
}

export function SalesAnalysis({
  shop,
  dark,
  role,
  onInvestigate,
}: {
  shop: Shop;
  dark: boolean;
  role: DemoRole;
  onInvestigate?: (prompt: string) => void;
}) {
  const { range, setRange, query } = useSalesData(shop.id);
  const scope = '/shops/' + shop.id;
  const ordersQuery = useQuery({
    queryKey: ['business', shop.id, 'orders', 'analytics-top'],
    enabled: canRead(role, 'orders'),
    queryFn: ({ signal }) => allRecords(shop.id, 'orders', signal),
  });

  const data = query.data;
  const topProducts = (() => {
    const map = new Map<string, { name: string; revenue: number; orders: number; qty: number }>();
    for (const order of ordersQuery.data ?? []) {
      if (order.status === '已取消') continue;
      const name = String(order.name || order.skuId || '未命名商品');
      const cur = map.get(name) ?? { name, revenue: 0, orders: 0, qty: 0 };
      cur.revenue += Math.max(0, Number(order.amount ?? 0) - Number(order.refunded ?? 0));
      cur.orders += 1;
      cur.qty += Number(order.quantity ?? 0);
      map.set(name, cur);
    }
    return [...map.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 5);
  })();
  const maxProductRev = Math.max(1, ...topProducts.map((p) => p.revenue));

  return (
    <div className="analytics-page">
      <header className="overview-head">
        <div>
          <h1>销售分析</h1>
          <p>
            拆解 GMV、净销售收入与折让差异
            {data && ` · 截至 ${new Date(data.asOf).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', dateStyle: 'medium', timeStyle: 'short' })}`}
          </p>
        </div>
        <div className="period">
          <Picker variant="period" label="统计区间" value={range} options={periods} onChange={setRange} />
          {data && <span className="period-compare">对比 {data.comparisonLabel}</span>}
          {onInvestigate && (
            <Button
              variant="accent"
              className="min-h-8 h-8 px-3 text-xs"
              onClick={() => onInvestigate(`分析最近 ${range === 'fortnight' ? 14 : 7} 天的销售收入与利润变化`)}
            >
              <Bot size={14} aria-hidden />
              问经营助手
            </Button>
          )}
        </div>
      </header>

      {query.isPending && <p role="status" className="analytics-card p-6 text-sm text-muted-foreground">正在加载销售分析…</p>}
      {query.isError && (
        <div className="analytics-card p-6">
          <p role="alert" className="mb-3 text-sm">{query.error.message}</p>
          <Button onClick={() => void query.refetch()}>重新加载</Button>
        </div>
      )}
      {data && !data.metrics.length && <p className="analytics-card p-6 text-sm text-muted-foreground">该店铺在所选区间没有销售数据。</p>}

      {data && data.metrics.length > 0 && (() => {
        const gmv = pairOf(data, 'gmv');
        const rev = pairOf(data, 'revenue');
        const gross = pairOf(data, 'gross');
        const disc: [number, number] = [gmv[0] - rev[0], gmv[1] - rev[1]];
        const realizeRate = gmv[0] > 0 ? (rev[0] / gmv[0]) * 100 : 0;
        const discRate = gmv[0] > 0 ? (disc[0] / gmv[0]) * 100 : 0;
        const maxFunnel = Math.max(1, gmv[0], rev[0], gross[0]);

        return (
          <>
            <div className="analytics-kpis">
              <div className="analytics-kpi">
                <span className="analytics-kpi-label">GMV（原价成交额）</span>
                <div className="analytics-kpi-val">
                  <strong>{amount(gmv[0], 'CNY')}</strong>
                  <DeltaBadge cur={gmv[0]} prev={gmv[1]} />
                </div>
                <small>上期 {amount(gmv[1], 'CNY')}</small>
              </div>
              <div className="analytics-kpi">
                <span className="analytics-kpi-label">净销售收入</span>
                <div className="analytics-kpi-val">
                  <strong>{amount(rev[0], 'CNY')}</strong>
                  <DeltaBadge cur={rev[0]} prev={rev[1]} />
                </div>
                <small>成交转化留存 {realizeRate.toFixed(1)}% · 上期 {amount(rev[1], 'CNY')}</small>
              </div>
              <div className="analytics-kpi">
                <span className="analytics-kpi-label">折让与退款差额</span>
                <div className="analytics-kpi-val">
                  <strong>{amount(disc[0], 'CNY')}</strong>
                  <DeltaBadge cur={disc[0]} prev={disc[1]} />
                </div>
                <small>占 GMV {discRate.toFixed(1)}% · 含折扣与已退款</small>
              </div>
            </div>

            <div className="analytics-grid-main">
              <section className="analytics-card" aria-label="GMV 与净销售收入对比">
                <div className="analytics-card-head">
                  <div>
                    <h2>GMV 与净销售收入对比</h2>
                    <p>{data.currentLabel} · 立体双柱 + 毛利率波浪</p>
                  </div>
                  <div className="analytics-legend">
                    <span><i className="analytics-swatch" style={{ background: '#60a5fa' }} />GMV</span>
                    <span><i className="analytics-swatch" style={{ background: '#4f46e5' }} />净销售收入</span>
                    <span><i className="analytics-swatch-line" style={{ background: '#10b981' }} />毛利率</span>
                  </div>
                </div>
                <div className="analytics-chart-box">
                  <Suspense fallback={<p role="status" className="grid h-full place-items-center text-xs text-muted-foreground">正在绘制图表…</p>}>
                    <SalesComboChart days={data.daily.current} dark={dark} />
                  </Suspense>
                </div>
              </section>

              <aside className="analytics-card flex flex-col" aria-label="销售构成">
                <div className="analytics-card-head">
                  <div>
                    <h2>销售构成</h2>
                    <p>从原价到毛利转化漏斗</p>
                  </div>
                </div>
                <div className="funnel-list flex-1">
                  {([
                    ['GMV', gmv, 'blue', '成功支付商品原价'],
                    ['净销售收入', rev, 'indigo', `留存 ${realizeRate.toFixed(1)}%`],
                    ['毛利', gross, 'emerald', `毛利率 ${rev[0] > 0 ? ((gross[0] / rev[0]) * 100).toFixed(1) : '0.0'}%`],
                  ] as const).map(([label, [now, prev], tone, note]) => (
                    <GlassTip
                      key={label}
                      side="left"
                      content={
                        <div>
                          <div className="glass-tip-head"><span>{label}</span><DeltaBadge cur={now} prev={prev} /></div>
                          <div className="glass-tip-row"><span>本期</span><strong>{amount(now, 'CNY')}</strong></div>
                          <div className="glass-tip-row"><span>上期</span><strong>{amount(prev, 'CNY')}</strong></div>
                        </div>
                      }
                    >
                      <div className="funnel-item" tabIndex={0}>
                        <div className="funnel-item-top">
                          <span>{label}</span>
                          <strong>{amount(now, 'CNY')}</strong>
                        </div>
                        <div className="funnel-track">
                          <div className="funnel-fill" data-tone={tone} style={{ width: `${Math.max(4, (now / maxFunnel) * 100)}%` }} />
                        </div>
                        <small>{note} · 上期 {amount(prev, 'CNY')}</small>
                      </div>
                    </GlassTip>
                  ))}
                </div>
                <div className="analytics-foot-link">
                  <span>需核对折扣与退款明细</span>
                  <Link to={`${scope}/analytics/profit?window=${range}`}>
                    查看利润构成 <ArrowRight size={13} aria-hidden />
                  </Link>
                </div>
              </aside>
            </div>

            <div className="analytics-grid-half">
              <section className="analytics-card" aria-label="订单商品贡献排行">
                <div className="analytics-card-head">
                  <div>
                    <h2>当前订单商品贡献</h2>
                    <p>基于订单台账实收净额汇总（非历史样本区间）</p>
                  </div>
                  <Link className="text-xs font-medium text-emphasis hover:underline" to={`${scope}/orders`}>
                    查看订单
                  </Link>
                </div>
                {topProducts.length === 0 ? (
                  <p className="px-4 pb-6 pt-2 text-xs text-muted-foreground">暂无有效订单数据。</p>
                ) : (
                  <div className="funnel-list">
                    {topProducts.map((item) => (
                      <GlassTip
                        key={item.name}
                        side="top"
                        content={
                          <div>
                            <div className="glass-tip-head"><span>{item.name}</span></div>
                            <div className="glass-tip-row"><span>实收净额</span><strong>{amount(item.revenue, 'CNY')}</strong></div>
                            <div className="glass-tip-row"><span>订单数</span><strong>{item.orders} 笔</strong></div>
                            <div className="glass-tip-row"><span>销售件数</span><strong>{item.qty} 件</strong></div>
                          </div>
                        }
                      >
                        <div className="funnel-item" tabIndex={0}>
                          <div className="funnel-item-top">
                            <span className="truncate">{item.name}</span>
                            <strong>{amount(item.revenue, 'CNY')}</strong>
                          </div>
                          <div className="funnel-track">
                            <div className="funnel-fill" data-tone="indigo" style={{ width: `${Math.max(4, (item.revenue / maxProductRev) * 100)}%` }} />
                          </div>
                          <small>{item.orders} 笔订单 · {item.qty} 件</small>
                        </div>
                      </GlassTip>
                    ))}
                  </div>
                )}
              </section>

              <section className="analytics-card" aria-label="逐日成交结构">
                <div className="analytics-card-head">
                  <div>
                    <h2>逐日成交结构</h2>
                    <p>{data.currentLabel} · 金额单位 CNY</p>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full whitespace-nowrap text-left text-[12.5px] tabular-nums">
                    <thead className="border-y border-border bg-muted/60 text-[11.5px] text-muted-foreground">
                      <tr>
                        <th className="px-4 py-2 font-medium">日期</th>
                        <th className="px-3 py-2 text-right font-medium">GMV</th>
                        <th className="px-3 py-2 text-right font-medium">净收入</th>
                        <th className="px-3 py-2 text-right font-medium">差额</th>
                        <th className="px-4 py-2 text-right font-medium">毛利率</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...data.daily.current].reverse().map((day) => {
                        const g = Number(day.gmv);
                        const r = Number(day.revenue);
                        const gr = Number(day.gross);
                        return (
                          <tr key={day.date} className="border-b border-border last:border-0 hover:bg-muted/60">
                            <td className="px-4 py-2 font-medium">{day.date.slice(5)}</td>
                            <td className="px-3 py-2 text-right text-muted-foreground">{amount(g, 'CNY')}</td>
                            <td className="px-3 py-2 text-right font-semibold">{amount(r, 'CNY')}</td>
                            <td className="px-3 py-2 text-right text-muted-foreground">{amount(g - r, 'CNY')}</td>
                            <td className="px-4 py-2 text-right text-positive font-medium">
                              {r > 0 ? ((gr / r) * 100).toFixed(1) + '%' : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          </>
        );
      })()}
    </div>
  );
}

export function ProfitAnalysis({
  shop,
  dark,
  onInvestigate,
}: {
  shop: Shop;
  dark: boolean;
  onInvestigate?: (prompt: string) => void;
}) {
  const { range, setRange, query } = useSalesData(shop.id);
  const scope = '/shops/' + shop.id;
  const data = query.data;

  return (
    <div className="analytics-page">
      <header className="overview-head">
        <div>
          <h1>利润分析</h1>
          <p>
            诊断毛利、直接运营成本与经营贡献利润桥接
            {data && ` · 截至 ${new Date(data.asOf).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', dateStyle: 'medium', timeStyle: 'short' })}`}
          </p>
        </div>
        <div className="period">
          <Picker variant="period" label="统计区间" value={range} options={periods} onChange={setRange} />
          {data && <span className="period-compare">对比 {data.comparisonLabel}</span>}
          {onInvestigate && (
            <Button
              variant="accent"
              className="min-h-8 h-8 px-3 text-xs"
              onClick={() => onInvestigate(`最近 ${range === 'fortnight' ? 14 : 7} 天利润为什么下降？`)}
            >
              <Bot size={14} aria-hidden />
              调查利润变化
            </Button>
          )}
        </div>
      </header>

      {query.isPending && <p role="status" className="analytics-card p-6 text-sm text-muted-foreground">正在加载利润分析…</p>}
      {query.isError && (
        <div className="analytics-card p-6">
          <p role="alert" className="mb-3 text-sm">{query.error.message}</p>
          <Button onClick={() => void query.refetch()}>重新加载</Button>
        </div>
      )}
      {data && !data.metrics.length && <p className="analytics-card p-6 text-sm text-muted-foreground">该店铺在所选区间没有利润数据。</p>}

      {data && data.metrics.length > 0 && (() => {
        const rev = pairOf(data, 'revenue');
        const gross = pairOf(data, 'gross');
        const profit = pairOf(data, 'profit');
        const rate = pairOf(data, 'rate');
        const opex: [number, number] = [gross[0] - profit[0], gross[1] - profit[1]];
        const revDelta = rev[0] - rev[1];
        const costImpact = -(rev[0] - gross[0] - (rev[1] - gross[1]));
        const opexImpact = -(opex[0] - opex[1]);
        const maxComp = Math.max(1, gross[0], opex[0], profit[0]);

        return (
          <>
            <section className="analytics-card" aria-label="两期利润桥接">
              <div className="analytics-card-head">
                <div>
                  <h2>两期利润桥接瀑布图</h2>
                  <p>{data.comparisonLabel} → {data.currentLabel} · 正向增加绿色，负向侵蚀玫红/琥珀</p>
                </div>
                <span className="delta-pill" data-tone={profit[0] - profit[1] >= 0 ? 'positive' : 'negative'}>
                  合计 {profit[0] - profit[1] >= 0 ? '+' : '−'}{amount(Math.abs(profit[0] - profit[1]), 'CNY')}
                </span>
              </div>
              <div className="analytics-chart-box tall">
                <Suspense fallback={<p role="status" className="grid h-full place-items-center text-xs text-muted-foreground">正在绘制瀑布桥图…</p>}>
                  <ProfitWaterfallChart
                    prevProfit={profit[1]}
                    revDelta={revDelta}
                    costImpact={costImpact}
                    opexImpact={opexImpact}
                    curProfit={profit[0]}
                    dark={dark}
                  />
                </Suspense>
              </div>
            </section>

            <div className="analytics-grid-main">
              <section className="analytics-card" aria-label="逐日毛利与贡献利润">
                <div className="analytics-card-head">
                  <div>
                    <h2>逐日毛利与贡献利润</h2>
                    <p>立体双柱对比 + 贡献利润率波浪线</p>
                  </div>
                  <div className="analytics-legend">
                    <span><i className="analytics-swatch" style={{ background: '#10b981' }} />毛利</span>
                    <span><i className="analytics-swatch" style={{ background: '#4f46e5' }} />贡献利润</span>
                    <span><i className="analytics-swatch-line" style={{ background: '#e11d48' }} />利润率</span>
                  </div>
                </div>
                <div className="analytics-chart-box">
                  <Suspense fallback={<p role="status" className="grid h-full place-items-center text-xs text-muted-foreground">正在绘制图表…</p>}>
                    <ProfitDailyChart days={data.daily.current} dark={dark} />
                  </Suspense>
                </div>
              </section>

              <aside className="analytics-card flex flex-col" aria-label="利润构成">
                <div className="analytics-card-head">
                  <div>
                    <h2>利润构成</h2>
                    <p>广告及其他直接运营成本由毛利减去贡献利润推算</p>
                  </div>
                </div>
                <div className="funnel-list flex-1">
                  {([
                    ['毛利', gross, 'emerald'],
                    ['广告及其他直接运营成本', opex, 'rose'],
                    ['经营贡献利润', profit, 'indigo'],
                  ] as const).map(([label, [now, prev], tone]) => (
                    <GlassTip
                      key={label}
                      side="left"
                      content={
                        <div>
                          <div className="glass-tip-head"><span>{label}</span><DeltaBadge cur={now} prev={prev} /></div>
                          <div className="glass-tip-row"><span>本期</span><strong>{amount(now, 'CNY')}</strong></div>
                          <div className="glass-tip-row"><span>上期</span><strong>{amount(prev, 'CNY')}</strong></div>
                        </div>
                      }
                    >
                      <div className="funnel-item" tabIndex={0}>
                        <div className="funnel-item-top">
                          <span>{label}</span>
                          <strong>{amount(now, 'CNY')}</strong>
                        </div>
                        <div className="funnel-track">
                          <div className="funnel-fill" data-tone={tone} style={{ width: `${Math.max(4, (now / maxComp) * 100)}%` }} />
                        </div>
                        <small>上期 {amount(prev, 'CNY')}</small>
                      </div>
                    </GlassTip>
                  ))}
                  <div className="mt-1 flex items-center justify-between border-t border-border pt-2.5 text-xs">
                    <span className="text-muted-foreground">贡献利润率</span>
                    <span className="inline-flex items-center gap-2 font-semibold">
                      {rate[0].toFixed(1)}%
                      <DeltaBadge cur={rate[0]} prev={rate[1]} unit="percent" />
                    </span>
                  </div>
                </div>
                <div className="analytics-foot-link">
                  <span>需核对费用与广告消耗</span>
                  {onInvestigate ? (
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 font-semibold text-emphasis hover:underline"
                      onClick={() => onInvestigate(`最近 ${range === 'fortnight' ? 14 : 7} 天利润为什么下降？`)}
                    >
                      调查利润变化 <ArrowRight size={13} aria-hidden />
                    </button>
                  ) : (
                    <Link to={`${scope}/agent?scenario=profit&window=${range}`}>
                      调查利润变化 <ArrowRight size={13} aria-hidden />
                    </Link>
                  )}
                </div>
              </aside>
            </div>

            <section className="analytics-card" aria-label="逐日利润对账表">
              <div className="analytics-card-head">
                <div>
                  <h2>逐日利润对账表</h2>
                  <p>{data.currentLabel} · 贡献利润 = 毛利 − 广告及其他直接运营成本</p>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full whitespace-nowrap text-left text-[12.5px] tabular-nums">
                  <thead className="border-y border-border bg-muted/60 text-[11.5px] text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2 font-medium">日期</th>
                      <th className="px-3 py-2 text-right font-medium">净销售收入</th>
                      <th className="px-3 py-2 text-right font-medium">毛利</th>
                      <th className="px-3 py-2 text-right font-medium">直接运营成本</th>
                      <th className="px-3 py-2 text-right font-medium">经营贡献利润</th>
                      <th className="px-4 py-2 text-right font-medium">贡献利润率</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...data.daily.current].reverse().map((day) => {
                      const r = Number(day.revenue);
                      const gr = Number(day.gross);
                      const p = Number(day.profit);
                      return (
                        <tr key={day.date} className="border-b border-border last:border-0 hover:bg-muted/60">
                          <td className="px-4 py-2 font-medium">{day.date}</td>
                          <td className="px-3 py-2 text-right text-muted-foreground">{amount(r, 'CNY')}</td>
                          <td className="px-3 py-2 text-right text-positive font-medium">{amount(gr, 'CNY')}</td>
                          <td className="px-3 py-2 text-right text-muted-foreground">{amount(gr - p, 'CNY')}</td>
                          <td className="px-3 py-2 text-right font-semibold">{amount(p, 'CNY')}</td>
                          <td className="px-4 py-2 text-right font-medium">
                            {r > 0 ? ((p / r) * 100).toFixed(1) + '%' : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        );
      })()}
    </div>
  );
}
