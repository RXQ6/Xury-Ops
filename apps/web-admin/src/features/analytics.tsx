import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { getJson } from '../api/client';
import { money, type ListPage } from '../api/commerce';
import { Button } from '../design/ui/button';
import { PageHeading,PageState,panelClass } from '../design/module-ui';
import { BusinessList, type Scope } from './business-pages';

export function AnalyticsFocus({scope,kind}:{scope:Scope;kind:'inventory'|'ads'}) {
  const inventory=kind==='inventory';
  const title=inventory?'库存风险分析':'广告经营分析';
  const query=useQuery({queryKey:['business',scope.shopId,kind,'analytics'],queryFn:({signal})=>getJson<ListPage>('/api/v1/shops/'+scope.shopId+'/'+kind+'?pageSize=100',signal)});
  if(query.isPending)return <PageState kind="loading" message="正在读取分析数据…"/>;
  if(query.isError)return <PageState kind="error" message={query.error.message} retry={()=>void query.refetch()}/>;
  const items=query.data.items;
  const spend=items.reduce((sum,item)=>sum+Number(item.spend??0),0);
  const revenue=items.reduce((sum,item)=>sum+Number(item.revenue??0),0);
  const groups=inventory ? ['缺货风险','正常','数据待补充'].map(label=>({label,count:items.filter(item=>item.status===label).length,unit:'个 SKU'}))
    : items.map(item=>({label:String(item.name),count:Number(item.spend),unit:'元'}));
  const max=Math.max(1,...groups.map(group=>group.count));
  return <>
    <PageHeading title={title} description={inventory?'以可售库存、日均销量与采购提前期判断风险。':'模拟日统计 · 归因收入与店铺收入使用独立口径。'}>
      <Button asChild><Link to={'/shops/'+scope.shopId+'/agent?scenario='+kind}>发起调查</Link></Button>
    </PageHeading>
    {!items.length?<PageState kind="empty" message="当前店铺暂无分析记录。"/>:<section className={panelClass+' mb-4'}>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3 text-sm"><h2 className="font-semibold">{inventory?'风险分布':'计划消耗分布'}</h2><span className="text-xs text-muted-foreground">{inventory?items.length+' 个库存记录':money(spend)+' 已消耗 · '+money(revenue)+' 归因收入 · ROAS '+(spend?(revenue/spend).toFixed(2):'—')}</span></header>
      <div className="grid gap-3 p-4">{groups.map(group=><div key={group.label} className="grid grid-cols-[minmax(70px,120px)_minmax(10px,1fr)_auto] items-center gap-2 text-[13px]"><span>{group.label}</span><div className="h-3 rounded-sm bg-muted" aria-hidden><div className="h-full rounded-sm bg-emphasis" style={{width:group.count/max*100+'%'}}/></div><span className="tabular-nums">{group.count.toLocaleString('zh-CN')} {group.unit}</span></div>)}</div>
    </section>}
    <BusinessList {...scope} resource={kind} embedded title={inventory?'库存风险明细':'广告计划明细'}/>
  </>;
}
