import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ChevronLeft, ChevronRight, Download, Plus, Search } from 'lucide-react';
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { getJson, requestJson } from '../api/client';
import { canRead, canWrite, inventoryAvailable, money, roleNames, type BusinessRecord, type ListPage, type Resource, type Session, type Value } from '../api/commerce';
import { Button } from '../design/ui/button';
import { inputClass, PageHeading, PageState, panelClass, Status } from '../design/module-ui';
import { modules, type Field } from './business-config';

export type Scope = { shopId:string; profile:Session };
type Props = Scope & { resource:Resource };
const apiPath = (shopId:string,resource:Resource) => '/api/v1/shops/'+encodeURIComponent(shopId)+'/'+resource;
export const pagePath = (shopId:string,resource:Resource) => '/shops/'+shopId+'/'+modules[resource].path;
export const itemPath = (shopId:string,resource:Resource,id:Value) => pagePath(shopId,resource)+'/'+encodeURIComponent(String(id));
export const businessQuery = (shopId:string,resource:Resource) => ['business',shopId,resource];
const roleLabel = (value:Value) => roleNames[value as Session['role']] ?? String(value);

function valueCell(record:BusinessRecord, key:string, format?:'money'|'status') {
  const value = record[key];
  if (value === undefined || value === '') return '—';
  if (format === 'money') return money(value);
  if (format === 'status') return <Status value={String(value)} />;
  if (key === 'role') return roleLabel(value);
  return String(value);
}

export function exportCsv(name:string, rows:readonly (readonly Value[])[]) {
  const csv = rows.map(row => row.map(cell => {
    const text = String(cell);
    const safe = typeof cell === 'string' && /^[=+\-@\t\r]/.test(text) ? "'"+text : text;
    return '"'+safe.replaceAll('"','""')+'"';
  }).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));
  const link = document.createElement('a');
  link.href=url; link.download=name+'.csv'; link.click();
  setTimeout(() => URL.revokeObjectURL(url),1000);
}

export function BusinessList({ shopId, profile, resource, fixed, embedded = false, title, accessory }: Props & { fixed?:Record<string,string>; embedded?:boolean; title?:string; accessory?:ReactNode }) {
  const config = modules[resource];
  const [params,setParams] = useSearchParams();
  const prefix = embedded ? resource+'-' : '';
  const page = Math.max(1,Number(params.get(prefix+'page')) || 1);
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
  if (!allowed) return <><PageHeading title={heading}/><PageState kind="error" message="当前角色无权访问此模块。"/></>;
  return <div className={embedded?'mt-4':''}>
    {!embedded && <PageHeading title={heading}>{accessory}{config.create && canWrite(profile.role,resource) && <Button asChild variant="primary"><Link to={base+'/new'}><Plus size={15} aria-hidden/>新建{config.singular}</Link></Button>}</PageHeading>}
    <section className={panelClass}>
      {embedded && <h2 className="border-b border-border px-4 py-3 text-sm font-semibold">{heading}</h2>}
      <div className="flex flex-wrap justify-between gap-2 px-3 py-3">
        <form className="flex flex-wrap items-center gap-2" onSubmit={event => {event.preventDefault();change({q:draft.trim(),page:''});}}>
          <label className="relative">
            <span className="sr-only">搜索{heading}</span><Search size={14} className="pointer-events-none absolute top-3 left-2.5 text-muted-foreground" aria-hidden/>
            <input className={inputClass+' max-w-full pl-8'} placeholder="名称或编号" value={draft} onChange={event=>setDraft(event.target.value)}/>
          </label>
          <Button type="submit">查询</Button>
          {!!config.filters && !fixed?.status && <select className={inputClass} aria-label="按状态筛选" value={status} onChange={event=>change({status:event.target.value,page:''})}><option value="">全部状态</option>{config.filters.map(item=><option key={item}>{item}</option>)}</select>}
          {resource==='inventory' && <select className={inputClass} aria-label="按仓库筛选" value={warehouse} onChange={event=>change({warehouse:event.target.value,page:''})}><option value="">全部仓库</option><option>华南仓</option><option>华东仓</option></select>}
          {(q || warehouse || (status && !fixed?.status)) && <Button type="button" variant="ghost" onClick={()=>change({q:'',status:'',warehouse:'',page:''})}>清除筛选</Button>}
        </form>
        {!!query.data?.items.length && <Button onClick={() => exportCsv(heading, [config.columns.map(column=>column[1]),...query.data.items.map(record=>config.columns.map(column=>record[column[0]] ?? ''))])}><Download size={14} aria-hidden/>导出当前页</Button>}
      </div>
      {query.isPending && <PageState kind="loading" message="正在加载记录…"/>}
      {query.isError && <PageState kind="error" message={query.error.message} retry={()=>void query.refetch()}/>}
      {query.data?.items.length === 0 && <PageState kind="empty" message={q||status?'当前筛选没有结果。':'暂无记录。'}/>}
      {!!query.data?.items.length && <div className="overflow-x-auto">
        <table className="w-full whitespace-nowrap text-left text-[13px] tabular-nums">
          <thead className="border-y border-border bg-muted text-xs text-muted-foreground"><tr>{config.columns.map(([key,label,format])=><th key={key} scope="col" className={'px-3 py-2 font-medium '+(format==='money'?'text-right':'')}>{label}</th>)}</tr></thead>
          <tbody>{query.data.items.map(record=><tr key={record.id} className="border-b border-border last:border-b-0 hover:bg-muted">{config.columns.map(([key,,format],index)=><td key={key} className={'px-3 py-2.5 '+(format==='money'?'text-right':'')}>
            {index===0 && config.detail ? <Link className="font-medium text-emphasis hover:underline" to={itemPath(shopId,resource,record.id)} state={{ from:location.pathname+location.search }}>{valueCell(record,key,format)}</Link> : valueCell(record,key,format)}
          </td>)}</tr>)}</tbody>
        </table>
      </div>}
      {query.data && <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-3 py-2 text-xs text-muted-foreground">
        <span>共 {query.data.total} 条 · 第 {page} 页</span><div className="flex gap-1"><Button className="min-h-7 px-2" variant="ghost" aria-label="上一页" disabled={page<=1} onClick={()=>change({page:String(page-1)})}><ChevronLeft size={15}/></Button><Button className="min-h-7 px-2" variant="ghost" aria-label="下一页" disabled={page*query.data.pageSize>=query.data.total} onClick={()=>change({page:String(page+1)})}><ChevronRight size={15}/></Button></div>
      </footer>}
    </section>
  </div>;
}

function FieldControl({ shopId, definition, defaultValue }: {shopId:string; definition:Field; defaultValue?:Value}) {
  const { key,label,lookup,options,type,optional } = definition;
  const query = useQuery({ queryKey:['business',shopId,lookup,'options'],enabled:!!lookup,
    queryFn:({signal})=>getJson<ListPage>(apiPath(shopId,lookup!)+'?pageSize=100',signal) });
  const control = {name:key,required:!optional,defaultValue:defaultValue ?? '',className:inputClass};
  let element:ReactNode;
  if (lookup) {
    element = <select key={query.status} {...control} disabled={query.isPending||query.isError}><option value="">{query.isPending?'正在加载…':query.isError?'选项加载失败':'请选择'}</option>{query.data?.items.map(item=><option key={item.id} value={item.id}>{item.name} · {item.id}</option>)}</select>;
  } else if (options) element = <select {...control}><option value="">请选择</option>{options.map(item=><option key={item}>{item}</option>)}</select>;
  else if (type === 'textarea') element = <textarea {...control} rows={4}/>;
  else element = <input {...control} type={type ?? 'text'} min={type==='number'?0:undefined} step={type==='number'?'any':undefined} maxLength={type===undefined?120:undefined}/>;
  return <label className="grid min-w-0 gap-1.5 text-[13px]"><span className="font-medium">{label}</span>{element}</label>;
}

function readForm(event:FormEvent<HTMLFormElement>) {
  event.preventDefault();
  return Object.fromEntries(Array.from(new FormData(event.currentTarget),([key,value])=>[key,String(value)]));
}

export function BusinessForm({ resource,shopId,profile,editing = false }: Props & { editing?:boolean }) {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const config = modules[resource];
  const base = pagePath(shopId,resource);
  const [csv,setCsv] = useState('skuId,onHand\nCF-006,35');
  const [preview,setPreview] = useState(false);
  const [fileError,setFileError] = useState('');
  const query = useQuery({queryKey:[...businessQuery(shopId,resource),id],enabled:editing && !!id && canWrite(profile.role,resource),
    queryFn:({signal})=>getJson<BusinessRecord>(apiPath(shopId,resource)+'/'+id,signal)});
  const mutation = useMutation({
    mutationFn:(values:Record<string,Value>)=>requestJson<BusinessRecord>(apiPath(shopId,resource)+(editing?'/'+id:''),{method:editing?'PATCH':'POST',body:JSON.stringify(values)}),
    onSuccess: async record => {
      await queryClient.invalidateQueries({queryKey:['business',shopId]});
      navigate(itemPath(shopId,resource,record.id), { replace:true,state:{success:editing?'记录已更新。':'记录已创建。'} });
    },
  });
  if (!canWrite(profile.role,resource)) return <PageState kind="error" message="当前角色无权修改该业务。"/>;
  if (editing && query.isPending) return <PageState kind="loading" message="正在加载表单…"/>;
  if (editing && query.isError) return <PageState kind="error" message={query.error.message} retry={()=>void query.refetch()}/>;
  const fields = config.fields ?? [];
  return <>
    <PageHeading title={(editing?'编辑':'新建')+config.singular}><Button asChild><Link to={editing?itemPath(shopId,resource,id!):base}><ArrowLeft size={14}/>返回</Link></Button></PageHeading>
    <form className={panelClass+' max-w-3xl space-y-5 p-4 sm:p-5'} onSubmit={event=>{const values=readForm(event); mutation.mutate(values);}}>
      {resource==='imports' ? <div className="space-y-3">
        <label className="grid gap-1 text-sm">上传库存 CSV<input className={inputClass} type="file" accept=".csv,text/csv" onChange={async event=>{
          const file=event.target.files?.[0];
          if(!file)return;
          setPreview(false);
          if(file.size>65536){setFileError('CSV 文件不得超过 64 KB。'); return;}
          try {setCsv((await file.text()).replace(/^\uFEFF/,''));setFileError('');}
          catch {setFileError('无法读取文件。');}
        }}/></label>
        {fileError&&<p role="alert" className="text-sm text-negative">{fileError}</p>}
        <label className="grid gap-2 text-sm">库存 CSV<span className="text-xs text-muted-foreground">表头 skuId,onHand。支持 1–200 行，现货不能低于预占。</span><textarea name="csv" className={inputClass+' font-mono'} rows={6} value={csv} onChange={event=>{setCsv(event.target.value);setPreview(false);}} required/></label>
        <Button type="button" onClick={()=>setPreview(true)}>预览</Button>
        {preview && <pre className="max-h-44 overflow-auto rounded-md bg-muted p-3 text-xs">{csv.trim()}</pre>}
      </div> : <div className="grid gap-4 sm:grid-cols-2">
        {fields.map(definition=><FieldControl key={definition.key} shopId={shopId} definition={definition} defaultValue={query.data?.[definition.key] ?? params.get(definition.key) ?? undefined}/>)}
      </div>}
      {mutation.isError && <p role="alert" className="text-sm text-negative">{mutation.error.message}</p>}
      <Button variant="primary" type="submit" disabled={mutation.isPending || (resource==='imports'&&!preview)}>{mutation.isPending?'正在提交…':resource==='imports'?'确认导入':'保存'}</Button>
    </form>
  </>;
}

type Action = { id:string; label:string; fields?:Field[]; proposal?:'restock'|'budget' };
function actionsFor(resource:Resource, record:BusinessRecord, profile:Session):Action[] {
  if (resource==='inventory' && ['admin','operator','inventory'].includes(profile.role)) return [{id:'propose',label:'提交补货提案',proposal:'restock'}];
  if (resource==='ads' && ['admin','operator','ads'].includes(profile.role)) return [{id:'propose',label:'提交预算提案',proposal:'budget'}];
  if (resource==='purchase-tasks' && (profile.role==='admin'||profile.role==='inventory') && record.status==='待入库') return [{id:'receive',label:'确认入库'}];
  if (resource==='notices' && record.status==='未读') return [{id:'read',label:'标为已读'}];
  if (!canWrite(profile.role,resource)) return [];
  if (resource==='orders') {
    if (record.status==='待支付') return [{id:'pay',label:'模拟确认支付'},{id:'cancel',label:'取消订单'}];
    const refund:Action = {id:'refund',label:'发起退款',fields:[{key:'quantity',label:'退款数量',type:'number'},{key:'description',label:'退款原因',type:'textarea'}]};
    const openQuantity=Number(record.refundedQuantity??0)<Number(record.quantity);
    if (record.status==='已支付') return [{id:'fulfill',label:'确认履约'},...(openQuantity?[refund]:[])];
    if (record.status==='已履约' && openQuantity) return [refund];
  }
  if (resource==='refunds' && record.status==='待验收') return [{id:'receive',label:'验收并入库'}];
  if (resource==='approvals' && record.status==='待审批' && profile.role!==record.proposerRole) return [{id:'approve',label:'批准提案'},{id:'reject',label:'拒绝提案'}];
  if (resource==='approvals' && record.status==='已批准') return [{id:'execute',label:'执行已批准提案'}];
  if (resource==='approvals' && record.status==='待核对') return [{id:'reconcile',label:'核对执行结果'}];
  if (resource==='inspections' && record.status==='已启用') return [{id:'run',label:'运行巡检'}];
  return [];
}

function ActionDialog({ action,shopId,resource,record,close }: { action:Action;shopId:string;resource:Resource;record:BusinessRecord;close:()=>void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const navigate = useNavigate();
  const client = useQueryClient();
  useEffect(()=>{dialog.current?.showModal();},[]);
  const mutation = useMutation({
    mutationFn:(payload:Record<string,Value>)=>{
      const url=action.proposal?apiPath(shopId,'approvals'):apiPath(shopId,resource)+'/'+record.id+'/actions/'+action.id;
      return requestJson<BusinessRecord>(url,{method:'POST',body:JSON.stringify(action.proposal?{...payload,kind:action.proposal,targetId:record.id}:payload)});
    },
    onSuccess:async result=>{
      await client.invalidateQueries({queryKey:['business',shopId]});
      close();
      if(action.proposal) navigate(itemPath(shopId,'approvals',result.id),{state:{success:'提案已提交。'}});
      else if(resource==='orders' && action.id==='refund') navigate(itemPath(shopId,'refunds',result.id),{state:{success:'已生成退款记录。'}});
      else if(resource==='approvals' && action.id==='execute') navigate(itemPath(shopId,'receipts',result.id),{state:{success:'模拟操作已执行。'}});
      else navigate('.', { replace:true,state:{success:action.label+'成功。'} });
    },
  });
  const fields:Field[] = action.proposal ? [{key:'after',label:action.proposal==='restock'?'建议补货件数':'新预算（元）',type:'number'},{key:'description',label:'提案理由',type:'textarea'}] : action.fields ?? [];
  return <dialog ref={dialog} onCancel={event=>{event.preventDefault();if(!mutation.isPending)close();}} className="m-auto w-[min(28rem,calc(100%-2rem))] rounded-lg border border-border bg-card p-5 text-foreground backdrop:bg-black/45" aria-labelledby="action-title">
    <h2 id="action-title" className="text-base font-semibold">{action.label}</h2>
    <p className="mt-1 text-[13px] text-muted-foreground">{record.name} · {record.id} · 模拟操作</p>
    <form className="mt-4 grid gap-3" onSubmit={event=>mutation.mutate(readForm(event))}>
      {fields.map(definition=><FieldControl key={definition.key} shopId={shopId} definition={definition}/>)}
      {mutation.isError && <p role="alert" className="text-sm text-negative">{mutation.error.message}</p>}
      <div className="mt-1 flex justify-end gap-2"><Button type="button" onClick={close} disabled={mutation.isPending}>返回</Button><Button type="submit" variant="primary" disabled={mutation.isPending}>{mutation.isPending?'正在提交…':'确认'+action.label}</Button></div>
    </form>
  </dialog>;
}

function Links({ children }: {children:ReactNode}) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

function BusinessRelations({ resource,record,shopId,profile }:Props & {record:BusinessRecord}) {
  const link = (target:Resource,id:Value,label:string) => <Button asChild><Link to={itemPath(shopId,target,id)}>{label}<ChevronRight size={14}/></Link></Button>;
  const related = (target:Resource,field:string,id:Value,title?:string) => <BusinessList resource={target} shopId={shopId} profile={profile} fixed={{[field]:String(id)}} embedded title={title}/>;
  if (resource==='products') return <><div className="mt-4">{canWrite(profile.role,'skus')&&<Button asChild><Link to={pagePath(shopId,'skus')+'/new?productId='+record.id}>新增该商品 SKU</Link></Button>}</div>{related('skus','productId',record.id)}</>;
  if (resource==='skus') return <><Links>{link('products',record.productId,'所属商品')}</Links>{related('inventory','skuId',record.id,'该 SKU 库存')}</>;
  if (resource==='inventory') return <>
    <Links>{link('skus',record.skuId,'查看 SKU')}<Button asChild><Link to={itemPath(shopId,'inventory',record.id)+'/ledger'}>查看库存流水</Link></Button><Button asChild><Link to={'/shops/'+shopId+'/agent?scenario=inventory&target='+record.id}>调查库存风险</Link></Button></Links>
    <section className={panelClass+' mt-4 p-4 text-sm'}><h2 className="mb-2 font-semibold">库存风险依据</h2><p className="text-muted-foreground">可售 {inventoryAvailable(record)} 件，日均销量 {record.dailySales} 件，采购提前期 {record.leadDays} 天。{Number(record.dailySales)?'预计覆盖 '+(inventoryAvailable(record)/Number(record.dailySales)).toFixed(1)+' 天。':'销量样本不足，无法计算覆盖天数。'}</p></section>
  </>;
  if (resource==='orders') return <><Links>{link('skus',record.skuId,'商品 SKU')}{link('customers',record.customerId,'客户详情')}</Links>{related('refunds','orderId',record.id,'该订单退款记录')}</>;
  if (resource==='refunds') return <Links>{link('orders',record.orderId,'原订单')}</Links>;
  if (resource==='customers') return related('orders','customerId',record.id,'客户订单');
  if (resource==='ads') return <><Links><Button asChild><Link to={'/shops/'+shopId+'/agent?scenario=ads&target='+record.id}>调查广告 ROAS</Link></Button></Links>{related('ad-days','campaignId',record.id)}</>;
  if (resource==='approvals') return <Links>{link(record.kind==='restock'?'inventory':'ads',record.targetId,'查看目标对象')}{record.receiptId && link('receipts',record.receiptId,'查看执行回执')}</Links>;
  if (resource==='receipts') return <Links>{link('approvals',record.approvalId,'查看原提案')}{link(record.kind==='restock'?'purchase-tasks':'ads',record.targetId,'查看执行对象')}</Links>;
  if (resource==='purchase-tasks') return <Links>{link('approvals',record.approvalId,'查看补货提案')}</Links>;
  if (resource==='inspections') return <Links><Button asChild><Link to={pagePath(shopId,'notices')}>查看巡检通知</Link></Button></Links>;
  return null;
}

export function BusinessDetail({ resource,shopId,profile }:Props) {
  const { id } = useParams();
  const [action,setAction] = useState<Action>();
  const config = modules[resource];
  const query = useQuery({ queryKey:[...businessQuery(shopId,resource),id], enabled:!!id && canRead(profile.role,resource),
    queryFn:({signal})=>getJson<BusinessRecord>(apiPath(shopId,resource)+'/'+id,signal) });
  const historyState = window.history.state?.usr as {from?:string;success?:string}|undefined;
  const back = historyState?.from?.startsWith('/shops/'+shopId+'/') ? historyState.from : pagePath(shopId,resource);
  if (!canRead(profile.role,resource)) return <PageState kind="error" message="当前角色无权查看该详情。"/>;
  if (query.isPending) return <PageState kind="loading" message="正在读取业务详情…"/>;
  if (query.isError) return <PageState kind="error" message={query.error.message} retry={()=>void query.refetch()}/>;
  const record = query.data;
  const available = actionsFor(resource,record,profile);
  const displayed = [...config.columns];
  const extraLabels:Record<string,string> = { description:'说明', targetId:'目标对象', kind:'类型', refunded:'已退款金额', joinedAt:'注册日期', orderId:'原订单', skuId:'SKU', before:'执行前', after:'执行后', lastResult:'最近结果', proposerRole:'发起角色', reviewerRole:'审批角色', risk:'风险提示' };
  for (const [key,label] of Object.entries(extraLabels)) if (record[key] !== undefined && !displayed.some(([column])=>column===key)) displayed.push([key,label,key==='refunded'?'money':undefined]);
  return <>
    <PageHeading title={String(record.name)} description={config.singular+' · '+record.id}>
      <Button asChild><Link to={back}><ArrowLeft size={14}/>返回列表</Link></Button>
      {config.edit && canWrite(profile.role,resource) && <Button asChild><Link to={itemPath(shopId,resource,record.id)+'/edit'}>编辑</Link></Button>}
      {available.map(item=><Button key={item.id} variant={available.length===1?'primary':'outline'} onClick={()=>setAction(item)}>{item.label}</Button>)}
    </PageHeading>
    {historyState?.success && <p role="status" className="mb-3 text-sm text-positive">{historyState.success}</p>}
    {resource==='approvals' && record.status==='待审批' && record.proposerRole===profile.role && <p className="mb-3 text-sm text-muted-foreground">该提案需由其他有权角色审批。</p>}
    <section className={panelClass+' mb-4'}><h2 className="border-b border-border px-4 py-3 text-sm font-semibold">基本信息</h2><dl className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3">
      {displayed.map(([key,label,format])=><div key={key}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-words text-sm tabular-nums">{valueCell(record,key,format)}</dd></div>)}
    </dl></section>
    <BusinessRelations resource={resource} record={record} shopId={shopId} profile={profile}/>
    {action && <ActionDialog action={action} shopId={shopId} resource={resource} record={record} close={()=>setAction(undefined)}/>}
  </>;
}
