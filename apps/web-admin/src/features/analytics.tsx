import { useQuery } from '@tanstack/react-query';
import { getJson, type SalesOverview } from '../api/client';
import { Link, useSearchParams } from 'react-router-dom';
import { allRecords } from '../api/pages';
import { money, canRead } from '../api/commerce';
import { Button } from '../design/ui/button';
import { PageHeading,PageState,panelClass } from '../design/module-ui';
import { BusinessList } from './commerce/list';
import type { Scope } from './commerce/records';

export function AnalyticsFocus({scope,kind}:{scope:Scope;kind:'inventory'|'ads'}) {
  const inventory=kind==='inventory';
  const title=inventory?'库存风险分析':'广告经营分析';
  const [params,setParams] = useSearchParams();
  const range = params.get('window') === 'fortnight' ? 'fortnight' : 'week';
  const query = useQuery({
    queryKey:['business',scope.shopId,kind,'analytics',inventory ? null : range],
    enabled:canRead(scope.profile.role,kind),
    queryFn:async ({signal})=>{
      if (inventory) return { items:await allRecords(scope.shopId,kind,signal), coverage:'' };
      const [stats,days] = await Promise.all([
        getJson<SalesOverview>('/api/v1/shops/'+scope.shopId+'/metrics/sales?window='+range,signal),
        allRecords(scope.shopId,'ad-days',signal),
      ]);
      const dates = new Set(stats.daily.current.map(day=>day.date));
      const covered = new Set<string>();
      const totals = new Map<string,{id:string;name:string;spend:number;revenue:number;status:string}>();
      for (const day of days) {
        const date = String(day.date);
        if (!dates.has(date)) continue;
        covered.add(date);
        const id = String(day.campaignId);
        const item = totals.get(id) ?? {id,name:String(day.name),spend:0,revenue:0,status:''};
        item.spend += Number(day.spend);
        item.revenue += Number(day.revenue);
        totals.set(id,item);
      }
      return {
        items:[...totals.values()],
        coverage:stats.currentLabel+' · 有记录 '+covered.size+' / '+dates.size+' 天 · 仅汇总已记录的广告归因收入与消耗。',
      };
    },
  });
  if(!canRead(scope.profile.role,kind))return <PageState kind="error" message="当前角色无权访问此模块。"/>;
  if(query.isPending)return <PageState kind="loading" message="正在读取分析数据…"/>;
  if(query.isError)return <PageState kind="error" message={query.error.message} retry={()=>void query.refetch()}/>;
  const items=query.data.items;
  const spend=items.reduce((sum,item)=>sum+Number(item.spend??0),0);
  const revenue=items.reduce((sum,item)=>sum+Number(item.revenue??0),0);
  const groups=inventory ? ['缺货风险','正常','数据待补充'].map(label=>({id:label,label,count:items.filter(item=>item.status===label).length,unit:'个 SKU'}))
    : items.map(item=>({id:item.id,label:String(item.name),count:Number(item.spend),unit:'元'}));
  const max=Math.max(1,...groups.map(group=>group.count));
  return <>
    <PageHeading title={title} description={inventory?'以可售库存、日均销量与采购提前期判断风险。':query.data.coverage}>
      {!inventory && <select aria-label="广告统计区间" className="rounded-md border border-border bg-card px-2 py-1.5 text-sm"
        value={range} onChange={event=>{
          const next = new URLSearchParams(params);
          next.set('window',event.target.value);
          setParams(next);
        }}>
        <option value="week">最近 7 天</option><option value="fortnight">最近 14 天</option>
      </select>}
      <Button asChild><Link to={'/shops/'+scope.shopId+'/agent?scenario='+kind+(inventory?'':'&window='+range)}>发起调查</Link></Button>
    </PageHeading>
    {!items.length?<PageState kind="empty" message={inventory?'当前店铺暂无分析记录。':'所选区间内暂无广告日记录。'}/>:<section className={panelClass+' mb-4'}>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3 text-sm"><h2 className="font-semibold">{inventory?'风险分布':'计划消耗分布'}</h2><span className="text-xs text-muted-foreground">{inventory?items.length+' 个库存记录':money(spend)+' 已消耗 · '+money(revenue)+' 归因收入 · ROAS '+(spend?(revenue/spend).toFixed(2):'—')}</span></header>
      <div className="grid gap-3 p-4">{groups.map(group=><div key={group.id} className="grid grid-cols-[minmax(70px,120px)_minmax(10px,1fr)_auto] items-center gap-2 text-[13px]"><span>{group.label}</span><div className="h-3 rounded-sm bg-muted" aria-hidden><div className="h-full rounded-sm bg-emphasis" style={{width:group.count/max*100+'%'}}/></div><span className="tabular-nums">{group.count.toLocaleString('zh-CN')} {group.unit}</span></div>)}</div>
    </section>}
    <BusinessList {...scope} resource={kind} embedded title={inventory?'库存风险明细':'广告计划明细 · 累计数据'}/>
  </>;
}
