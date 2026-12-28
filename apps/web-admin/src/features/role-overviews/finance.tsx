import { ArrowRight, CheckCircle2, FileSpreadsheet, Lock, ReceiptText } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { lazy, Suspense } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { getJson, type SalesOverview, type Shop } from '../../api/client';
import { money, type Session } from '../../api/commerce';
import { Button } from '../../design/ui/button';
import { Picker, periods } from '../../design/ui/select';
import { XuryBot } from '../../design/xury-bot';
import { ProfitBridge } from '../profit-bridge';
import { KpiCard, pctChange, QueryErrorNotice, RoleBanner, useResourceList } from './shared';
const ProfitDailyChart = lazy(() => import('../analytics-charts').then((m) => ({ default: m.ProfitDailyChart })));

/** 3. 财务人员（沈妍）：两期 P&L 损益核验、成本费用结构与订单资金对账台（只读审计） */
export function FinanceWorkbench({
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
  const [params, setParams] = useSearchParams();
  const range = params.get('window') === 'fortnight' ? 'fortnight' : 'week';
  const scope = '/shops/' + shop.id;

  const sales = useQuery({
    queryKey: ['sales', shop.id, range, false, 'finance'],
    queryFn: ({ signal }) => getJson<SalesOverview>(`/api/v1${scope}/metrics/sales?window=${range}`, signal),
  });
  const orders = useResourceList(shop.id, 'orders');
  const refunds = useResourceList(shop.id, 'refunds');
  const ads = useResourceList(shop.id, 'ads');

  const overview = sales.data;
  const orderRows = orders.data ?? [];
  const refundRows = refunds.data ?? [];
  const adRows = ads.data ?? [];

  const getM = (id: string) => overview?.metrics.find((m) => m.id === id);
  const gmvCur = Number(getM('gmv')?.current ?? 0);
  const gmvPrev = Number(getM('gmv')?.previous ?? 0);
  const revCur = Number(getM('revenue')?.current ?? 0);
  const revPrev = Number(getM('revenue')?.previous ?? 0);
  const grossCur = Number(getM('gross')?.current ?? 0);
  const grossPrev = Number(getM('gross')?.previous ?? 0);
  const profitCur = Number(getM('profit')?.current ?? 0);
  const profitPrev = Number(getM('profit')?.previous ?? 0);

  const cogsCur = revCur - grossCur;
  const cogsPrev = revPrev - grossPrev;
  const opexCur = grossCur - profitCur;
  const opexPrev = grossPrev - profitPrev;
  const discountCur = gmvCur - revCur;
  const discountPrev = gmvPrev - revPrev;

  const settledAmount = orderRows
    .filter((o) => ['已支付', '已履约'].includes(String(o.status)))
    .reduce((s, o) => s + Number(o.amount ?? 0), 0);
  const pendingReceivable = orderRows
    .filter((o) => o.status === '待支付')
    .reduce((s, o) => s + Number(o.amount ?? 0), 0);
  const totalRefunded = refundRows.reduce((s, r) => s + Number(r.amount ?? 0), 0);
  const totalAdSpend = adRows.reduce((s, a) => s + Number(a.spend ?? 0), 0);

  const pnlRows = [
    { code: '101', item: 'GMV 成交总额', cur: gmvCur, prev: gmvPrev, kind: 'normal' },
    { code: '102', item: '减：促销折扣与退货冲减', cur: -discountCur, prev: -discountPrev, kind: 'cost' },
    { code: '200', item: '一、净销售收入 (Net Revenue)', cur: revCur, prev: revPrev, kind: 'bold' },
    { code: '201', item: '减：商品销售成本 (COGS)', cur: -cogsCur, prev: -cogsPrev, kind: 'cost' },
    { code: '300', item: '二、综合毛利 (Gross Profit)', cur: grossCur, prev: grossPrev, kind: 'bold' },
    { code: '301', item: '减：广告投放及直接运营费用', cur: -opexCur, prev: -opexPrev, kind: 'cost' },
    { code: '400', item: '三、经营贡献利润 (Contribution Profit)', cur: profitCur, prev: profitPrev, kind: 'total' },
  ] as const;

  return (
    <div className="overview">
      <RoleBanner
        profile={profile}
        role="finance"
        badge="只读财务审计模式 · 防单据篡改"
        tone="emerald"
        summary="完整开放损益科目、订单收款、退款与广告花费核对权限；所有业务写操作已锁定以保障审计独立性"
      />
      <header className="overview-head">
        <div>
          <h1>财务损益与对账台</h1>
          <p>
            {shop.name} · 经营口径 v1 损益核算与订单资金对账 · {shop.currency ?? 'CNY'}
          </p>
        </div>
        <div className="period">
          <Picker
            variant="period"
            label="统计区间"
            value={range}
            options={periods}
            onChange={(v) =>
              setParams((prev) => {
                const next = new URLSearchParams(prev);
                next.set('window', v);
                return next;
              })
            }
          />
          {onInvestigate && (
            <Button
              variant="accent"
              className="min-h-8 h-8 px-3 text-xs"
              onClick={() => onInvestigate(`最近 ${range === 'fortnight' ? 14 : 7} 天利润为什么下降？`)}
            >
              <XuryBot size={17} />
              核验两期损益与成本证据
            </Button>
          )}
        </div>
      </header>

      <QueryErrorNotice queries={[sales, orders, refunds, ads]} />

      <div className="crystal-summary-strip mb-0">
        <KpiCard
          label="本期净销售收入"
          value={revCur ? money(revCur) : '—'}
          pill={pctChange(revCur, revPrev)}
          tone="indigo"
          sub={`对比期 ${money(revPrev)} · 折扣冲减 ${money(discountCur)}`}
        />
        <KpiCard
          label="综合毛利与毛利率"
          value={grossCur ? money(grossCur) : '—'}
          pill={revCur ? `毛利率 ${((grossCur / revCur) * 100).toFixed(1)}%` : null}
          tone="emerald"
          sub={`结转商品销售成本 (COGS) ${money(cogsCur)}`}
        />
        <KpiCard
          label="广告及直接运营费用"
          value={opexCur ? money(opexCur) : '—'}
          pill={revCur ? `费率 ${((opexCur / revCur) * 100).toFixed(1)}%` : null}
          tone="amber"
          sub={`含已归档计划投放消耗样本 ${money(totalAdSpend)}`}
        />
        <KpiCard
          label="贡献利润 / 退款"
          value={profitCur ? money(profitCur) : '—'}
          pill={pctChange(profitCur, profitPrev)}
          tone={profitCur >= profitPrev ? 'emerald' : 'rose'}
          sub={`实收订单 ${money(settledAmount)} · 累计退款 ${money(totalRefunded)}`}
        />
      </div>

      <div className="overview-body">
        <section className="trend-panel" aria-label="逐日毛利与贡献利润审计图">
          <header className="flex flex-wrap items-center justify-between gap-3 pb-3">
            <div>
              <h2>逐日毛利、贡献利润与净利率审计序列</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                {overview ? `${overview.currentLabel} 每日毛利结转与费用扣除后的净贡献表现` : '正在加载财务序列…'}
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                <i className="inline-block size-2.5 rounded-sm bg-[#10b981]" aria-hidden /> 毛利
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                <i className="inline-block size-2.5 rounded-sm bg-[#6366f1]" aria-hidden /> 贡献利润
              </span>
              <span className="inline-flex items-center gap-1.5">
                <i className="inline-block size-2 rounded-full bg-[#e11d48]" aria-hidden /> 贡献利润率
              </span>
            </div>
          </header>
          <figure className="relative h-[268px] min-w-0" aria-label="财务毛利与贡献利润趋势图">
            {overview?.daily.current.length ? (
              <Suspense fallback={<p className="grid h-full place-items-center text-sm text-muted-foreground">正在绘制损益序列…</p>}>
                <ProfitDailyChart days={overview.daily.current} dark={dark} />
              </Suspense>
            ) : (
              <p className="grid h-full place-items-center text-sm text-muted-foreground">暂无财务损益数据</p>
            )}
          </figure>
        </section>

        <aside className="signals-stack" aria-label="资金结算与损益桥接">
          {overview && <ProfitBridge data={overview} />}
          <section className="side-card">
            <div className="side-card-head">
              <h2>订单资金与退货对账单</h2>
              <small className="inline-flex items-center gap-1"><Lock size={11} aria-hidden /> 只读核验</small>
            </div>
            <div className="grid gap-2 text-xs">
              <Link
                to={`${scope}/orders`}
                className="flex items-center justify-between rounded-xl border border-border/70 bg-muted/35 px-3 py-2 hover:border-emphasis/40"
              >
                <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                  <CheckCircle2 size={13} className="text-positive" aria-hidden /> 已支付 / 已履约实收
                </span>
                <strong className="tabular-nums text-foreground">{money(settledAmount)}</strong>
              </Link>
              <Link
                to={`${scope}/orders?status=${encodeURIComponent('待支付')}`}
                className="flex items-center justify-between rounded-xl border border-border/70 bg-muted/35 px-3 py-2 hover:border-emphasis/40"
              >
                <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                  <ReceiptText size={13} className="text-amber-500" aria-hidden /> 待支付应收挂账
                </span>
                <strong className="tabular-nums text-foreground">{money(pendingReceivable)}</strong>
              </Link>
              <Link
                to={`${scope}/refunds`}
                className="flex items-center justify-between rounded-xl border border-border/70 bg-muted/35 px-3 py-2 hover:border-emphasis/40"
              >
                <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                  <FileSpreadsheet size={13} className="text-negative" aria-hidden /> 已登记退款冲减 ({refundRows.length} 笔)
                </span>
                <strong className="tabular-nums text-negative">−{money(totalRefunded)}</strong>
              </Link>
            </div>
          </section>
        </aside>
      </div>

      {overview && overview.metrics.length > 0 && (
        <section className="daily-panel" aria-label="两期经营损益科目核验表">
          <header className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <FileSpreadsheet size={15} className="text-emphasis" aria-hidden />
              两期经营损益科目对照表 (P&L Statement · {overview.currentLabel} vs {overview.comparisonLabel})
            </h2>
            <Link to={`${scope}/analytics/profit?window=${range}`} className="inline-flex items-center gap-1 text-xs font-medium text-emphasis hover:underline">
              打开瀑布图深度拆解 <ArrowRight size={12} aria-hidden />
            </Link>
          </header>
          <div className="overflow-x-auto">
            <table className="crystal-table">
              <thead>
                <tr>
                  <th>科目代码</th>
                  <th>损益核算科目</th>
                  <th className="text-right">本期金额 ({overview.currentLabel})</th>
                  <th className="text-right">对比期 ({overview.comparisonLabel})</th>
                  <th className="text-right">本期增减额</th>
                  <th className="text-right">占净收入比重</th>
                </tr>
              </thead>
              <tbody>
                {pnlRows.map((row) => {
                  const diff = row.cur - row.prev;
                  const share = revCur ? ((Math.abs(row.cur) / revCur) * 100).toFixed(1) + '%' : '—';
                  const strong = row.kind === 'bold' || row.kind === 'total';
                  return (
                    <tr key={row.code} className={row.kind === 'total' ? 'bg-emphasis/[0.04]' : undefined}>
                      <td><span className="crystal-code">{row.code}</span></td>
                      <td className={strong ? 'font-semibold text-foreground' : 'text-muted-foreground'}>{row.item}</td>
                      <td className={`text-right tabular-nums ${strong ? 'font-semibold text-foreground' : ''}`}>
                        {row.cur < 0 ? '−' + money(Math.abs(row.cur)) : money(row.cur)}
                      </td>
                      <td className="text-right tabular-nums text-muted-foreground">
                        {row.prev < 0 ? '−' + money(Math.abs(row.prev)) : money(row.prev)}
                      </td>
                      <td
                        className={`text-right font-medium tabular-nums ${
                          diff > 0 ? 'text-positive' : diff < 0 ? 'text-negative' : 'text-muted-foreground'
                        }`}
                      >
                        {diff > 0 ? '+' : diff < 0 ? '−' : ''}
                        {money(Math.abs(diff))}
                      </td>
                      <td className="text-right tabular-nums text-muted-foreground">{share}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
