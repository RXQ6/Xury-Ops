import { ArrowRight, Package, Plus, ShoppingBag, Sparkles } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { lazy, Suspense } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { getJson, type SalesOverview, type Shop } from '../../api/client';
import { inventoryAvailable, money, type BusinessRecord, type Session } from '../../api/commerce';
import { Button } from '../../design/ui/button';
import { Picker, periods } from '../../design/ui/select';
import { XuryBot } from '../../design/xury-bot';
import { KpiCard, pctChange, QueryErrorNotice, RoleBanner, useResourceList } from './shared';
import { getProductMedia } from '../commerce/product-media';
const SalesComboChart = lazy(() => import('../analytics-charts').then((m) => ({ default: m.SalesComboChart })));

/** 1. 运营人员（陈晨）：交易履约、商品上架与促销转化工作台 */
export function OperatorWorkbench({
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
    queryKey: ['sales', shop.id, range, false, 'operator'],
    queryFn: ({ signal }) => getJson<SalesOverview>(`/api/v1${scope}/metrics/sales?window=${range}`, signal),
  });
  const products = useResourceList(shop.id, 'products');
  const skus = useResourceList(shop.id, 'skus');
  const orders = useResourceList(shop.id, 'orders');
  const refunds = useResourceList(shop.id, 'refunds');
  const promotions = useResourceList(shop.id, 'promotions');
  const inventory = useResourceList(shop.id, 'inventory');

  const overview = sales.data;
  const productRows = products.data ?? [];
  const skuRows = skus.data ?? [];
  const orderRows = orders.data ?? [];
  const refundRows = refunds.data ?? [];
  const promoRows = promotions.data ?? [];
  const invRows = inventory.data ?? [];
  const skuByProduct = new Map<string, BusinessRecord[]>();
  for (const sku of skuRows) {
    const pid = String(sku.productId ?? '');
    if (!pid) continue;
    const list = skuByProduct.get(pid) ?? [];
    list.push(sku);
    skuByProduct.set(pid, list);
  }

  const gmvMetric = overview?.metrics.find((m) => m.id === 'gmv');
  const revMetric = overview?.metrics.find((m) => m.id === 'revenue');
  const onSaleCount = productRows.filter((p) => p.status === '在售').length;
  const draftCount = productRows.filter((p) => p.status === '草稿').length;
  const pendingOrders = orderRows.filter((o) => o.status === '待支付');
  const pendingRefunds = refundRows.filter((r) => r.status === '待验收');
  const activePromos = promoRows.filter((p) => p.status === '进行中');
  const promoBudget = activePromos.reduce((s, p) => s + Number(p.discount ?? 0), 0);

  if (!sales.isPending && overview && !overview.metrics.length && !productRows.length) {
    return (
      <div className="overview">
        <RoleBanner
          profile={profile}
          role="operator"
          badge="一线交易与活动执行"
          summary="管理商品上下架、订单支付履约与促销活动执行"
        />
        <header className="overview-head">
          <div>
            <h1>运营工作台</h1>
            <p>{shop.name} · 交易履约与商品活动视图</p>
          </div>
        </header>
        <p className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
          该店铺在所选区间没有经营数据。
        </p>
      </div>
    );
  }

  return (
    <div className="overview">
      <RoleBanner
        profile={profile}
        role="operator"
        badge="商品 · 订单 · 活动可写"
        summary="聚焦一线 GMV 成交转化、待处理订单队列与在售商品库存协同（已隐藏后台治理与成员配置）"
      />
      <header className="overview-head">
        <div>
          <h1>运营工作台</h1>
          <p>
            {shop.name} · 交易成交、待办履约与在售商品联动 · {shop.currency ?? 'CNY'}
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
              onClick={() => onInvestigate(`最近 ${range === 'fortnight' ? 14 : 7} 天销售收入增长但利润为什么变化？`)}
            >
              <XuryBot size={17} />
              诊断店铺转化与利润
            </Button>
          )}
        </div>
      </header>

      <QueryErrorNotice queries={[sales, products, skus, orders, refunds, promotions, inventory]} />

      <div className="crystal-summary-strip mb-0">
        <KpiCard
          label="本期 GMV 成交总额"
          value={gmvMetric ? money(gmvMetric.current) : '—'}
          pill={gmvMetric ? pctChange(Number(gmvMetric.current), Number(gmvMetric.previous)) : null}
          tone="indigo"
          sub={revMetric ? `净销售收入 ${money(revMetric.current)}（扣除退货折扣）` : '实时成交汇总'}
        />
        <KpiCard
          label="在售商品 / 商品池"
          value={`${onSaleCount} / ${productRows.length} 款`}
          pill={draftCount > 0 ? `${draftCount} 款草稿` : '全量上架'}
          tone="emerald"
          sub="支持直接新建商品、改价及调整上下架状态"
        />
        <KpiCard
          label="订单履约与退货"
          value={`${pendingOrders.length} 笔待付`}
          pill={pendingRefunds.length > 0 ? `${pendingRefunds.length} 待验` : '0 积压'}
          tone={pendingOrders.length > 0 ? 'amber' : 'emerald'}
          sub={`本页累计 ${orderRows.length} 笔订单 · 支持确认支付与履约`}
        />
        <KpiCard
          label="进行中促销活动"
          value={`${activePromos.length} 场活跃`}
          pill={promoBudget > 0 ? `补贴 ${money(promoBudget)}` : '常规日销'}
          tone="rose"
          sub={activePromos[0] ? `当前主打：${String(activePromos[0].name)}` : '可前往营销模块创建新满减'}
        />
      </div>

      <div className="overview-body">
        <section className="trend-panel" aria-label="GMV与净销售收入脉冲">
          <header className="flex flex-wrap items-center justify-between gap-3 pb-3">
            <div>
              <h2>GMV 成交与净收入逐日脉冲</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                {overview ? `${overview.currentLabel} 每日成交规模与综合毛利率走势` : '正在加载成交序列…'}
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                <i className="inline-block size-2.5 rounded-sm bg-[#6366f1]" aria-hidden /> GMV
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                <i className="inline-block size-2.5 rounded-sm bg-[#10b981]" aria-hidden /> 净收入
              </span>
              <span className="inline-flex items-center gap-1.5">
                <i className="inline-block size-2 rounded-full bg-[#f59e0b]" aria-hidden /> 毛利率
              </span>
            </div>
          </header>
          <figure className="relative h-[268px] min-w-0" aria-label="运营成交趋势图">
            {overview?.daily.current.length ? (
              <Suspense fallback={<p className="grid h-full place-items-center text-sm text-muted-foreground">正在绘制成交趋势…</p>}>
                <SalesComboChart days={overview.daily.current} dark={dark} />
              </Suspense>
            ) : (
              <p className="grid h-full place-items-center text-sm text-muted-foreground">正在加载成交趋势…</p>
            )}
          </figure>
        </section>

        <aside className="signals-stack" aria-label="运营今日执行队列">
          <section className="side-card">
            <div className="side-card-head">
              <h2>一线订单与活动队列</h2>
              <small>可直接执行</small>
            </div>
            <div className="grid gap-2.5">
              {orderRows.slice(0, 3).map((ord) => (
                <Link
                  key={ord.id}
                  to={`${scope}/orders/${ord.id}`}
                  className="flex items-center justify-between gap-2 rounded-xl border border-border/70 bg-muted/35 px-3 py-2 text-xs transition hover:border-emphasis/40 hover:bg-muted/70"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-semibold text-foreground">
                      <ShoppingBag size={13} className="text-emphasis" aria-hidden />
                      <span className="truncate">{String(ord.name)} × {String(ord.quantity)}</span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">{ord.id} · {String(ord.createdAt)}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <strong>{money(ord.amount)}</strong>
                    <span className="crystal-tag" data-tone={ord.status === '待支付' ? 'amber' : 'emerald'}>
                      {String(ord.status)}
                    </span>
                  </div>
                </Link>
              ))}
              {activePromos.map((pm) => (
                <Link
                  key={pm.id}
                  to={`${scope}/marketing/promotions/${pm.id}`}
                  className="flex items-center justify-between gap-2 rounded-xl border border-border/70 bg-muted/35 px-3 py-2 text-xs transition hover:border-emphasis/40 hover:bg-muted/70"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-semibold text-foreground">
                      <Sparkles size={13} className="text-amber-500" aria-hidden />
                      <span className="truncate">{String(pm.name)}</span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {String(pm.start)} 至 {String(pm.end)} · {String(pm.funding)}出资
                    </p>
                  </div>
                  <span className="crystal-tag" data-tone="indigo">优惠 {money(pm.discount)}</span>
                </Link>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button asChild variant="primary" className="min-h-8 h-8 flex-1 text-xs">
                <Link to={`${scope}/orders/new`}>
                  <Plus size={13} aria-hidden /> 新建订单
                </Link>
              </Button>
              <Button asChild variant="outline" className="min-h-8 h-8 flex-1 text-xs">
                <Link to={`${scope}/products/new`}>
                  <Package size={13} aria-hidden /> 上架新商品
                </Link>
              </Button>
            </div>
          </section>
        </aside>
      </div>

      <section className="daily-panel" aria-label="热销商品与可售库存联动">
        <header className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Package size={15} className="text-emphasis" aria-hidden />
            重点商品货盘与可售库存协同
          </h2>
          <Link to={`${scope}/products`} className="inline-flex items-center gap-1 text-xs font-medium text-emphasis hover:underline">
            管理全部商品 ({productRows.length}) <ArrowRight size={12} aria-hidden />
          </Link>
        </header>
        <div className="overflow-x-auto">
          <table className="crystal-table">
            <thead>
              <tr>
                <th>商品</th>
                <th>分类</th>
                <th>参考售价</th>
                <th>关联可售库存</th>
                <th>状态</th>
                <th>快捷操作</th>
              </tr>
            </thead>
            <tbody>
              {productRows.slice(0, 6).map((prod) => {
                const media = getProductMedia(prod);
                const linkedSkuIds = new Set((skuByProduct.get(prod.id) ?? []).map((s) => String(s.id)));
                const matchedStocks = linkedSkuIds.size
                  ? invRows.filter((item) => linkedSkuIds.has(String(item.skuId)))
                  : invRows.filter((item) => item.name === prod.name);
                const stock = matchedStocks[0];
                const avail = matchedStocks.length
                  ? matchedStocks.reduce((sum, item) => sum + inventoryAvailable(item), 0)
                  : null;
                return (
                  <tr key={prod.id}>
                    <td>
                      <div className="flex items-center gap-2.5">
                        {media.image && (
                          <img
                            src={media.image}
                            alt=""
                            loading="lazy"
                            className="size-9 rounded-lg border border-border/60 object-cover"
                          />
                        )}
                        <div>
                          <Link to={`${scope}/products/${prod.id}`} className="font-semibold text-foreground hover:text-emphasis">
                            {String(prod.name)}
                          </Link>
                          <p className="text-[11px] text-muted-foreground">{media.tagline}</p>
                        </div>
                      </div>
                    </td>
                    <td>{String(prod.categoryName ?? prod.category)}</td>
                    <td className="font-semibold tabular-nums">{money(prod.price)}</td>
                    <td className="tabular-nums">
                      {avail !== null ? (
                        <span className={avail <= 20 ? 'font-semibold text-negative' : 'text-foreground'}>
                          {avail} 件 ({String(stock?.warehouse)})
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td>
                      <span
                        className="crystal-tag"
                        data-tone={prod.status === '在售' ? 'emerald' : prod.status === '草稿' ? 'amber' : 'slate'}
                      >
                        {String(prod.status)}
                      </span>
                    </td>
                    <td>
                      <Link to={`${scope}/products/${prod.id}/edit`} className="text-xs font-medium text-emphasis hover:underline">
                        编辑商品
                      </Link>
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
