import { useQuery } from '@tanstack/react-query';
import { roleNames, type DemoRole, type Resource, type Session } from '../../api/commerce';
import { allRecords } from '../../api/pages';
import { Button } from '../../design/ui/button';

export function useResourceList(shopId: string, resource: Resource, enabled = true) {
  return useQuery({
    queryKey: ['business', shopId, resource, 'role-overview-all'],
    enabled,
    queryFn: ({ signal }) => allRecords(shopId, resource, signal),
  });
}

export function QueryErrorNotice({ queries }: { queries: Array<{ isError: boolean; error: unknown; refetch: () => unknown }> }) {
  const failed = queries.find((q) => q.isError);
  if (!failed) return null;
  const msg = failed.error instanceof Error ? failed.error.message : '部分业务数据加载失败。';
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-negative/30 bg-[var(--negative-bg)] px-4 py-2.5 text-xs text-negative"
    >
      <span>{msg}</span>
      <Button
        variant="outline"
        className="min-h-7 h-7 px-2.5 text-xs"
        onClick={() => queries.filter((q) => q.isError).forEach((q) => void q.refetch())}
      >
        重新加载
      </Button>
    </div>
  );
}

export function pctChange(cur: number, prev: number) {
  if (!prev) return null;
  const pct = ((cur - prev) / Math.abs(prev)) * 100;
  return `${pct >= 0 ? '+' : '−'}${Math.abs(pct).toFixed(1)}%`;
}

export function RoleBanner({
  profile,
  role,
  badge,
  tone = 'indigo',
  summary,
}: {
  profile: Session;
  role: DemoRole;
  badge: string;
  tone?: 'indigo' | 'emerald' | 'amber' | 'rose' | 'slate';
  summary: string;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-2.5 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex size-5 items-center justify-center rounded-full bg-emphasis/12 text-[11px] font-semibold text-emphasis">
          {profile.name.slice(0, 1)}
        </span>
        <strong className="font-semibold text-foreground">
          {profile.name} · {roleNames[role]}专席
        </strong>
        <span className="crystal-tag" data-tone={tone}>
          {badge}
        </span>
      </div>
      <span className="text-muted-foreground">{summary}</span>
    </div>
  );
}

export function KpiCard({
  label,
  value,
  sub,
  pill,
  tone = 'indigo',
}: {
  label: string;
  value: string;
  sub: string;
  pill?: string | null;
  tone?: 'indigo' | 'emerald' | 'amber' | 'rose' | 'slate';
}) {
  const cardTone =
    tone === 'emerald' ? 'positive' : tone === 'rose' ? 'negative' : tone === 'amber' ? 'warning' : undefined;
  return (
    <div className="crystal-summary-card gap-1.5 px-4 py-3.5" data-tone={cardTone}>
      <div className="flex items-center justify-between gap-1.5">
        <span className="crystal-summary-label min-w-0 overflow-hidden text-ellipsis">
          <i className="crystal-summary-dot shrink-0" aria-hidden />
          <span className="truncate">{label}</span>
        </span>
        {pill && (
          <span className="crystal-tag shrink-0 whitespace-nowrap" data-tone={tone}>
            {pill}
          </span>
        )}
      </div>
      <strong className="crystal-summary-value tabular-nums">{value}</strong>
      <span className="crystal-summary-note" title={sub}>
        {sub}
      </span>
    </div>
  );
}
