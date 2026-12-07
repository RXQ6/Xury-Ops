import { useQuery } from '@tanstack/react-query';
import { ArrowDownRight, ArrowRight, ArrowUpRight, CalendarDays, ChevronRight, CircleAlert, TableProperties } from 'lucide-react';
import { lazy, Suspense, useCallback, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { getJson, type SalesMetric, type SalesOverview, type Shop } from '../api/client';
import { Button } from '../design/ui/button';
import { dayValue } from './sales-values';

const SalesTrend = lazy(() => import('./sales-trend'));

function format(amount: string, unit: SalesMetric['unit']) {
  if (unit === 'percent') return amount + '%';
  return '¥' + Number(amount).toLocaleString('zh-CN', { maximumFractionDigits: 2 });
}

function formatDay(value: number | null, unit: SalesMetric['unit']) {
  return value === null ? '—' : format(String(value), unit);
}

function change(metric: SalesMetric) {
  const before = Number(metric.previous);
  const delta = Number(metric.current) - before;
  if (metric.unit === 'percent') return delta.toFixed(1) + ' 个百分点';
  return before === 0 ? '无可比基数' : (delta >= 0 ? '+' : '') + (delta / before * 100).toFixed(1) + '%';
}

export function Overview({ shop, dark, initialMetric = 'profit', title = '经营概览' }: { shop: Shop; dark: boolean; initialMetric?:string; title?:string }) {
  const [params, setParams] = useSearchParams();
  const range = params.get('window') === 'fortnight' ? 'fortnight' : 'week';
  const unavailable = params.get('scenario') === 'unavailable';
  const scope = '/shops/' + shop.id;
  const [selected, setSelected] = useState(initialMetric);
  const [selectedDay, setSelectedDay] = useState('');
  const selectDay = useCallback((date: string) => setSelectedDay(date), []);
  const query = useQuery({
    queryKey: ['sales', shop.id, range, unavailable],
    queryFn: ({ signal }) => getJson<SalesOverview>('/api/v1' + scope + '/metrics/sales?window=' + range + (unavailable ? '&scenario=unavailable' : ''), signal),
  });
  const overview = query.data;
  const metric = overview?.metrics.find(item => item.id === selected);
  const isProfitDemo = shop.id === 'flagship' && range === 'week';
  const visibleDay = overview?.daily.current.some(day => day.date === selectedDay) ? selectedDay : '';

  return (
    <>
      <div className="mb-5 space-y-3">
        <h1 className="text-[23px] font-semibold tracking-tight">{title}</h1>
        <div className="flex flex-wrap items-center gap-2">
        <label className="flex min-h-8 items-center gap-2 rounded-md border border-border bg-card px-2.5 text-[13px] shadow-xs">
          <CalendarDays size={15} aria-hidden className="text-muted-foreground" /><span className="sr-only">统计区间</span>
          <select value={range} className="bg-card text-foreground" onChange={event => setParams({ window: event.target.value })}>
            <option value="week">最近 7 天</option><option value="fortnight">最近 14 天</option>
          </select>
        </label>
        {overview && <span className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-border bg-card px-2.5 text-xs tabular-nums"><span className="text-muted-foreground">对比</span>{overview.comparisonLabel}</span>}
        <span className="inline-flex min-h-8 items-center rounded-md border border-border bg-card px-2.5 text-xs text-muted-foreground">CNY</span>
        </div>
      </div>
      {query.isPending && <p role="status" className="rounded-lg border border-border bg-card p-6">正在加载经营指标…</p>}
      {query.isError && <div className="rounded-lg border border-border bg-card p-6"><p role="alert" className="mb-3">{query.error.message}</p><Button onClick={() => void query.refetch()}>重新加载</Button></div>}
      {overview && !overview.metrics.length && <p className="rounded-lg border border-border bg-card p-6">该店铺在所选区间没有经营数据。</p>}
      {overview && metric && (
        <div className="grid min-w-0 gap-4">
          {isProfitDemo && <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3.5" aria-label="经营变化">
            <div className="flex min-w-0 items-start gap-3">
              <span className="grid size-8 shrink-0 place-items-center rounded-md bg-muted"><CircleAlert size={17} className="text-negative" aria-hidden /></span>
              <div><h2 className="text-sm font-semibold">收入增加，利润下降</h2><p className="mt-0.5 text-[13px] leading-5 text-muted-foreground">净销售收入增加 ¥20,000，经营贡献利润减少 ¥5,000。</p></div>
            </div>
            <Button asChild variant="outline"><Link to={scope + '/agent?scenario=profit'}>调查利润变化<ArrowRight size={15} aria-hidden /></Link></Button>
          </section>}
          <div className="grid gap-2 sm:grid-cols-3 xl:grid-cols-5">
            {overview.metrics.map(item => {
              const isUp = Number(item.current) >= Number(item.previous);
              const Direction = isUp ? ArrowUpRight : ArrowDownRight;
              return <button key={item.id} type="button" aria-pressed={item.id === selected} onClick={() => setSelected(item.id)}
                className={'grid min-w-0 gap-1.5 rounded-lg border bg-card px-4 py-3 text-left transition-colors hover:bg-muted ' + (item.id === selected ? 'border-emphasis' : 'border-border')}>
                <span className="flex items-center justify-between gap-2 text-[13px] text-muted-foreground">{item.label}<ChevronRight size={14} aria-hidden /></span>
                <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5"><strong className="text-[22px] font-semibold tracking-tight tabular-nums">{format(item.current, item.unit)}</strong>
                  <span className={'inline-flex items-center gap-0.5 text-xs tabular-nums ' + (isUp ? 'text-positive' : 'text-negative')}><Direction size={13} aria-hidden />{change(item)}</span></span>
              </button>;
            })}
          </div>
          {overview.operations && <section className="grid divide-y divide-border rounded-lg border border-border bg-card sm:grid-cols-3 sm:divide-x sm:divide-y-0" aria-label="运营信号">
            <Link to={scope+'/inventory/risks'} className="flex items-center justify-between gap-2 px-4 py-2.5 text-[13px] hover:bg-muted"><span className="text-muted-foreground">库存风险 · 当前</span><strong>{overview.operations.stockRisks} 项</strong></Link>
            {overview.operations.pendingOrders!==null && <Link to={scope+'/orders?status='+encodeURIComponent('待支付')} className="flex items-center justify-between gap-2 px-4 py-2.5 text-[13px] hover:bg-muted"><span className="text-muted-foreground">待支付订单 · 当前</span><strong>{overview.operations.pendingOrders} 笔</strong></Link>}
            {overview.operations.roas!==null && <Link to={scope+'/analytics/ads'} className="flex items-center justify-between gap-2 px-4 py-2.5 text-[13px] hover:bg-muted"><span className="text-muted-foreground">广告 ROAS · 本期</span><strong>{overview.operations.roas}</strong></Link>}
          </section>}
          <section aria-labelledby="performance" className="min-w-0 overflow-hidden rounded-lg border border-border bg-card">
            <header className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4">
              <div><h2 id="performance" className="text-sm font-semibold">{metric.label}趋势</h2><p className="mt-1 text-xs text-muted-foreground">{overview.currentLabel} 对比 {overview.comparisonLabel}</p></div>
              <div className="flex items-center gap-3 text-xs text-muted-foreground"><span><i aria-hidden className="mr-1.5 inline-block h-0.5 w-4 align-middle bg-[var(--trend)]" />本期</span><span><i aria-hidden className="mr-1.5 inline-block w-4 border-t-2 border-dashed border-comparison align-middle" />对比期</span></div>
            </header>
            <figure className="min-w-0 px-2 pt-2" aria-label={metric.label + '两期对比'}>
              <Suspense fallback={<p role="status" className="grid h-[244px] place-items-center text-sm text-muted-foreground">正在绘制趋势…</p>}>
                <SalesTrend {...overview.daily} metric={metric} dark={dark} onDay={selectDay} />
              </Suspense>
            </figure>
            <div className="border-t border-border px-4 py-2.5 text-xs text-muted-foreground">区间内逐日对齐 · 数据截至 {new Date(overview.asOf).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })}</div>
          </section>
          <section className="min-w-0 rounded-lg border border-border bg-card" aria-labelledby="daily">
            <header className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <h2 id="daily" className="flex items-center gap-2 text-sm font-semibold"><TableProperties size={15} className="text-muted-foreground" aria-hidden />逐日明细</h2>
              <div className="flex items-center gap-2 text-xs"><label htmlFor="selected-date" className="text-muted-foreground">查看日期</label>
                <select id="selected-date" className="rounded-md border border-border bg-card px-2 py-1.5" value={visibleDay} onChange={event => setSelectedDay(event.target.value)}>
                  <option value="">全部日期</option>{overview.daily.current.map(day => <option key={day.date}>{day.date}</option>)}
                </select></div>
            </header>
            <div className="overflow-x-auto">
              <table className="w-full whitespace-nowrap text-left text-[13px] tabular-nums">
                <thead className="border-y border-border bg-muted text-xs text-muted-foreground"><tr><th className="px-4 py-2 font-medium">本期日期</th><th className="px-4 py-2 text-right font-medium">本期{metric.label}</th><th className="px-4 py-2 font-medium">对比期日期</th><th className="px-4 py-2 text-right font-medium">对比期{metric.label}</th></tr></thead>
                <tbody>{overview.daily.current.map((day, index) => ({ day, comparison: overview.daily.previous[index] })).filter(({ day }) => !visibleDay || day.date === visibleDay).reverse().map(({ day, comparison }) => (
                  <tr key={day.date} className="border-b border-border last:border-0 hover:bg-muted"><td className="px-4 py-2">{day.date}</td><td className="px-4 py-2 text-right font-medium">{formatDay(dayValue(day, metric), metric.unit)}</td><td className="px-4 py-2 text-muted-foreground">{comparison.date}</td><td className="px-4 py-2 text-right">{formatDay(dayValue(comparison, metric), metric.unit)}</td></tr>
                ))}</tbody>
              </table>
            </div>
            <details className="border-t border-border px-4 py-3 text-xs text-muted-foreground">
              <summary className="cursor-pointer font-medium text-foreground">查看指标口径</summary>
              <p className="mt-2">经营贡献利润 = 毛利 − 广告费 − 已记录的其他直接运营成本。贡献利润率 = 经营贡献利润 ÷ 净销售收入。</p>
            </details>
          </section>
        </div>
      )}
    </>
  );
}
