import { Toast } from '../../design/ui/toast';
import { Modal } from '../../design/ui/dialog';
import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query';
import {ArrowLeft, ChevronRight} from 'lucide-react';
import {type ReactNode, useState} from 'react';
import {Link, useNavigate, useLocation, useParams} from 'react-router-dom';
import {getJson, requestJson} from '../../api/client';
import {canRead, canWrite, inventoryAvailable, money, type BusinessRecord, type Resource, type Session, type Value} from '../../api/commerce';
import {Button} from '../../design/ui/button';
import {PageHeading, PageState, panelClass} from '../../design/module-ui';
import {modules, type Field} from '../business-config';

import {apiPath, pagePath, itemPath, businessQuery, refreshShop, type Props} from './records';
import {FieldControl, readForm} from './form';
import {BusinessList, moduleMeta, valueCell} from './list';
import {ProductHero} from './product-preview';

function OrderTimeline({record}:{record:BusinessRecord}) {
  const steps=record.status==='已取消'?['待支付','已取消']:['待支付','已支付','已履约'];
  const index=steps.indexOf(String(record.status));
  return <section className={panelClass+' mb-4 p-5'} aria-label="订单进度">
    <ol className="flex items-center gap-2.5 text-xs">
      {steps.map((step,i)=><li key={step} className={'flex flex-1 items-center gap-2.5 '+(i<=index?'font-semibold text-emphasis':'text-muted-foreground')}>
        <i className="crystal-step-dot" data-done={i<=index} aria-hidden/>
        {i===index?'当前 · ':''}{step}
        {i<steps.length-1&&<span className="crystal-step-line" data-done={i<index} aria-hidden/>}
      </li>)}
    </ol>
    <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-border/60 pt-3 text-sm tabular-nums">
      <span>应付 <strong className="font-semibold text-foreground">{money(record.amount)}</strong></span>
      <span>已退款 <strong className="font-semibold text-foreground">{money(record.refunded??0)}</strong></span>
      <span>剩余可退数量 <strong className="font-semibold text-foreground">{['已支付','已履约'].includes(String(record.status))?Number(record.quantity)-Number(record.refundedQuantity??0):0}</strong></span>
    </div>
  </section>;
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
  const navigate = useNavigate();
  const client = useQueryClient();
  const location=useLocation();
  const mutation = useMutation({
    mutationFn:(payload:Record<string,Value>)=>{
      const url=action.proposal?apiPath(shopId,'approvals'):apiPath(shopId,resource)+'/'+record.id+'/actions/'+action.id;
      return requestJson<BusinessRecord>(url,{method:'POST',body:JSON.stringify(action.proposal?{...payload,kind:action.proposal,targetId:record.id}:payload)});
    },
    onSuccess:async result=>{
      await refreshShop(client,shopId);
      close();
      if(action.proposal) navigate(itemPath(shopId,'approvals',result.id),{state:{success:'提案已提交。'}});
      else if(resource==='orders' && action.id==='refund') navigate(itemPath(shopId,'refunds',result.id),{state:{success:'已生成退款记录。'}});
      else if(resource==='approvals' && action.id==='execute') navigate(itemPath(shopId,'receipts',result.id),{state:{success:'模拟操作已执行。'}});
      else navigate('.', { replace:true,state:{from:location.state?.from,success:action.label+'成功。'} });
    },
  });
  const fields:Field[] = action.proposal ? [{key:'after',label:action.proposal==='restock'?'建议补货件数':'新预算（元）',type:'number'},{key:'description',label:'提案理由',type:'textarea'}] : action.fields ?? [];
  return <Modal label={action.label} onClose={close} pending={mutation.isPending}>
    <h2 id="action-title" className="text-base font-semibold">{action.label}</h2>
    <p className="mt-1 text-[13px] text-muted-foreground">{record.name} · {record.id} · 模拟操作</p>
    <form className="mt-4 grid gap-3" onSubmit={event=>mutation.mutate(readForm(event))}>
      {fields.map(definition=><FieldControl key={definition.key} shopId={shopId} definition={definition}/>)}
      {mutation.isError && <p role="alert" className="text-sm text-negative">{mutation.error.message}</p>}
      <div className="mt-1 flex justify-end gap-2"><Button type="button" onClick={close} disabled={mutation.isPending}>返回</Button><Button type="submit" variant="primary" disabled={mutation.isPending}>{mutation.isPending?'正在提交…':'确认'+action.label}</Button></div>
    </form>
  </Modal>;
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
    <Links>{link('skus',record.skuId,'查看 SKU')}<Button asChild><Link to={itemPath(shopId,'inventory',record.id)+'/ledger'}>查看库存流水</Link></Button><Button asChild variant="accent"><Link to={'/shops/'+shopId+'/agent?scenario=inventory&target='+record.id}>调查库存风险</Link></Button></Links>
    <section className={panelClass+' mt-4 overflow-hidden text-sm'}><h2 className="crystal-card-title">库存风险依据</h2><p className="p-4 leading-relaxed text-muted-foreground">可售 <strong className="text-foreground">{inventoryAvailable(record)}</strong> 件，日均销量 <strong className="text-foreground">{record.dailySales}</strong> 件，采购提前期 <strong className="text-foreground">{record.leadDays}</strong> 天。{Number(record.dailySales)?'预计覆盖 '+(inventoryAvailable(record)/Number(record.dailySales)).toFixed(1)+' 天。':'销量样本不足，无法计算覆盖天数。'}</p></section>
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
  const historyState = useLocation().state as {from?:string;success?:string}|undefined;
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
    <PageHeading title={String(record.name)} icon={moduleMeta[resource]?.icon} description={config.singular+' · '+record.id}>
      <Button asChild><Link to={back}><ArrowLeft size={14}/>返回列表</Link></Button>
      {config.edit && canWrite(profile.role,resource) && <Button asChild><Link to={itemPath(shopId,resource,record.id)+'/edit'}>编辑</Link></Button>}
      {available.map(item=><Button key={item.id} variant={available.length===1?'primary':'outline'} onClick={()=>setAction(item)}>{item.label}</Button>)}
    </PageHeading>
    {historyState?.success && <Toast message={historyState.success}/>}
    {resource==='approvals' && record.status==='待审批' && record.proposerRole===profile.role && <p className="mb-3 text-sm text-muted-foreground">该提案需由其他有权角色审批。</p>}
    {resource==='orders'&&<OrderTimeline record={record}/>}
    {resource==='products'&&<ProductHero record={record}/>}
    <section className={panelClass+' mb-4 overflow-hidden'}><h2 className="crystal-card-title">基本信息</h2><dl className="crystal-spec-grid">
      {displayed.map(([key,label,format])=><div key={key} className="crystal-spec-tile"><dt>{label}</dt><dd>{valueCell(record,key,format,resource)}</dd></div>)}
    </dl></section>
    <BusinessRelations resource={resource} record={record} shopId={shopId} profile={profile}/>
    {action && <ActionDialog action={action} shopId={shopId} resource={resource} record={record} close={()=>setAction(undefined)}/>}
  </>;
}
