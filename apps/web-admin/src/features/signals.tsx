import { ArrowRight, Boxes, ChevronRight, Megaphone, ShoppingBag, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { SalesOverview } from '../api/client';
import { amount } from './metric-strip';

export function Signals({data,scope,range}:{data:SalesOverview;scope:string;range:string}) {
  const {operations:ops,metrics}=data;
  const delta=(id:string)=>{
    const value=metrics.find(item=>item.id===id);
    return value ? Number(value.current)-Number(value.previous) : null;
  };
  const profit=delta('profit'), revenue=delta('revenue');
  const change=(value:number)=>value===0?'持平':(value>0?'增加 ':'减少 ')+amount(Math.abs(value),'CNY');
  return <aside className="signals" aria-label="经营变化">
    <div className="signal-summary">
      <h2><Sparkles size={16} aria-hidden/>经营洞察</h2>
      {revenue!==null&&profit!==null&&<>
        <strong>{revenue>0&&profit<0?'收入增长，利润下滑':profit>0?'经营贡献利润增长':profit<0?'经营贡献利润下降':'经营贡献利润持平'}</strong>
        <p>较对比期，净销售收入{change(revenue)}，经营贡献利润{change(profit)}。</p>
      </>}
      <Link to={scope+'/agent?scenario=profit&window='+range}>调查利润变化 <ArrowRight size={14}/></Link>
    </div>
    {ops&&<div aria-label="运营信号" className="signal-list">
      <Link to={scope+'/inventory/risks'}><Boxes size={16}/>库存风险<b>{ops.stockRisks} 项</b><ChevronRight size={14}/></Link>
      {ops.pendingOrders!==null&&<Link to={scope+'/orders?status='+encodeURIComponent('待支付')}><ShoppingBag size={16}/>待支付订单<b>{ops.pendingOrders} 笔</b><ChevronRight size={14}/></Link>}
      {ops.roas!==null&&<Link to={scope+'/analytics/ads?window='+range}><Megaphone size={16}/>本期广告 ROAS<b>{ops.roas}</b><ChevronRight size={14}/></Link>}
    </div>}
  </aside>;
}
