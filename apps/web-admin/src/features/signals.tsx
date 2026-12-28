import { ArrowRight, ChevronRight } from 'lucide-react';
import { XuryBot } from '../design/xury-bot';
import { Link } from 'react-router-dom';
import type { SalesOverview } from '../api/client';
import { ProfitBridge } from './profit-bridge';

export function Signals({
  data,
  scope,
  range,
  onInvestigate,
}: {
  data: SalesOverview;
  scope: string;
  range: string;
  onInvestigate?: (prompt: string) => void;
}) {
  const { operations: ops, metrics } = data;
  const delta = (id: string) => {
    const value = metrics.find((item) => item.id === id);
    return value ? Number(value.current) - Number(value.previous) : null;
  };
  const profit = delta('profit');
  const revenue = delta('revenue');
  const days = range === 'fortnight' ? 14 : 7;
  const prompt = `最近 ${days} 天利润为什么变化？`;

  const headline =
    revenue !== null && profit !== null
      ? revenue > 0 && profit < 0
        ? '收入增长，利润下滑'
        : profit > 0
          ? '经营贡献利润增长'
          : profit < 0
            ? '经营贡献利润下降'
            : '经营贡献利润持平'
      : '经营洞察';

  return (
    <aside className="signals-stack" aria-label="经营变化">
      <ProfitBridge data={data} />

      {ops && (
        <section className="side-card" aria-label="待办与信号">
          <div className="side-card-head">
            <h2>待办与信号</h2>
            <small>实时状态</small>
          </div>
          <div aria-label="运营信号" className="signal-list">
            <Link to={scope + '/inventory/risks'}>
              <span className="signal-dot" data-tone={ops.stockRisks > 0 ? 'warning' : 'positive'} aria-hidden />
              库存风险
              <b>{ops.stockRisks} 项</b>
              <ChevronRight size={14} aria-hidden />
            </Link>
            {ops.pendingOrders !== null && (
              <Link to={scope + '/orders?status=' + encodeURIComponent('待支付')}>
                <span className="signal-dot" data-tone={ops.pendingOrders > 0 ? 'accent' : 'positive'} aria-hidden />
                待支付订单
                <b>{ops.pendingOrders} 笔</b>
                <ChevronRight size={14} aria-hidden />
              </Link>
            )}
            {ops.roas !== null && (
              <Link to={scope + '/analytics/ads?window=' + range}>
                <span className="signal-dot" data-tone={Number(ops.roas) >= 2 ? 'positive' : 'negative'} aria-hidden />
                本期广告 ROAS
                <b>{ops.roas}</b>
                <ChevronRight size={14} aria-hidden />
              </Link>
            )}
          </div>
        </section>
      )}

      <div className="insight-banner">
        <div className="insight-banner-head">
          <XuryBot size={20} interactive />
          <span>{headline}</span>
        </div>
        {onInvestigate ? (
          <button
            type="button"
            className="insight-banner-action"
            onClick={() => onInvestigate(prompt)}
          >
            问经营助手 <ArrowRight size={12} aria-hidden />
          </button>
        ) : (
          <Link className="insight-banner-action" to={scope + '/agent?scenario=profit&window=' + range}>
            调查利润变化 <ArrowRight size={12} aria-hidden />
          </Link>
        )}
      </div>
    </aside>
  );
}
