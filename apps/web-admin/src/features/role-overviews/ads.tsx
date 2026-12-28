import { ArrowRight, ArrowUpRight, Megaphone, TrendingUp } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { Link } from 'react-router-dom';
import type { Shop } from '../../api/client';
import { money, type Session } from '../../api/commerce';
import { Button } from '../../design/ui/button';
import { XuryBot } from '../../design/xury-bot';
import { KpiCard, QueryErrorNotice, RoleBanner, useResourceList } from './shared';
const AdsCampaignChart = lazy(() => import('../analytics-charts').then((m) => ({ default: m.AdsCampaignChart })));

/** 4. 广告运营（陆川）：分计划消耗归因、ROAS 达标诊断与预算提案工作台 */
export function AdsWorkbench({
  shop,
  profile,
  dark,
  onInvestigate,
}: {
  shop: Shop;
  profile: Session;
  dark: boolean;
  onInvestigate?: (prompt: string) => void;
}) {
  const scope = '/shops/' + shop.id;
  const ads = useResourceList(shop.id, 'ads');
  const adDays = useResourceList(shop.id, 'ad-days');
  const approvals = useResourceList(shop.id, 'approvals');

  const campaigns = ads.data ?? [];
  const dayRows = adDays.data ?? [];
  const budgetApprovals = (approvals.data ?? []).filter((a) => a.kind === 'budget');

  const totalSpend = campaigns.reduce((s, c) => s + Number(c.spend ?? 0), 0);
  const totalRevenue = campaigns.reduce((s, c) => s + Number(c.revenue ?? 0), 0);
  const totalBudget = campaigns.reduce((s, c) => s + Number(c.budget ?? 0), 0);
  const totalClicks = dayRows.reduce((s, d) => s + Number(d.clicks ?? 0), 0);
  const totalConversions = dayRows.reduce((s, d) => s + Number(d.conversions ?? 0), 0);
  const blendedRoasNum = totalSpend > 0 ? totalRevenue / totalSpend : null;
  const blendedRoas = blendedRoasNum !== null ? blendedRoasNum.toFixed(2) : '—';
  const avgCpa = totalConversions > 0 ? totalSpend / totalConversions : 0;
  const cvr = totalClicks > 0 ? ((totalConversions / totalClicks) * 100).toFixed(1) : '0.0';
  const rankedCampaigns = [...campaigns]
    .filter((c) => Number(c.spend ?? 0) > 0 && Number.isFinite(Number(c.roas)))
    .sort((a, b) => Number(b.roas) - Number(a.roas));
  const bestCamp = rankedCampaigns[0];
  const worstCamp = rankedCampaigns.length > 1 ? rankedCampaigns[rankedCampaigns.length - 1] : undefined;
  const roasSummary = bestCamp
    ? worstCamp
      ? `${String(bestCamp.name)} (${String(bestCamp.roas)}x) 领跑 · ${String(worstCamp.name)} (${String(worstCamp.roas)}x) 待优化`
      : `当前领先计划：${String(bestCamp.name)} (${String(bestCamp.roas)}x)`
    : '暂无已产生的计划消耗样本';

  const chartItems = campaigns.map((c) => ({
    name: String(c.name),
    spend: Number(c.spend ?? 0),
    revenue: Number(c.revenue ?? 0),
  }));

  return (
    <div className="overview">
      <RoleBanner
        profile={profile}
        role="ads"
        badge="投放归因与预算提案专席"
        tone="indigo"
        summary="聚焦广告计划消耗、归因收入、点击转化漏斗与日预算调优提案（已按权限隔离客户名录与订单收银明细）"
      />
      <header className="overview-head">
        <div>
          <h1>广告投放工作台</h1>
          <p>{shop.name} · 计划级 ROAS 归因诊断、转化成本核算与预算审批闭环</p>
        </div>
        <div className="period">
          <Button asChild variant="outline" className="min-h-8 h-8 px-3 text-xs">
            <Link to={`${scope}/marketing/ads`}>
              <Megaphone size={14} aria-hidden /> 管理广告计划
            </Link>
          </Button>
          {onInvestigate && (
            <Button
              variant="accent"
              className="min-h-8 h-8 px-3 text-xs"
              onClick={() => onInvestigate('广告计划的 ROAS 表现如何？')}
            >
              <XuryBot size={17} />
              诊断广告计划 ROAS
            </Button>
          )}
        </div>
      </header>

      <QueryErrorNotice queries={[ads, adDays, approvals]} />

      <div className="crystal-summary-strip mb-0">
        <KpiCard
          label="累计广告消耗"
          value={money(totalSpend)}
          pill={`${campaigns.length} 计划在投`}
          tone="indigo"
          sub={`当前日预算总额度 ${money(totalBudget)} / 日`}
        />
        <KpiCard
          label="广告归因收入"
          value={money(totalRevenue)}
          pill={`+${money(Math.max(0, totalRevenue - totalSpend))}`}
          tone="emerald"
          sub="基于模拟推广归因周期内的直接成交金额统计"
        />
        <KpiCard
          label="综合广告 ROAS"
          value={blendedRoasNum === null ? '—' : `${blendedRoas}x`}
          pill={
            blendedRoasNum === null ? '暂无消耗' : blendedRoasNum >= 2 ? '达标 ≥2.0x' : '低于 2.0x'
          }
          tone={blendedRoasNum === null ? 'slate' : blendedRoasNum >= 2 ? 'emerald' : 'rose'}
          sub={roasSummary}
        />
        <KpiCard
          label="转化效率 (CPA)"
          value={`${totalConversions} 次转化`}
          pill={`CVR ${cvr}%`}
          tone="amber"
          sub={`累计 ${totalClicks} 次点击 · 单次转化成本 ${money(avgCpa)}`}
        />
      </div>

      <div className="overview-body">
        <section className="trend-panel" aria-label="广告计划消耗与归因收入对比">
          <header className="flex flex-wrap items-center justify-between gap-3 pb-3">
            <div>
              <h2>在投计划消耗 vs 归因收入与 ROAS 达标线</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                对比各计划累计花费与归因产出，虚线标注团队 2.0x 盈亏平衡目标线
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                <i className="inline-block size-2.5 rounded-sm bg-[#6366f1]" aria-hidden /> 消耗
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                <i className="inline-block size-2.5 rounded-sm bg-[#10b981]" aria-hidden /> 归因收入
              </span>
              <span className="inline-flex items-center gap-1.5">
                <i className="inline-block size-2 rounded-full bg-[#f59e0b]" aria-hidden /> ROAS
              </span>
            </div>
          </header>
          <figure className="relative h-[268px] min-w-0" aria-label="广告计划ROAS对比图">
            {chartItems.length ? (
              <Suspense fallback={<p className="grid h-full place-items-center text-sm text-muted-foreground">正在绘制投放对比…</p>}>
                <AdsCampaignChart items={chartItems} dark={dark} />
              </Suspense>
            ) : (
              <p className="grid h-full place-items-center text-sm text-muted-foreground">暂无广告计划数据</p>
            )}
          </figure>
        </section>

        <aside className="signals-stack" aria-label="计划调优与预算审批进度">
          <section className="side-card">
            <div className="side-card-head">
              <h2>计划效率分层与调预算</h2>
              <small>提案经店长审批生效</small>
            </div>
            <div className="grid gap-2.5">
              {campaigns.map((camp) => {
                const roasNum = Number(camp.roas ?? 0);
                const healthy = roasNum >= 2;
                return (
                  <Link
                    key={camp.id}
                    to={`${scope}/marketing/ads/${camp.id}`}
                    className="rounded-xl border border-border/75 bg-muted/35 p-3 text-xs transition hover:border-emphasis/45 hover:bg-muted/70"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
                        <TrendingUp size={13} className={healthy ? 'text-positive' : 'text-amber-500'} aria-hidden />
                        {String(camp.name)}
                      </span>
                      <span className="crystal-tag" data-tone={healthy ? 'emerald' : 'rose'}>
                        ROAS {String(camp.roas)}x
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-muted-foreground">
                      <span>日预算 {money(camp.budget)} · 消耗 {money(camp.spend)}</span>
                      <span className="inline-flex items-center gap-0.5 font-medium text-emphasis">
                        提交预算提案 <ArrowUpRight size={11} aria-hidden />
                      </span>
                    </div>
                  </Link>
                );
              })}

              {budgetApprovals.slice(0, 2).map((ap) => (
                <Link
                  key={ap.id}
                  to={`${scope}/approvals/${ap.id}`}
                  className="flex items-center justify-between gap-2 rounded-xl border border-border/60 bg-card/55 px-3 py-2 text-xs hover:border-emphasis/40"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-foreground">{String(ap.name)}</div>
                    <p className="text-[11px] text-muted-foreground">
                      {money(ap.before)} → {money(ap.after)}
                    </p>
                  </div>
                  <span
                    className="crystal-tag"
                    data-tone={ap.status === '待核对' || ap.status === '待审批' ? 'amber' : 'slate'}
                  >
                    {String(ap.status)}
                  </span>
                </Link>
              ))}
            </div>
          </section>
        </aside>
      </div>

      <section className="daily-panel" aria-label="分日广告投放与转化归因明细">
        <header className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Megaphone size={15} className="text-emphasis" aria-hidden />
            广告计划分日消耗与转化样本明细
          </h2>
          <Link to={`${scope}/marketing/ad-days`} className="inline-flex items-center gap-1 text-xs font-medium text-emphasis hover:underline">
            查看全部广告日统计 ({dayRows.length}) <ArrowRight size={12} aria-hidden />
          </Link>
        </header>
        <div className="overflow-x-auto">
          <table className="crystal-table">
            <thead>
              <tr>
                <th>投放日期</th>
                <th>广告计划</th>
                <th className="text-right">当日消耗</th>
                <th className="text-right">归因收入</th>
                <th className="text-right">点击 / 转化</th>
                <th className="text-right">单次转化成本 (CPA)</th>
                <th>当日 ROAS</th>
              </tr>
            </thead>
            <tbody>
              {[...dayRows]
                .sort((a, b) => String(b.date).localeCompare(String(a.date)))
                .slice(0, 8)
                .map((d) => {
                  const spend = Number(d.spend ?? 0);
                  const rev = Number(d.revenue ?? 0);
                  const conv = Number(d.conversions ?? 0);
                  const roas = spend > 0 ? rev / spend : 0;
                  return (
                    <tr key={d.id}>
                      <td className="font-medium tabular-nums">{String(d.date)}</td>
                      <td>
                        <Link
                          to={`${scope}/marketing/ads/${String(d.campaignId)}`}
                          className="font-semibold text-foreground hover:text-emphasis"
                        >
                          {String(d.name)}
                        </Link>
                      </td>
                      <td className="text-right tabular-nums">{money(spend)}</td>
                      <td className="text-right font-semibold tabular-nums">{money(rev)}</td>
                      <td className="text-right tabular-nums text-muted-foreground">
                        {String(d.clicks)} 次 / <strong className="text-foreground">{conv} 单</strong>
                      </td>
                      <td className="text-right tabular-nums text-muted-foreground">
                        {conv > 0 ? money(spend / conv) : '—'}
                      </td>
                      <td>
                        <span className="crystal-tag" data-tone={roas >= 2 ? 'emerald' : 'rose'}>
                          {roas.toFixed(2)}x
                        </span>
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
