import { describe, expect, it } from 'vitest';
import { acceptEvent } from '../src/api/events';
import type { RunEvent } from '../../../packages/contracts/events';
import { profitReport, salesOverview } from '../src/mocks/seed';

function started(runId: string, seq: number): RunEvent {
  return { runId, seq, type: 'run.started', occurredAt: '2026-12-06T01:00:00Z', payload: { title: '经营调查' } };
}

describe('run event ordering', () => {
  it('accepts the next event and drops duplicate or foreign events', () => {
    const first = acceptEvent([], 'demo', started('demo', 1));
    expect(acceptEvent(first, 'demo', started('demo', 1))).toBe(first);
    expect(acceptEvent(first, 'demo', started('other', 2))).toBe(first);
    expect(acceptEvent(first, 'demo', started('demo', 2))).toHaveLength(2);
  });
});

it('reconciles the demo report to the overview and effect totals', () => {
  const report = profitReport();
  expect(report.evidence).toEqual(salesOverview('flagship', 'week').metrics.slice(0, 2));
  expect(report.effects.reduce((sum, effect) => sum + Number(effect.amount), 0)).toBe(Number(report.contributionChange));
});

it('uses one daily fixture for weekly and fortnightly comparisons', () => {
  const week = salesOverview('flagship', 'week');
  const fortnight = salesOverview('flagship', 'fortnight');
  expect(fortnight.daily.current.slice(0, 7)).toEqual(week.daily.previous);
  expect(fortnight.daily.current.slice(7)).toEqual(week.daily.current);
  for (const window of [week, fortnight]) {
    expect(window.daily.current.reduce((sum, day) => sum + Number(day.revenue), 0)).toBe(Number(window.metrics[0].current));
    expect(window.daily.previous.reduce((sum, day) => sum + Number(day.profit), 0)).toBe(Number(window.metrics[1].previous));
  }
});
