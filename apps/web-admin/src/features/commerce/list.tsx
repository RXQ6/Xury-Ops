import {ProductIcon, ProductPreview} from './product-preview';
import {useQuery} from '@tanstack/react-query';
import {ChevronLeft, ChevronRight, Download, Plus, Search} from 'lucide-react';
import {type ReactNode, useEffect, useState} from 'react';
import {Link, useLocation, useSearchParams} from 'react-router-dom';
import {getJson} from '../../api/client';
import {canRead, canWrite, money, type BusinessRecord, type ListPage} from '../../api/commerce';
import {Button} from '../../design/ui/button';
import {inputClass, PageHeading, PageState, panelClass, Status} from '../../design/module-ui';
import {modules} from '../business-config';

import {apiPath, pagePath, itemPath, businessQuery, roleLabel, type Props} from './records';
import {exportCsv} from './csv';
export function valueCell(record:BusinessRecord, key:string, format?:'money'|'status') {
  const value = record[key];
  if (value === undefined || value === '') return '—';
  if (format === 'money') return money(value);
  if (format === 'status') return <Status value={String(value)} />;
  if (key === 'role') return roleLabel(value);
  return String(value);
}

export function BusinessList({ shopId, profile, resource, fixed, embedded = false, title, accessory }: Props & { fixed?:Record<string,string>; embedded?:boolean; title?:string; accessory?:ReactNode }) {
  const config = modules[resource];
  const [params,setParams] = useSearchParams();
  const location=useLocation();
  const prefix = embedded ? resource+'-' : '';
  const rawPage=Number(params.get(prefix+'page'));
  const page=Number.isSafeInteger(rawPage)&&rawPage>0?rawPage:1;
  const q = params.get(prefix+'q') ?? '';
  const status = fixed?.status ?? params.get(prefix+'status') ?? '';
  const warehouse = params.get(prefix+'warehouse') ?? '';
  const [draft,setDraft] = useState(q);
  useEffect(() => setDraft(q),[q]);
  const queryString = new URLSearchParams({ ...fixed, page:String(page), pageSize:'8', q, status, warehouse }).toString();
  const allowed = canRead(profile.role,resource);
  const query = useQuery({ queryKey:[...businessQuery(shopId,resource),queryString],enabled:allowed,
    queryFn:({signal}) => getJson<ListPage>(apiPath(shopId,resource)+'?'+queryString,signal) });
  const base = pagePath(shopId,resource);
  function change(values:Record<string,string>) {
    const next = new URLSearchParams(params);
    for (const [key,value] of Object.entries(values)) value ? next.set(prefix+key,value) : next.delete(prefix+key);
    setParams(next);
  }
  const heading = title ?? config.title;
  const selectable=resource==='products'&&!embedded;
  const [selection,setSelection]=useState<{scope:string;ids:string[]}>({scope:'',ids:[]});
  const selected=selection.scope===queryString?selection.ids:[];
  const rows=query.data?.items??[];
  const exporting=selected.length?rows.filter(row=>selected.includes(row.id)):rows;
  const shortcut = !embedded && !fixed?.status && ['orders','inventory','approvals','products'].includes(resource);
  if (!allowed) return <><PageHeading title={heading}/><PageState kind="error" message="当前角色无权访问此模块。"/></>;
  return <div className={embedded?'mt-4':''}>
    {!embedded && <PageHeading title={heading}>{accessory}{config.create && canWrite(profile.role,resource) && <Button asChild variant="primary"><Link to={base+'/new'}><Plus size={15} aria-hidden/>新建{config.singular}</Link></Button>}</PageHeading>}
    <section className={panelClass+' resource-panel'}>
      {shortcut&&config.filters&&<div className="resource-states" role="group" aria-label="快捷筛选">
        {['',...config.filters].map(value=><button type="button" aria-pressed={status===value}
          key={value} onClick={()=>change({status:value,page:''})}>{value||'全部'}</button>)}
      </div>}
      {embedded && <h2 className="border-b border-border px-4 py-3 text-sm font-semibold">{heading}</h2>}
      <div className="flex flex-wrap justify-between gap-2 px-3 py-3">
        <form className="flex flex-wrap items-center gap-2" onSubmit={event => {event.preventDefault();change({q:draft.trim(),page:''});}}>
          <label className="relative">
            <span className="sr-only">搜索{heading}</span><Search size={14} className="pointer-events-none absolute top-2.5 left-2.5 text-muted-foreground" aria-hidden/>
            <input className={inputClass+' w-60 max-w-full pl-8'} placeholder={resource==='orders'?'搜索订单号或商品':'搜索名称或编号'} value={draft} onChange={event=>setDraft(event.target.value)}/>
          </label>
          <Button type="submit">查询</Button>
          {!!config.filters && !shortcut && !fixed?.status && <select className={inputClass} aria-label="按状态筛选" value={status} onChange={event=>change({status:event.target.value,page:''})}><option value="">全部状态</option>{config.filters.map(item=><option key={item}>{item}</option>)}</select>}
          {resource==='inventory' && <select className={inputClass} aria-label="按仓库筛选" value={warehouse} onChange={event=>change({warehouse:event.target.value,page:''})}><option value="">全部仓库</option><option>华南仓</option><option>华东仓</option></select>}
          {(q || warehouse || (status && !fixed?.status)) && <Button type="button" variant="ghost" onClick={()=>change({q:'',status:'',warehouse:'',page:''})}>清除筛选</Button>}
        </form>
        {!!query.data?.items.length && <Button onClick={() => exportCsv(heading, [config.columns.map(column=>column[1]),...exporting.map(record=>config.columns.map(column=>record[column[0]] ?? ''))])}><Download size={14} aria-hidden/>{selected.length?'导出所选 '+selected.length+' 项':'导出当前页'}</Button>}
      </div>
      {query.isPending && <PageState kind="loading" message="正在加载记录…"/>}
      {query.isError && <PageState kind="error" message={query.error.message} retry={()=>void query.refetch()}/>}
      {query.data?.items.length === 0 && <PageState kind="empty" message={q||warehouse||status?'当前筛选没有结果。':'暂无记录。'}/>}
      {!!query.data?.items.length && <div className="overflow-x-auto">
        <table className="w-full whitespace-nowrap text-left text-[13px] tabular-nums">
          <thead className="border-y border-border bg-muted text-xs text-muted-foreground"><tr>{selectable&&<th className="w-8 pl-4"><input type="checkbox" aria-label="全选当前页" checked={selected.length===rows.length}
            onChange={e=>setSelection({scope:queryString,ids:e.target.checked?rows.map(item=>item.id):[]})}/></th>}{config.columns.map(([key,label,format])=><th key={key} scope="col" className={'px-4 py-2.5 font-medium '+(format==='money'?'text-right':'')}>{label}</th>)}{selectable&&<th className="w-16">预览</th>}</tr></thead>
          <tbody>{query.data.items.map(record=><tr key={record.id} className="border-b border-border last:border-b-0 hover:bg-muted">
            {selectable&&<td className="pl-4"><input type="checkbox" checked={selected.includes(record.id)} aria-label={'选择 '+record.name}
              onChange={e=>setSelection({scope:queryString,ids:e.target.checked?[...selected,record.id]:selected.filter(id=>id!==record.id)})}/></td>}
            {config.columns.map(([key,,format],index)=><td key={key} className={'px-4 py-3 '+(format==='money'?'text-right':'')}>
            {index===0 && config.detail ? <Link className="font-medium text-foreground hover:text-emphasis hover:underline" to={itemPath(shopId,resource,record.id)} state={{ from:location.pathname+location.search }}>{selectable&&<ProductIcon name={String(record.name)}/>}{valueCell(record,key,format)}</Link> : valueCell(record,key,format)}
          </td>)}
          {selectable&&<td><ProductPreview record={record} href={itemPath(shopId,resource,record.id)} from={location.pathname+location.search}/></td>}
          </tr>)}</tbody>
        </table>
      </div>}
      {query.data && <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-3 py-2 text-xs text-muted-foreground">
        <span>共 {query.data.total} 条 · 第 {page} 页</span><div className="flex gap-1"><Button className="min-h-7 px-2" variant="ghost" aria-label="上一页" disabled={page<=1} onClick={()=>change({page:String(page-1)})}><ChevronLeft size={15}/></Button><Button className="min-h-7 px-2" variant="ghost" aria-label="下一页" disabled={page*query.data.pageSize>=query.data.total} onClick={()=>change({page:String(page+1)})}><ChevronRight size={15}/></Button></div>
      </footer>}
    </section>
  </div>;
}
