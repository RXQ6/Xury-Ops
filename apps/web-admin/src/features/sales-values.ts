import type { SalesDay, SalesMetric } from '../api/client';

export function dayValue(day: SalesDay, metric: SalesMetric) {
  if (metric.id === 'revenue') return Number(day.revenue);
  if (metric.id === 'profit') return Number(day.profit);
  if (metric.id === 'gmv') return Number(day.gmv);
  if (metric.id === 'gross') return Number(day.gross);
  return Number(day.revenue) === 0 ? null : Number((Number(day.profit) / Number(day.revenue) * 100).toFixed(2));
}
