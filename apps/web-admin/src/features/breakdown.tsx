import { ArrowRight, ChartNoAxesCombined } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { SalesOverview } from '../api/client';
import { amount } from './metric-strip';

type Pair = [number, number];

export function Breakdown({ data, scope, range, mode }: {
  data: SalesOverview; scope: string; range: string; mode: 'sales' | 'profit';
}) {
  const sales = mode === 'sales';
  const title = sales ? '销售构成' : '利润构成';
  function values(id: string): Pair {
    const metric = data.metrics.find(item => item.id === id);
    return [Number(metric?.current), Number(metric?.previous)];
  }
  const gross = values('gross');
  const profit = values('profit');
  const rows: [string, Pair][] = sales ? [
    ['GMV', values('gmv')], ['净销售收入', values('revenue')], ['毛利', gross],
  ] : [
    ['毛利', gross],
    ['广告及其他直接运营成本', [gross[0] - profit[0], gross[1] - profit[1]]],
    ['经营贡献利润', profit],
  ];
  const format = (value: number) => Number.isFinite(value) ? amount(value, 'CNY') : '—';
  return <aside className="signals-legacy" aria-label={title}>
    <div className="signal-summary">
      <h2><ChartNoAxesCombined size={16} aria-hidden/>{title}</h2>
      <dl className="my-3 divide-y divide-border tabular-nums">
        {rows.map(([label,[now,previous]]) => <div key={label} className="py-2">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="mt-1 flex flex-wrap items-baseline justify-between gap-x-2">
            <b className="text-sm font-semibold">{format(now)}</b>
            <span className="text-xs text-muted-foreground">上期 {format(previous)}</span>
          </dd>
        </div>)}
      </dl>
      <p>{sales ? 'GMV 与净销售收入的差额需结合订单、折扣和退款核对。' : '直接运营成本由毛利减去经营贡献利润推算，含广告费。'}</p>
      <Link to={scope + (sales ? '/analytics/profit?' : '/agent?scenario=profit&') + 'window=' + range}>
        {sales ? '查看利润构成' : '调查利润变化'} <ArrowRight size={14}/>
      </Link>
    </div>
  </aside>;
}
