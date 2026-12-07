import type { RunEvent } from '../../../../packages/contracts/events';

export function acceptEvent(events: RunEvent[], runId: string, event: RunEvent): RunEvent[] {
  const latest = events.at(-1)?.seq ?? 0;
  if (event.runId !== runId || !Number.isSafeInteger(event.seq) || event.seq <= latest) return events;
  return [...events, event];
}
