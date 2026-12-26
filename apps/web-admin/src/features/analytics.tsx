import { useQuery } from '@tanstack/react-query';
import { lazy, Suspense } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { getJson, type SalesOverview } from '../api/client';
import { canRead, inventoryAvailable, money, type BusinessRecord } from '../api/commerce';
import { allRecords } from '../api/pages';
import { PageHeading, PageState } from '../design/module-ui';
import { Button } from '../design/ui/button';
import { Picker, periods } from '../design/ui/select';
import { BusinessList } from './commerce/list';
import type { Scope } from './commerce/records';
import './overview.css';
import './analytics.css';

const InventoryStatusChart = lazy(() => import('./analytics-charts').then((m) => ({ default: m.InventoryStatusChart })));
const InventorySkuChart = lazy(() => import('./analytics-charts').then((m) => ({ default: m.InventorySkuChart })));
const AdsCampaignChart = lazy(() => import('./analytics-charts').then((m) => ({ default: m.AdsCampaignChart })));
const AdsDailyWaveChart = lazy(() => import('./analytics-charts').then((m) => ({ default: m.AdsDailyWaveChart })));

export function AnalyticsFocus({ scope, kind, dark = false }: { scope: Scope; kind: 'inventory' | 'ads'; dark?: boolean }) {
  const inventory = kind === 'inventory';
  const title = inventory ? '库存风险分析' : '广告经营分析';
  const [params, setParams] = useSearchParams();
  const range = params.get('window') === 'fortnight' ? 'fortnight' : 'week';

  const query = useQuery({
    queryKey: ['business', scope.shopId, kind, 'analytics', inventory ? null : range],
    enabled: canRead(scope.profile.role, kind),
    queryFn: async ({ signal }) => {
      if (inventory) {
        return {
          mode: 'inventory' as const,
          inventoryItems: await allRecords(scope.shopId, kind, signal),
          adItems: [] as { id: string; name: string; spend: number; revenue: number; status: string }[],
          dailySeries: [] as { date: string; spend: number | null; revenue: number | null }[],
          coverage: '',
        };
      }
      const [stats, days] = await Promise.all([
        getJson<SalesOverview>('/api/v1/shops/' + scope.shopId + '/metrics/sales?window=' + range, signal),
        allRecords(scope.shopId, 'ad-days', signal),
      ]);
      const dates = new Set(stats.daily.current.map((day) => day.date));
      const covered = new Set<string>();
      const totals = new Map<string, { id: string; name: string; spend: number; revenue: number; status: string }>();
      const dailyMap = new Map<string, { spend: number; revenue: number }>();

      for (const day of days) {
        const date = String(day.date);
        if (!dates.has(date)) continue;
        covered.add(date);
        const id = String(day.campaignId);
        const item = totals.get(id) ?? { id, name: String(day.name), spend: 0, revenue: 0, status: '' };
        item.spend += Number(day.spend);
        item.revenue += Number(day.revenue);
        totals.set(id, item);

        const dm = dailyMap.get(date) ?? { spend: 0, revenue: 0 };
        dm.spend += Number(day.spend);
        dm.revenue += Number(day.revenue);
        dailyMap.set(date, dm);
      }

      const dailySeries = stats.daily.current.map((day) => {
        const hit = dailyMap.get(day.date);
        return { date: day.date, spend: hit ? hit.spend : null, revenue: hit ? hit.revenue : null };
      });

      return {
        mode: 'ads' as const,
        inventoryItems: [] as BusinessRecord[],
        adItems: [...totals.values()],
        dailySeries,
        coverage: stats.currentLabel + ' · 有记录 ' + covered.size + ' / ' + dates.size + ' 天 · 仅汇总已记录的广告归因收入与消耗。',
      };
    },
  });

  if (!canRead(scope.profile.role, kind)) return <PageState kind="error" message="当前角色无权访问此模块。" />;
  if (query.isPending) return <PageState kind="loading" message="正在读取分析数据…" />;
  if (query.isError) return <PageState kind="error" message={query.error.message} retry={() => void query.refetch()} />;

  const invItems = query.data.inventoryItems;
  const adItems = query.data.adItems;
  const count = inventory ? invItems.length : adItems.length;
  const spend = adItems.reduce((sum, item) => sum + Number(item.spend ?? 0), 0);
  const revenue = adItems.reduce((sum, item) => sum + Number(item.revenue ?? 0), 0);
  const roasText = spend ? (revenue / spend).toFixed(2) : '—';

  const statusGroups: { label: string; count: number; tone: 'negative' | 'positive' | 'warning' }[] = [
    { label: '缺货风险', count: invItems.filter((item) => item.status === '缺货风险').length, tone: 'negative' },
    { label: '正常', count: invItems.filter((item) => item.status === '正常').length, tone: 'positive' },
    { label: '数据待补充', count: invItems.filter((item) => item.status === '数据待补充').length, tone: 'warning' },
  ];

  const skuSeries = inventory
    ? [...invItems]
        .map((it) => ({
          name: String(it.name ?? it.skuId ?? ''),
          available: inventoryAvailable(it),
          reserved: Number(it.reserved ?? 0),
          dailySales: Number(it.dailySales ?? 0),
        }))
        .sort((a, b) => {
          const ca = a.dailySales > 0 ? a.available / a.dailySales : 9999;
          const cb = b.dailySales > 0 ? b.available / b.dailySales : 9999;
          return ca - cb;
        })
    : [];

  return (
    <div className="analytics-page">
      <PageHeading title={title} description={inventory ? '以可售库存、日均销量与采购提前期判断风险。' : query.data.coverage}>
        {!inventory && (
          <Picker
            variant="period"
            label="广告统计区间"
            value={range}
            options={periods}
            onChange={(value) => {
              const next = new URLSearchParams(params);
              next.set('window', value);
              setParams(next);
            }}
          />
        )}
        <Button asChild>
          <Link to={'/shops/' + scope.shopId + '/agent?scenario=' + kind + (inventory ? '' : '&window=' + range)}>
            发起调查
          </Link>
        </Button>
      </PageHeading>

      {!count ? (
        <PageState kind="empty" message={inventory ? '当前店铺暂无分析记录。' : '所选区间内暂无广告日记录。'} />
      ) : inventory ? (
        <div className="analytics-grid-half">
          <section className="analytics-card" aria-label="风险分布">
            <div className="analytics-card-head">
              <div>
                <h2>风险分布</h2>
                <p>共 {invItems.length} 条库存记录</p>
              </div>
            </div>
            <div className="analytics-chart-box short">
              <Suspense fallback={<p role="status" className="grid h-full place-items-center text-xs text-muted-foreground">正在绘制图表…</p>}>
                <InventoryStatusChart groups={statusGroups} dark={dark} />
              </Suspense>
            </div>
          </section>
          <section className="analytics-card" aria-label="低覆盖 SKU 结构">
            <div className="analytics-card-head">
              <div>
                <h2>低覆盖 SKU 库存结构</h2>
                <p>可售 + 预占堆叠柱（按覆盖天数升序）</p>
              </div>
              <div className="analytics-legend">
                <span><i className="analytics-swatch" style={{ background: '#4f46e5' }} />可售</span>
                <span><i className="analytics-swatch" style={{ background: '#f59e0b' }} />预占</span>
              </div>
            </div>
            <div className="analytics-chart-box short">
              <Suspense fallback={<p role="status" className="grid h-full place-items-center text-xs text-muted-foreground">正在绘制图表…</p>}>
                <InventorySkuChart items={skuSeries} dark={dark} />
              </Suspense>
            </div>
          </section>
        </div>
      ) : (
        <>
          <div className="analytics-kpis">
            <div className="analytics-kpi">
              <span className="analytics-kpi-label">区间消耗</span>
              <div className="analytics-kpi-val"><strong>{money(spend)}</strong></div>
              <small>仅含区间内已记录投放日</small>
            </div>
            <div className="analytics-kpi">
              <span className="analytics-kpi-label">归因收入</span>
              <div className="analytics-kpi-val"><strong>{money(revenue)}</strong></div>
              <small>与店铺销售收入独立口径</small>
            </div>
            <div className="analytics-kpi">
              <span className="analytics-kpi-label">汇总投放回报</span>
              <div className="analytics-kpi-val">
                <strong>ROAS {roasText}</strong>
                <span className="delta-pill" data-tone={Number(roasText) >= 2 ? 'positive' : 'negative'}>
                  目标 2.00
                </span>
              </div>
              <small>{money(spend)} 已消耗 · {money(revenue)} 归因收入</small>
            </div>
          </div>
          <div className="analytics-grid-half">
            <section className="analytics-card" aria-label="计划消耗分布">
              <div className="analytics-card-head">
                <div>
                  <h2>计划消耗与归因收入</h2>
                  <p>立体双柱 + ROAS 波浪线（虚线为目标 2.0x）</p>
                </div>
                <div className="analytics-legend">
                  <span><i className="analytics-swatch" style={{ background: '#4f46e5' }} />消耗</span>
                  <span><i className="analytics-swatch" style={{ background: '#10b981' }} />归因收入</span>
                  <span><i className="analytics-swatch-line" style={{ background: '#f59e0b' }} />ROAS</span>
                </div>
              </div>
              <div className="analytics-chart-box">
                <Suspense fallback={<p role="status" className="grid h-full place-items-center text-xs text-muted-foreground">正在绘制图表…</p>}>
                  <AdsCampaignChart
                    items={adItems.map((it) => ({ name: it.name, spend: it.spend, revenue: it.revenue }))}
                    dark={dark}
                  />
                </Suspense>
              </div>
            </section>
            <section className="analytics-card" aria-label="每日投放趋势">
              <div className="analytics-card-head">
                <div>
                  <h2>每日投放趋势</h2>
                  <p>缺记录日期保留断点，不补零误导</p>
                </div>
                <div className="analytics-legend">
                  <span><i className="analytics-swatch-line" style={{ background: '#10b981' }} />归因收入</span>
                  <span><i className="analytics-swatch-line" style={{ background: '#4f46e5' }} />消耗</span>
                </div>
              </div>
              <div className="analytics-chart-box">
                <Suspense fallback={<p role="status" className="grid h-full place-items-center text-xs text-muted-foreground">正在绘制图表…</p>}>
                  <AdsDailyWaveChart series={query.data.dailySeries} dark={dark} />
                </Suspense>
              </div>
            </section>
          </div>
        </>
      )}

      <BusinessList {...scope} resource={kind} embedded title={inventory ? '库存风险明细' : '广告计划明细 · 累计数据'} />
    </div>
  );
}
