import type { SalesOverview } from '../api/client';
import { GlassTip } from '../design/ui/tooltip';
import { amount } from './metric-strip';

function formatSigned(value: number) {
  if (value === 0) return '¥0';
  return (value > 0 ? '+' : '−') + amount(Math.abs(value), 'CNY');
}

function pctLabel(cur: number, prev: number) {
  if (!prev) return '';
  const diff = ((cur - prev) / prev) * 100;
  return `${diff > 0 ? '+' : diff < 0 ? '−' : ''}${Math.abs(diff).toFixed(1)}%`;
}

export function ProfitBridge({ data }: { data: SalesOverview }) {
  const find = (id: string) => data.metrics.find((item) => item.id === id);
  const rev = find('revenue');
  const gross = find('gross');
  const profit = find('profit');
  if (!rev || !gross || !profit) return null;

  const revCur = Number(rev.current);
  const revPrev = Number(rev.previous);
  const grossCur = Number(gross.current);
  const grossPrev = Number(gross.previous);
  const profitCur = Number(profit.current);
  const profitPrev = Number(profit.previous);

  const costCur = revCur - grossCur;
  const costPrev = revPrev - grossPrev;
  const opexCur = grossCur - profitCur;
  const opexPrev = grossPrev - profitPrev;

  // Reconciles 100% with the 5 KPI cards above (positive increases profit, negative decreases it).
  const steps = [
    { label: '净收入', delta: revCur - revPrev, cur: revCur, prev: revPrev, inverse: false },
    { label: '商品成本', delta: -(costCur - costPrev), cur: costCur, prev: costPrev, inverse: true },
    { label: '广告及其他', delta: -(opexCur - opexPrev), cur: opexCur, prev: opexPrev, inverse: true },
  ];
  const totalDelta = profitCur - profitPrev;

  let cursor = 0;
  const bars = steps.map((step) => {
    const start = cursor;
    const end = cursor + step.delta;
    cursor = end;
    return { ...step, start, end, lo: Math.min(start, end), hi: Math.max(start, end) };
  });
  const minVal = Math.min(0, ...bars.map((b) => b.lo), totalDelta);
  const maxVal = Math.max(0, ...bars.map((b) => b.hi), totalDelta);
  const span = Math.max(1, maxVal - minVal);
  const pct = (v: number) => ((v - minVal) / span) * 100;

  return (
    <section className="side-card" aria-label="利润变动拆解">
      <div className="side-card-head">
        <h2>利润变动拆解</h2>
        <small>较对比期</small>
      </div>
      <dl className="bridge-list">
        {bars.map((bar, index) => {
          const tone = bar.delta > 0 ? 'positive' : bar.delta < 0 ? 'negative' : 'neutral';
          const rawPct = pctLabel(bar.cur, bar.prev);
          return (
            <GlassTip
              key={bar.label}
              side="top"
              content={
                <div>
                  <div className="glass-tip-head">
                    <span className="glass-tip-title">
                      <i className="glass-tip-dot" data-tone={tone} aria-hidden />
                      {bar.label}
                    </span>
                    {rawPct && <span className="text-[11px] font-medium text-muted-foreground">{rawPct}</span>}
                  </div>
                  <div className="glass-tip-row">
                    <span>本期</span>
                    <strong>{amount(bar.cur, 'CNY')}</strong>
                  </div>
                  <div className="glass-tip-row">
                    <span>对比期</span>
                    <strong>{amount(bar.prev, 'CNY')}</strong>
                  </div>
                  <div className="glass-tip-foot">
                    <span>对利润影响</span>
                    <strong className={bar.delta > 0 ? 'text-positive' : bar.delta < 0 ? 'text-negative' : ''}>
                      {formatSigned(bar.delta)}
                    </strong>
                  </div>
                  <div className="glass-tip-row text-[11px]">
                    <span>累计变动</span>
                    <span className={bar.end > 0 ? 'text-positive font-semibold' : bar.end < 0 ? 'text-negative font-semibold' : ''}>
                      {formatSigned(bar.end)}
                    </span>
                  </div>
                </div>
              }
            >
              <div className="bridge-row" tabIndex={0}>
                <dt title={bar.label}>{bar.label}</dt>
                <div className="bridge-track" aria-hidden="true">
                  <span className="bridge-zero" style={{ left: `${pct(0)}%` }} />
                  <span
                    className="bridge-bar"
                    data-tone={tone}
                    style={{
                      left: `${pct(bar.lo)}%`,
                      width: `${Math.max(2, pct(bar.hi) - pct(bar.lo))}%`,
                    }}
                  />
                  {index < bars.length - 1 && (
                    <span className="bridge-connector" style={{ left: `${pct(bar.end)}%` }} />
                  )}
                </div>
                <dd className={bar.delta > 0 ? 'text-positive' : bar.delta < 0 ? 'text-negative' : 'text-muted-foreground'}>
                  {formatSigned(bar.delta)}
                </dd>
              </div>
            </GlassTip>
          );
        })}
      </dl>
      <div className="bridge-total">
        <span>合计变动</span>
        <strong className={totalDelta > 0 ? 'text-positive' : totalDelta < 0 ? 'text-negative' : ''}>
          {formatSigned(totalDelta)}
        </strong>
      </div>
    </section>
  );
}
