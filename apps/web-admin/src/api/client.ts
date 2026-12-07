import type { DemoRole } from './commerce';

export type Shop = { id: string; name: string; memberRole?:DemoRole; timezone?:string; currency?:string };
export type SalesMetric = { id: string; label: string; unit: 'CNY' | 'percent'; current: string; previous: string };
export type SalesDay = { date: string; revenue: string; profit: string; gmv: string; gross: string };
export type SalesOverview = {
  asOf: string;
  currentLabel: string;
  comparisonLabel: string;
  metrics: SalesMetric[];
  daily: { current: SalesDay[]; previous: SalesDay[] };
  operations?: { stockRisks:number; pendingOrders:number|null; roas:string|null };
};
export type DemoReport = {
  asOf: string;
  metricVersion: string;
  contributionChange: string;
  effects: { label: string; amount: string }[];
  evidence: SalesMetric[];
};

export class ApiError extends Error {
  constructor(readonly status: number, message: string, readonly code?:string) {
    super(message);
  }
}

export async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  return requestJson(path, { signal });
}

export async function requestJson<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(path, { ...options, headers: { Accept: 'application/json', ...(options.body ? { 'Content-Type':'application/json' } : {}), ...options.headers } });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new ApiError(response.status, body?.message ?? '暂时无法加载数据。', body?.code);
  }
  return response.json() as Promise<T>;
}
