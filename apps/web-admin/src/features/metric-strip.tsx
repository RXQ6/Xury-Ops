import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import type { SalesMetric, SalesOverview } from '../api/client';
import { dayValue } from './sales-values';

const currency = new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2});
export function amount(value:number,unit:SalesMetric['unit']){
  return unit==='percent'?currency.format(value)+'%':'¥'+currency.format(value);
}

function Sparkline({values}:{values:(number|null)[]}) {
  const valid=values.filter(v=>v!==null);
  if(valid.length<2)return null;
  const min=Math.min(...valid),span=Math.max(...valid)-min;
  const path=values.map((v,i)=>{
    if(v===null)return '';
    const x=2+i*84/(values.length-1);
    const y=span ? 28-23*(v-min)/span : 16;
    return (i&&values[i-1]!==null?'L':'M')+x.toFixed(2)+' '+y.toFixed(2);
  }).join(' ');
  return <svg viewBox="0 0 88 32" aria-hidden="true"><path d={path} stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round"/></svg>;
}

export function MetricStrip({data,selected,onSelect}:{data:SalesOverview;selected:string;onSelect:(id:string)=>void}) {
  return <div className="metric-strip">
    {data.metrics.map(metric=>{
      const previous=Number(metric.previous);
      const diff=Number(metric.current)-previous;
      const Icon=diff>0?ArrowUpRight:diff<0?ArrowDownRight:Minus;
      const change=metric.unit==='percent'? Math.abs(diff).toFixed(1)+' 个百分点'
        : previous ? Math.abs(diff/previous*100).toFixed(1)+'%' : '无可比基数';
      return <button type="button" key={metric.id} aria-pressed={selected===metric.id} onClick={()=>onSelect(metric.id)}>
        <span>{metric.label}</span>
        <strong>{amount(Number(metric.current),metric.unit)}</strong>
        <span className="metric-foot">
          <span className={diff>0?'text-positive':diff<0?'text-negative':'text-muted-foreground'}>
            <Icon size={14} aria-hidden/><span className="sr-only">{diff>0?'上升':diff<0?'下降':'持平'}</span>{change}
          </span>
          <Sparkline values={data.daily.current.map(day=>dayValue(day,metric))}/>
        </span>
      </button>;
    })}
  </div>;
}
