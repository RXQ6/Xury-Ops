import type { SalesDay, SalesMetric, SalesOverview, Shop } from './client';
import type { BusinessRecord, DemoRole, ListPage, Resource } from './commerce';

export type LiveSession = { user: string; csrf: string };

export type LiveSalesTotals = {
  gmv: string | null;
  revenue: string | null;
  cost: string | null;
  spend: string | null;
  expense: string | null;
  profit: string | null;
  margin: string | null;
};

export type LiveSalesDay = LiveSalesTotals & { date: string };

export type LiveSalesResponse = {
  timezone: string;
  asOf: string;
  currency?: string;
  integrity: 'COMPLETE' | 'MISSING_COST' | 'RESTRICTED';
  operations: { pending: number; sampledAt?: string };
  current: LiveSalesTotals;
  previous: LiveSalesTotals;
  daily: LiveSalesDay[];
};

const ERROR_CODE_MAP: Record<string, string> = {
  SHOP_CODE_INVALID: 'INVALID_SHOP_CODE',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  CSRF_INVALID: 'CSRF_INVALID',
  STALE_VERSION: 'STALE_VERSION',
  LAST_ADMIN: 'LAST_ADMIN',
  REFUND_LIMIT: 'REFUND_LIMIT',
  INSUFFICIENT_STOCK: 'INSUFFICIENT_STOCK',
  TARGET_CHANGED: 'TARGET_CHANGED',
  RATE_LIMITED: 'RATE_LIMITED',
};

const STATUS_TO_ZH: Record<string, string> = {
  PENDING_PAYMENT: '待支付',
  PAID: '已支付',
  FULFILLED: '已履约',
  CANCELLED: '已取消',
  CLOSED: '已关闭',
  WAREHOUSE_CHECK: '待验收',
  AWAITING_RETURN: '待验收',
  RECEIVED: '已验收',
  ACTIVE: '启用',
  INACTIVE: '停用',
  PAUSED: '已暂停',
  PENDING: '待审批',
  APPROVED: '已批准',
  REJECTED: '已拒绝',
  EXECUTED: '已执行',
  MERCHANT: '商家',
  PLATFORM: '平台',
};

const STATUS_TO_EN: Record<string, string> = {
  待支付: 'PENDING_PAYMENT',
  已支付: 'PAID',
  已履约: 'FULFILLED',
  已取消: 'CANCELLED',
  已关闭: 'CLOSED',
  待验收: 'WAREHOUSE_CHECK',
  已验收: 'RECEIVED',
  在售: 'ACTIVE',
  启用: 'ACTIVE',
  已下架: 'INACTIVE',
  停用: 'INACTIVE',
  已暂停: 'PAUSED',
  待审批: 'PENDING',
  已批准: 'APPROVED',
  已拒绝: 'REJECTED',
  已执行: 'EXECUTED',
  商家: 'MERCHANT',
  平台: 'PLATFORM',
};

export function normalizeErrorCode(code: string): string {
  return ERROR_CODE_MAP[code] ?? code;
}

export function statusToLabel(raw: string): string {
  return STATUS_TO_ZH[raw] ?? raw;
}

export function labelToStatus(label: string): string {
  return STATUS_TO_EN[label] ?? label;
}

export function normalizeShop(raw: Record<string, unknown>): Shop & { role?: DemoRole; canApprove?: boolean } {
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? ''),
    timezone: typeof raw.timezone === 'string' ? raw.timezone : undefined,
    currency: typeof raw.currency === 'string' ? raw.currency : undefined,
    memberRole: (raw.memberRole ?? raw.role) as DemoRole | undefined,
    role: raw.role as DemoRole | undefined,
    canApprove: typeof raw.canApprove === 'boolean' ? raw.canApprove : undefined,
  };
}

function toNumberString(value: string | null | undefined): string {
  return value == null ? '0' : String(value);
}

function formatDayRange(days: LiveSalesDay[]): string {
  if (!days.length) return '—';
  const fmt = (d: string) => d.slice(5).replace('-', '/');
  return days.length === 1 ? fmt(days[0].date) : `${fmt(days[0].date)}–${fmt(days[days.length - 1].date)}`;
}

function grossOf(row: LiveSalesTotals): string {
  if (row.revenue == null || row.cost == null) return '0';
  return String(Number(row.revenue) - Number(row.cost));
}

export function adaptLiveSales(raw: LiveSalesResponse): SalesOverview {
  const half = Math.floor(raw.daily.length / 2);
  const prevDays = raw.daily.slice(0, half);
  const curDays = raw.daily.slice(half);

  const mapDay = (d: LiveSalesDay): SalesDay => ({
    date: d.date,
    gmv: toNumberString(d.gmv),
    revenue: toNumberString(d.revenue),
    profit: toNumberString(d.profit),
    gross: grossOf(d),
  });

  const metric = (id: SalesMetric['id'], label: string, unit: SalesMetric['unit'], cur: string, prev: string): SalesMetric => ({
    id,
    label,
    unit,
    current: cur,
    previous: prev,
  });

  const curMargin = raw.current.margin != null ? String((Number(raw.current.margin) * 100).toFixed(2)) : '0';
  const prevMargin = raw.previous.margin != null ? String((Number(raw.previous.margin) * 100).toFixed(2)) : '0';

  const metrics: SalesMetric[] = [
    metric('revenue', '净销售收入', 'CNY', toNumberString(raw.current.revenue), toNumberString(raw.previous.revenue)),
    metric('profit', '经营贡献利润', 'CNY', toNumberString(raw.current.profit), toNumberString(raw.previous.profit)),
    metric('rate', '贡献利润率', 'percent', curMargin, prevMargin),
    metric('gmv', 'GMV', 'CNY', toNumberString(raw.current.gmv), toNumberString(raw.previous.gmv)),
    metric('gross', '毛利', 'CNY', grossOf(raw.current), grossOf(raw.previous)),
  ];

  return {
    asOf: raw.asOf,
    currentLabel: formatDayRange(curDays),
    comparisonLabel: formatDayRange(prevDays),
    daily: { current: curDays.map(mapDay), previous: prevDays.map(mapDay) },
    metrics,
    operations: {
      stockRisks: 0,
      pendingOrders: raw.operations?.pending ?? 0,
      roas: null,
    },
  };
}

export function adaptLiveRecord(resource: Resource, raw: Record<string, unknown>, shopId: string): BusinessRecord {
  const out: BusinessRecord = { id: String(raw.id ?? ''), shopId };
  for (const [k, v] of Object.entries(raw)) {
    if (v === null || v === undefined || typeof v === 'object') continue;
    out[k] = typeof v === 'number' || typeof v === 'string' ? v : String(v);
  }
  if (typeof out.status === 'string') out.status = statusToLabel(out.status);
  if (resource === 'orders' && raw.payableAmount !== undefined) out.amount = String(raw.payableAmount);
  if (resource === 'promotions') {
    if (raw.starts !== undefined) out.start = String(raw.starts);
    if (raw.ends !== undefined) out.end = String(raw.ends);
    if (typeof raw.funding === 'string') out.funding = statusToLabel(raw.funding);
  }
  if (resource === 'ad-days' && raw.businessDate !== undefined) out.date = String(raw.businessDate);
  if (resource === 'ledger' && raw.onHandDelta !== undefined) out.delta = Number(raw.onHandDelta);
  if (resource === 'approvals') {
    if (raw.previous !== undefined) out.before = String(raw.previous);
    if (raw.proposed !== undefined) out.after = String(raw.proposed);
  }
  if (resource === 'notices') out.status = raw.readAt ? '已读' : '未读';
  if (raw.price === undefined && raw.unitPrice !== undefined) out.price = String(raw.unitPrice);
  return out;
}

export function adaptLivePage(
  resource: Resource,
  raw: { items: Record<string, unknown>[]; total: number; page?: number; pageSize?: number } | Record<string, unknown>[],
  shopId: string,
  fallbackPage = 1,
  fallbackPageSize = 20,
): ListPage {
  if (Array.isArray(raw)) {
    return {
      items: raw.map((row) => adaptLiveRecord(resource, row, shopId)),
      total: raw.length,
      page: fallbackPage,
      pageSize: fallbackPageSize,
    };
  }
  return {
    items: (raw.items ?? []).map((row) => adaptLiveRecord(resource, row, shopId)),
    total: raw.total ?? 0,
    page: raw.page ?? fallbackPage,
    pageSize: raw.pageSize ?? fallbackPageSize,
  };
}
