import { Picker, periods, choices } from '../design/ui/select';
import { GlassTip } from '../design/ui/tooltip';
import { useQuery } from '@tanstack/react-query';
import { TableProperties } from 'lucide-react';
import { XuryBot } from '../design/xury-bot';
import { lazy, Suspense, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getJson, type SalesOverview, type Shop } from '../api/client';
import { roleNames, type DemoRole, type Session } from '../api/commerce';
import { Button } from '../design/ui/button';
import { dayValue } from './sales-values';
import { amount, MetricStrip } from './metric-strip';
import { Breakdown } from './breakdown';
import { RoleOverview } from './role-overviews';
import { Signals } from './signals';
import './overview.css';

const SalesTrend = lazy(() => import('./sales-trend'));

export function Overview(props: {
  shop: Shop;
  dark: boolean;
  mode?: 'overview' | 'sales' | 'profit';
  profile?: Session;
  role?: DemoRole;
  onInvestigate?: (prompt: string) => void;
}) {
  const { mode = 'overview', profile, role = 'admin' } = props;
  if (mode === 'overview' && profile && role !== 'admin' && role !== 'platform') {
    return (
      <RoleOverview
        shop={props.shop}
        profile={profile}
        role={role}
        dark={props.dark}
        onInvestigate={props.onInvestigate}
      />
    );
  }
  return <AdminOverview {...props} />;
}

function AdminOverview({
  shop,
  dark,
  mode = 'overview',
  profile,
  role = 'admin',
  onInvestigate,
}: {
  shop: Shop;
  dark: boolean;
  mode?: 'overview' | 'sales' | 'profit';
  profile?: Session;
  role?: DemoRole;
  onInvestigate?: (prompt: string) => void;
}) {
  const initialMetric = mode === 'sales' ? 'revenue' : 'profit';
  const title = { overview: '经营概览', sales: '销售分析', profit: '利润分析' }[mode];
  const [params, setParams] = useSearchParams();
  const range = params.get('window') === 'fortnight' ? 'fortnight' : 'week';
  const unavailable = params.get('scenario') === 'unavailable';
  const scope = '/shops/' + shop.id;

  const selected = params.get('metric') ?? initialMetric;
  const selectedDay = params.get('day') ?? '';
  const selectDay = useCallback(
    (day: string) => {
      setParams((prev) => {
        const next = new URLSearchParams(prev);
        if (day) next.set('day', day);
        else next.delete('day');
        return next;
      });
    },
    [setParams],
  );
  const query = useQuery({
    queryKey: ['sales', shop.id, range, unavailable, role],
    queryFn: ({ signal }) =>
      getJson<SalesOverview>(
        '/api/v1' + scope + '/metrics/sales?window=' + range + (unavailable ? '&scenario=unavailable' : ''),
        signal,
      ),
  });
  const overview = query.data;

  const metric =
    overview?.metrics.find((item) => item.id === selected) ??
    overview?.metrics.find((item) => item.id === initialMetric);
  const visibleDay = overview?.daily.current.some((day) => day.date === selectedDay) ? selectedDay : '';
  const display = (n: number | null) => (n === null || !metric ? '—' : amount(n, metric.unit));

  const pairedDays = overview
    ? overview.daily.current.map((day, index) => ({ day, comparison: overview.daily.previous[index] }))
    : [];
  const maxAbsDiff = metric
    ? Math.max(
        1,
        ...pairedDays.map(({ day, comparison }) => {
          const a = dayValue(day, metric);
          const b = dayValue(comparison, metric);
          return a === null || b === null ? 0 : Math.abs(a - b);
        }),
      )
    : 1;

  function difference(
    a: number | null,
    b: number | null,
    curDate: string,
    prevDate: string,
  ) {
    if (a === null || b === null || !metric) return '—';
    const value = a - b;
    const widthPct = Math.min(50, (Math.abs(value) / maxAbsDiff) * 50);
    const tone = value > 0 ? 'positive' : value < 0 ? 'negative' : 'neutral';
    const diffText =
      (value > 0 ? '+' : value < 0 ? '−' : '') +
      (metric.unit === 'percent' ? Math.abs(value).toFixed(2) + ' 个百分点' : amount(Math.abs(value), metric.unit));
    const pct = b !== 0 && metric.unit !== 'percent' ? ` (${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs((value / b) * 100).toFixed(1)}%)` : '';
    return (
      <GlassTip
        side="left"
        content={
          <div>
            <div className="glass-tip-head">
              <span>{curDate.slice(5).replace('-', '/')}</span>
              <span className="font-normal text-muted-foreground">对比 {prevDate.slice(5).replace('-', '/')}</span>
            </div>
            <div className="glass-tip-row">
              <span>本期{metric.label}</span>
              <strong>{amount(a, metric.unit)}</strong>
            </div>
            <div className="glass-tip-row">
              <span>对比期</span>
              <strong>{amount(b, metric.unit)}</strong>
            </div>
            <div className="glass-tip-foot">
              <span>变化</span>
              <strong className={value > 0 ? 'text-positive' : value < 0 ? 'text-negative' : ''}>
                {diffText}{pct}
              </strong>
            </div>
          </div>
        }
      >
        <span className="daily-delta-cell" tabIndex={0}>
          <span className={value > 0 ? 'text-positive font-medium' : value < 0 ? 'text-negative font-medium' : 'text-muted-foreground'}>
            {diffText}
          </span>
          <span className="inline-bar-track" aria-hidden="true">
            <span className="inline-bar-zero" />
            {value !== 0 && (
              <span
                className="inline-bar-fill"
                data-tone={tone}
                style={{
                  left: value > 0 ? '50%' : `${50 - widthPct}%`,
                  width: `${widthPct}%`,
                }}
              />
            )}
          </span>
        </span>
      </GlassTip>
    );
  }

  return (
    <div className="overview">
      {mode === 'overview' && profile && (
        <div className="crystal-inset flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex size-6 items-center justify-center rounded-full bg-emphasis/12 font-bold text-emphasis">
              {profile.name.slice(0, 1)}
            </span>
            <strong className="text-[13px] font-semibold text-foreground">
              {profile.name} · {roleNames[role]}专席
            </strong>
            <span className="crystal-tag" data-tone="indigo">
              全店经营与治理总控
            </span>
          </div>
          <span className="text-muted-foreground">
            汇总全店 5 大经营核心指标、利润拆解、审批待办与 AI 治理运行审计
          </span>
        </div>
      )}
      <header className="overview-head">
        <div>
          <h1>{title}</h1>
          {overview && (
            <p>
              数据截至{' '}
              {new Date(overview.asOf).toLocaleString('zh-CN', {
                timeZone: 'Asia/Shanghai',
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
              {' · '}{shop.currency ?? 'CNY'}
            </p>
          )}
        </div>
        <div className="period">
          <Picker
            variant="period"
            label="统计区间"
            value={range}
            options={periods}
            onChange={(value) => {
              const next = new URLSearchParams(params);
              next.set('window', value);
              if (value === 'week' && !overview?.daily.current.slice(-7).some((day) => day.date === selectedDay))
                next.delete('day');
              setParams(next);
            }}
          />
          {overview && <span className="period-compare">对比 {overview.comparisonLabel}</span>}
          {mode === 'overview' && onInvestigate && overview && (
            <Button
              variant="accent"
              className="min-h-8 h-8 px-3 text-xs"
              onClick={() => onInvestigate(`最近 ${range === 'fortnight' ? 14 : 7} 天利润为什么下降？`)}
            >
              <XuryBot size={17} />
              调查利润变化
            </Button>
          )}
        </div>
      </header>

      {query.isPending && (
        <p role="status" className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
          正在加载经营指标…
        </p>
      )}
      {query.isError && (
        <div className="rounded-xl border border-border bg-card p-6">
          <p role="alert" className="mb-3 text-sm">
            {query.error.message}
          </p>
          <Button onClick={() => void query.refetch()}>重新加载</Button>
        </div>
      )}
      {overview && !overview.metrics.length && (
        <p className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
          该店铺在所选区间没有经营数据。
        </p>
      )}

      {overview && metric && (
        <>
          <MetricStrip
            data={overview}
            selected={metric.id}
            onSelect={(id) => {
              const next = new URLSearchParams(params);
              next.set('metric', id);
              setParams(next);
            }}
          />
          <div className="overview-body">
            <section aria-labelledby="performance" className="trend-panel">
              <header className="flex flex-wrap items-center justify-between gap-3 pb-3">
                <div>
                  <h2 id="performance">{metric.label}趋势</h2>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {overview.currentLabel} 对比 {overview.comparisonLabel}
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                    <i aria-hidden className="inline-block h-[2.5px] w-4 rounded-full bg-[var(--trend)]" />
                    本期
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <i aria-hidden className="inline-block w-4 border-t-2 border-dashed border-comparison" />
                    对比期
                  </span>
                </div>
              </header>
              <figure className="min-w-0" aria-label={metric.label + '两期对比'}>
                <Suspense
                  fallback={
                    <p role="status" className="grid h-[268px] place-items-center text-sm text-muted-foreground">
                      正在绘制趋势…
                    </p>
                  }
                >
                  <SalesTrend {...overview.daily} metric={metric} dark={dark} onDay={selectDay} />
                </Suspense>
              </figure>
            </section>
            {mode === 'overview' ? (
              <Signals data={overview} scope={scope} range={range} onInvestigate={onInvestigate} />
            ) : (
              <Breakdown data={overview} scope={scope} range={range} mode={mode} />
            )}
          </div>

          <section className="daily-panel" aria-labelledby="daily">
            <header className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5">
              <h2 id="daily" className="flex items-center gap-2 text-sm font-semibold">
                <TableProperties size={15} className="text-muted-foreground" aria-hidden />
                逐日明细
              </h2>
              <div className="flex items-center gap-2 text-xs">
                <label htmlFor="selected-date" className="text-muted-foreground">
                  查看日期
                </label>
                <Picker
                  id="selected-date"
                  label="查看日期"
                  variant="compact"
                  value={visibleDay}
                  onChange={selectDay}
                  options={[
                    { value: '', label: '全部日期' },
                    ...choices(overview.daily.current.map((day) => day.date)),
                  ]}
                />
              </div>
            </header>
            <div className="overflow-x-auto">
              <table className="w-full whitespace-nowrap text-left text-[13px] tabular-nums">
                <thead className="border-y border-border bg-muted/70 text-[11.5px] text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">本期日期</th>
                    <th className="px-4 py-2.5 text-right font-medium">本期{metric.label}</th>
                    <th className="px-4 py-2.5 font-medium">对比期日期</th>
                    <th className="px-4 py-2.5 text-right font-medium">对比期{metric.label}</th>
                    <th className="py-2.5 text-right font-medium">变化</th>
                  </tr>
                </thead>
                <tbody>
                  {pairedDays
                    .filter(({ day }) => !visibleDay || day.date === visibleDay)
                    .reverse()
                    .map(({ day, comparison }) => (
                      <tr key={day.date} className="border-b border-border last:border-0 hover:bg-muted/60">
                        <td className="px-4 py-2.5 font-medium">{day.date}</td>
                        <td className="px-4 py-2.5 text-right font-semibold">{display(dayValue(day, metric))}</td>
                        <td className="px-4 py-2.5 text-muted-foreground">{comparison.date}</td>
                        <td className="px-4 py-2.5 text-right text-muted-foreground">
                          {display(dayValue(comparison, metric))}
                        </td>
                        <td className="text-right">
                          {difference(dayValue(day, metric), dayValue(comparison, metric), day.date, comparison.date)}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            <details className="border-t border-border px-4 py-3 text-xs text-muted-foreground">
              <summary className="cursor-pointer font-medium text-foreground">查看指标口径</summary>
              <p className="mt-2">
                经营贡献利润 = 毛利 − 广告费 − 已记录的其他直接运营成本。贡献利润率 = 经营贡献利润 ÷ 净销售收入。上方瀑布拆解基于同一接口的两期汇总核对。
              </p>
            </details>
          </section>
        </>
      )}
    </div>
  );
}
