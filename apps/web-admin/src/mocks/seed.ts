import type { RunEvent } from '../../../../packages/contracts/events';
import type { DemoReport, SalesDay, SalesOverview, Shop } from '../api/client';

export const shops: Shop[] = [
  { id: 'flagship', name: '青禾旗舰店' },
  { id: 'studio', name: '青禾生活馆' },
  { id: 'outlet', name: '青禾奥莱店' },
];

export const demoRunId = 'profit-demo';
export const demoReportId = 'profit-report';
const occurredAt = '2026-12-05T15:59:00Z';
const metricLabels = ['净销售收入', '经营贡献利润', '贡献利润率', 'GMV', '毛利'] as const;
const metricIds = ['revenue', 'profit', 'rate', 'gmv', 'gross'] as const;
// Four consecutive weeks, ending 12/05. Daily fixtures reconcile across overlapping views.
const weekly: Record<string, { revenue: number; profit: number }[]> = {
  flagship: [{ revenue: 92000, profit: 18400 }, { revenue: 96000, profit: 19200 }, { revenue: 100000, profit: 20000 }, { revenue: 120000, profit: 15000 }],
  studio: [{ revenue: 55000, profit: 7700 }, { revenue: 58000, profit: 8120 }, { revenue: 61000, profit: 8540 }, { revenue: 68000, profit: 10200 }],
};

function dailyFixture(shopId: string): SalesDay[] {
  const revenueWeights = [[12, 16, 10, 15, 13, 18], [14, 11, 16, 12, 17, 13], [11, 14, 12, 15, 13, 18], [10, 13, 11, 16, 14, 17]];
  const profitWeights = [[13, 14, 12, 15, 13, 17], [14, 12, 15, 14, 16, 13], [12, 16, 13, 15, 14, 17], [16, 18, 17, 13, 12, 13]];
  return (weekly[shopId] ?? []).flatMap(({ revenue, profit }, week) => {
    const split = (total: number, weights: number[]) => {
      const amounts = weights.map(weight => Math.round(total * weight / 100));
      return [...amounts, total - amounts.reduce((sum, amount) => sum + amount, 0)];
    };
    const revenues = split(revenue, revenueWeights[week]);
    const profits = split(profit, profitWeights[week]);
    return revenues.map((amount, day) => ({
      date: new Date(Date.UTC(2026, 10, 8 + week * 7 + day)).toISOString().slice(0, 10),
      revenue: String(amount),
      profit: String(profits[day]),
      gmv: String(amount + Math.round(amount * 0.1)),
      gross: String(profits[day] + Math.round(amount * 0.21)),
    }));
  });
}

function totals(days: SalesDay[]) {
  const revenue = days.reduce((sum, day) => sum + Number(day.revenue), 0);
  const profit = days.reduce((sum, day) => sum + Number(day.profit), 0);
  return [String(revenue), String(profit), String(Number((profit / revenue * 100).toFixed(2))),
    String(days.reduce((sum,day)=>sum+Number(day.gmv),0)),String(days.reduce((sum,day)=>sum+Number(day.gross),0))];
}

export function salesOverview(shopId: string, window: 'week' | 'fortnight'): SalesOverview {
  const twoWeeks = window === 'fortnight';
  const days = dailyFixture(shopId);
  const size = twoWeeks ? 14 : 7;
  const current = days.slice(-size);
  const previous = days.slice(-size * 2, -size);
  const currentValues = totals(current);
  const comparisonValues = totals(previous);
  return {
    asOf: occurredAt,
    currentLabel: twoWeeks ? '11/22–12/05' : '11/29–12/05',
    comparisonLabel: twoWeeks ? '11/08–11/21' : '11/22–11/28',
    daily: { current, previous },
    metrics: current.length ? metricIds.map((id, index) => ({
      id,
      label: metricLabels[index],
      unit: index === 2 ? 'percent' : 'CNY',
      current: currentValues[index],
      previous: comparisonValues[index],
    })) : [],
  };
}

export function profitReport(): DemoReport {
  const { metrics, asOf } = salesOverview('flagship', 'week');
  const [revenue, profit] = metrics;
  return {
    asOf,
    metricVersion: '经营口径 v1',
    contributionChange: String(Number(profit.current) - Number(profit.previous)),
    effects: [
      { label: '收入变化', amount: String(Number(revenue.current) - Number(revenue.previous)) },
      { label: '商品成本变化', amount: '-12000' },
      { label: '广告费变化', amount: '-8000' },
      { label: '其他直接费用变化', amount: '-5000' },
    ],
    evidence: [revenue, profit],
  };
}

export const runEvents: RunEvent[] = [
  { runId: demoRunId, seq: 1, type: 'run.started', occurredAt, payload: { title: '利润变化调查' } },
  { runId: demoRunId, seq: 2, type: 'plan.updated', occurredAt, payload: { revision: 1, steps: [{ id: 'sales', title: '对照两期收入与费用' }] } },
  { runId: demoRunId, seq: 3, type: 'tool.started', occurredAt, payload: { callId: 'sales', tool: '经营指标查询' } },
  { runId: demoRunId, seq: 4, type: 'tool.completed', occurredAt, payload: { callId: 'sales', tool: '经营指标查询', evidenceIds: ['revenue', 'profit'] } },
  { runId: demoRunId, seq: 5, type: 'report.ready', occurredAt, payload: { reportId: demoReportId } },
  { runId: demoRunId, seq: 6, type: 'run.finished', occurredAt, payload: { status: 'succeeded' } },
];
