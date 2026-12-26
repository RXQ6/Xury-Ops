import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { useId } from 'react';
import type { SalesMetric, SalesOverview } from '../api/client';
import { dayValue } from './sales-values';

const currency = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });
export function amount(value: number, unit: SalesMetric['unit']) {
  return unit === 'percent' ? currency.format(value) + '%' : '¥' + currency.format(value);
}

/** Catmull-Rom to cubic Bezier spline so sparklines flow smoothly like ocean waves. */
function wavePath(points: ReadonlyArray<readonly [number, number]>, tension = 0.24) {
  if (points.length < 2) return '';
  let d = `M${points[0][0].toFixed(2)} ${points[0][1].toFixed(2)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;
    const c1x = p1[0] + (p2[0] - p0[0]) * tension;
    const c1y = p1[1] + (p2[1] - p0[1]) * tension;
    const c2x = p2[0] - (p3[0] - p1[0]) * tension;
    const c2y = p2[1] - (p3[1] - p1[1]) * tension;
    d += ` C${c1x.toFixed(2)} ${c1y.toFixed(2)}, ${c2x.toFixed(2)} ${c2y.toFixed(2)}, ${p2[0].toFixed(2)} ${p2[1].toFixed(2)}`;
  }
  return d;
}

function normalize(values: (number | null)[], min: number, span: number, width: number, height: number) {
  return values.flatMap((v, i) => {
    if (v === null) return [];
    const x = (i * width) / Math.max(1, values.length - 1);
    const y = span ? height - 5 - ((height - 11) * (v - min)) / span : height / 2;
    return [[x, y] as const];
  });
}

function Sparkline({
  values,
  comparison,
  tone,
  active,
}: {
  values: (number | null)[];
  comparison: (number | null)[];
  tone: 'positive' | 'negative' | 'neutral';
  active: boolean;
}) {
  const uid = useId();
  const validCur = values.filter((v): v is number => v !== null);
  const validPrev = active ? comparison.filter((v): v is number => v !== null) : [];
  if (validCur.length < 2) return null;

  const all = [...validCur, ...validPrev];
  const min = Math.min(...all);
  const span = Math.max(...all) - min;
  const width = 160;
  const height = 32;

  const pts = normalize(values, min, span, width, height);
  const prevPts = active ? normalize(comparison, min, span, width, height) : [];
  const line = wavePath(pts);
  const prevLine = prevPts.length >= 2 ? wavePath(prevPts) : '';
  const area = `${line} L${pts[pts.length - 1][0].toFixed(2)} ${height} L${pts[0][0].toFixed(2)} ${height} Z`;

  const stroke = active
    ? 'var(--emphasis)'
    : tone === 'positive'
      ? 'var(--positive)'
      : tone === 'negative'
        ? 'var(--negative)'
        : 'var(--comparison)';

  return (
    <div className="metric-spark" aria-hidden="true">
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
        <defs>
          <linearGradient id={`grad-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={stroke} stopOpacity={active ? '0.26' : '0.20'} />
            <stop offset="65%" stopColor={stroke} stopOpacity="0.06" />
            <stop offset="100%" stopColor={stroke} stopOpacity="0" />
          </linearGradient>
          <filter id={`glow-${uid}`} x="-8%" y="-25%" width="116%" height="170%">
            <feDropShadow dx="0" dy="2.5" stdDeviation="2" floodColor={stroke} floodOpacity="0.32" />
          </filter>
        </defs>
        {prevLine && (
          <path
            d={prevLine}
            stroke="var(--negative)"
            strokeOpacity="0.62"
            strokeWidth="1.5"
            fill="none"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        )}
        <path d={area} fill={`url(#grad-${uid})`} />
        <path
          d={line}
          stroke={stroke}
          strokeWidth={active ? '2.2' : '1.9'}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          filter={`url(#glow-${uid})`}
        />
      </svg>
    </div>
  );
}

export function MetricStrip({
  data,
  selected,
  onSelect,
}: {
  data: SalesOverview;
  selected: string;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="metric-strip">
      {data.metrics.map((metric) => {
        const previous = Number(metric.previous);
        const diff = Number(metric.current) - previous;
        const tone = diff > 0 ? 'positive' : diff < 0 ? 'negative' : 'neutral';
        const Icon = diff > 0 ? ArrowUpRight : diff < 0 ? ArrowDownRight : Minus;
        const isPercent = metric.unit === 'percent';
        const changeLabel = isPercent
          ? Math.abs(diff).toFixed(1) + ' pp'
          : previous
            ? Math.abs((diff / previous) * 100).toFixed(1) + '%'
            : '无基数';
        const active = selected === metric.id;
        return (
          <button
            type="button"
            className="metric-card"
            key={metric.id}
            aria-pressed={active}
            onClick={() => onSelect(metric.id)}
          >
            <span className="metric-label">{metric.label}</span>
            <span className="metric-val-row">
              <strong className="metric-value">{amount(Number(metric.current), metric.unit)}</strong>
              <span
                className="delta-pill"
                data-tone={tone}
                title={isPercent ? Math.abs(diff).toFixed(1) + ' 个百分点' : undefined}
              >
                <Icon size={11} aria-hidden />
                <span className="sr-only">{diff > 0 ? '上升' : diff < 0 ? '下降' : '持平'}</span>
                {changeLabel}
                {isPercent && <span className="sr-only"> 个百分点</span>}
              </span>
            </span>
            <Sparkline
              values={data.daily.current.map((day) => dayValue(day, metric))}
              comparison={data.daily.previous.map((day) => dayValue(day, metric))}
              tone={tone}
              active={active}
            />
          </button>
        );
      })}
    </div>
  );
}
