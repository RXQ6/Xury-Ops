import { useQuery } from '@tanstack/react-query';
import { CalendarDays, TableProperties } from 'lucide-react';
import { lazy, Suspense, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getJson, type SalesOverview, type Shop } from '../api/client';
import { Button } from '../design/ui/button';
import { dayValue } from './sales-values';
import { amount, MetricStrip } from './metric-strip';
import { Breakdown } from './breakdown';
import { Signals } from './signals';
import './overview.css';

const SalesTrend = lazy(() => import('./sales-trend'));

export function Overview({ shop, dark, mode = 'overview' }: { shop: Shop; dark: boolean; mode?:'overview'|'sales'|'profit' }) {
  const initialMetric = mode === 'sales' ? 'revenue' : 'profit';
  const title = { overview:'经营概览', sales:'销售分析', profit:'利润分析' }[mode];
  const [params, setParams] = useSearchParams();
  const range = params.get('window') === 'fortnight' ? 'fortnight' : 'week';
  const unavailable = params.get('scenario') === 'unavailable';
  const scope = '/shops/' + shop.id;

  const selected=params.get('metric')??initialMetric;
  const selectedDay=params.get('day')??'';
  const selectDay=useCallback((day:string)=>{
    setParams(prev=>{
      const next=new URLSearchParams(prev);
      if (day) next.set('day',day);
      else next.delete('day');
      return next;
    });
  },[setParams]);
  const query = useQuery({
    queryKey: ['sales', shop.id, range, unavailable],
    queryFn: ({ signal }) => getJson<SalesOverview>('/api/v1' + scope + '/metrics/sales?window=' + range + (unavailable ? '&scenario=unavailable' : ''), signal),
  });
  const overview = query.data;

  const metric = overview?.metrics.find(item=>item.id===selected) ?? overview?.metrics.find(item=>item.id===initialMetric);
  const visibleDay = overview?.daily.current.some(day=>day.date===selectedDay)?selectedDay:'';
  const display=(n:number|null)=> n===null||!metric?'—':amount(n,metric.unit);
  function difference(a:number|null,b:number|null) {
    if(a===null||b===null||!metric)return '—';
    const value=a-b;
    return <span className={value>0?'text-positive':value<0?'text-negative':''}>
      {value>0?'+':value<0?'−':''}{metric.unit==='percent'?Math.abs(value).toFixed(2)+' 个百分点':amount(Math.abs(value),metric.unit)}
    </span>;
  }
  return <div className="overview">
    <header className="overview-head">
      <div><h1>{title}</h1>
        {overview&&<p>数据截至 {new Date(overview.asOf).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',dateStyle:'medium',timeStyle:'short'})}　·　{shop.currency??'CNY'}</p>}
      </div>
      <div className="period">
        <label><CalendarDays size={15}/><span className="sr-only">统计区间</span>
          <select value={range} onChange={event=>{
            const next=new URLSearchParams(params);
            next.set('window',event.target.value);
            if(event.target.value==='week'&&!overview?.daily.current.slice(-7).some(day=>day.date===selectedDay))next.delete('day');
            setParams(next);
          }}><option value="week">最近 7 天</option><option value="fortnight">最近 14 天</option></select>
        </label>
        {overview&&<span>对比 {overview.comparisonLabel}</span>}
      </div>
    </header>
      {query.isPending && <p role="status" className="rounded-lg border border-border bg-card p-6">正在加载经营指标…</p>}
      {query.isError && <div className="rounded-lg border border-border bg-card p-6"><p role="alert" className="mb-3">{query.error.message}</p><Button onClick={() => void query.refetch()}>重新加载</Button></div>}
      {overview && !overview.metrics.length && <p className="rounded-lg border border-border bg-card p-6">该店铺在所选区间没有经营数据。</p>}

    {overview&&metric&&<>
      <MetricStrip data={overview} selected={metric.id} onSelect={id=>{
        const next=new URLSearchParams(params);
        next.set('metric',id);
        setParams(next);
      }}/>
      <div className="overview-body">
        <section aria-labelledby="performance" className="trend-panel">
            <header className="flex flex-wrap items-center justify-between gap-3 pb-2">
              <div><h2 id="performance" className="text-sm font-semibold">{metric.label}趋势</h2><p className="mt-1 text-xs text-muted-foreground">{overview.currentLabel} 对比 {overview.comparisonLabel}</p></div>
              <div className="flex items-center gap-3 text-xs text-muted-foreground"><span><i aria-hidden className="mr-1.5 inline-block h-0.5 w-4 align-middle bg-[var(--trend)]" />本期</span><span><i aria-hidden className="mr-1.5 inline-block w-4 border-t-2 border-dashed border-comparison align-middle" />对比期</span></div>
            </header>
            <figure className="min-w-0" aria-label={metric.label + '两期对比'}>
              <Suspense fallback={<p role="status" className="grid h-[244px] place-items-center text-sm text-muted-foreground">正在绘制趋势…</p>}>
                <SalesTrend {...overview.daily} metric={metric} dark={dark} onDay={selectDay} />
              </Suspense>
            </figure>

        </section>
        {mode === 'overview' ? <Signals data={overview} scope={scope} range={range}/>
          : <Breakdown data={overview} scope={scope} range={range} mode={mode}/>}
      </div>
          <section className="daily-panel" aria-labelledby="daily">
            <header className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <h2 id="daily" className="flex items-center gap-2 text-sm font-semibold"><TableProperties size={15} className="text-muted-foreground" aria-hidden />逐日明细</h2>
              <div className="flex items-center gap-2 text-xs"><label htmlFor="selected-date" className="text-muted-foreground">查看日期</label>
                <select id="selected-date" className="rounded-md border border-border bg-card px-2 py-1.5" value={visibleDay} onChange={event => selectDay(event.target.value)}>
                  <option value="">全部日期</option>{overview.daily.current.map(day => <option key={day.date}>{day.date}</option>)}
                </select></div>
            </header>
            <div className="overflow-x-auto">
              <table className="w-full whitespace-nowrap text-left text-[13px] tabular-nums">
                <thead className="border-y border-border bg-muted text-xs text-muted-foreground"><tr><th className="px-4 py-2 font-medium">本期日期</th><th className="px-4 py-2 text-right font-medium">本期{metric.label}</th><th className="px-4 py-2 font-medium">对比期日期</th><th className="px-4 py-2 text-right font-medium">对比期{metric.label}</th><th className="py-2 text-right font-medium">变化</th></tr></thead>
                <tbody>{overview.daily.current.map((day, index) => ({ day, comparison: overview.daily.previous[index] })).filter(({ day }) => !visibleDay || day.date === visibleDay).reverse().map(({ day, comparison }) => (
                  <tr key={day.date} className="border-b border-border last:border-0 hover:bg-muted"><td className="px-4 py-2">{day.date}</td><td className="px-4 py-2 text-right font-medium">{display(dayValue(day, metric))}</td><td className="px-4 py-2 text-muted-foreground">{comparison.date}</td><td className="px-4 py-2 text-right">{display(dayValue(comparison, metric))}</td><td className="text-right">{difference(dayValue(day, metric),dayValue(comparison,metric))}</td></tr>
                ))}</tbody>
              </table>
            </div>
            <details className="border-t border-border px-4 py-3 text-xs text-muted-foreground">
              <summary className="cursor-pointer font-medium text-foreground">查看指标口径</summary>
              <p className="mt-2">经营贡献利润 = 毛利 − 广告费 − 已记录的其他直接运营成本。贡献利润率 = 经营贡献利润 ÷ 净销售收入。</p>
            </details>
          </section>

    </>}
  </div>;
}
