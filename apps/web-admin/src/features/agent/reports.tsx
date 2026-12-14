import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query';
import {ArrowLeft, ArrowRight, Check, CircleDot, Download, Square} from 'lucide-react';
import {useState} from 'react';
import {Link, useLocation, useNavigate, useParams} from 'react-router-dom';
import {getJson, requestJson} from '../../api/client';
import {type Report, type Run} from '../../api/investigations';
import {Button} from '../../design/ui/button';
import {inputClass, PageHeading, PageState, panelClass, Status} from '../../design/module-ui';
import {exportCsv} from '../commerce/csv';
import type {Scope} from '../commerce/records';


import {api, root, time, eventText, useRuns, startRequest, useStream} from './runtime';
export function RunTable({shopId,sessionId,embedded=false,mode='runs'}:{shopId:string;sessionId?:string;embedded?:boolean;mode?:'runs'|'reports'|'governance'}) {
  const [filter,setFilter]=useState('');
  const [search,setSearch]=useState('');
  const [page,setPage]=useState(1);
  const query=useRuns(shopId);
  const items=(query.data??[]).filter(run=>
    (!sessionId||run.sessionId===sessionId) && (mode!=='reports'||run.status==='已完成') &&
    (!filter||run.status===filter) && (!search||[run.question,run.id,run.title].some(value=>value.toLowerCase().includes(search.toLowerCase()))));
  const title=mode==='reports'?'调查报告':mode==='governance'?'运行审计':'调查记录';
  const currentPage=Math.min(page,Math.ceil(items.length/8)||1);
  return <>
    {!embedded&&<PageHeading title={title}/>}
    <section className={panelClass}>{embedded&&<h2 className="border-b border-border px-4 py-3 text-sm font-semibold">{title}</h2>}
      <div className="flex flex-wrap gap-2 p-3">
        <input className={inputClass} aria-label="搜索调查任务" placeholder="搜索任务或问题" value={search} onChange={event=>{setSearch(event.target.value);setPage(1);}}/>
        {mode!=='reports'&&<select className={inputClass} aria-label="调查状态" value={filter} onChange={event=>{setFilter(event.target.value);setPage(1);}}><option value="">全部状态</option>{['运行中','已完成','已取消','失败'].map(item=><option key={item}>{item}</option>)}</select>}
      </div>
      {query.isPending&&<PageState kind="loading" message="正在读取历史调查…"/>}
      {query.isError&&<PageState kind="error" message={query.error.message} retry={()=>void query.refetch()}/>}
      {query.data&&!items.length&&<PageState kind="empty" message="当前没有符合条件的调查。"/>}
      {!!items.length&&<div className="overflow-x-auto"><table className="w-full min-w-[520px] text-left text-[13px]"><thead className="border-y border-border bg-muted text-xs text-muted-foreground"><tr><th className="px-3 py-2">调查任务</th><th className="px-3 py-2">创建时间</th><th className="px-3 py-2">状态</th></tr></thead>
        <tbody>{items.slice((currentPage-1)*8,currentPage*8).map(run=><tr key={run.id} className="border-b border-border last:border-0"><td className="px-3 py-2"><Link to={mode==='governance'?'/shops/'+shopId+'/governance/runs/'+run.id:root(shopId)+(mode==='reports'?'/reports/':'/runs/')+run.id} className="font-medium text-emphasis hover:underline">{run.title}</Link><p className="max-w-md truncate text-xs text-muted-foreground">{run.question}</p></td><td className="px-3 py-2 tabular-nums">{time(run.startedAt)}</td><td className="px-3 py-2"><Status value={run.status}/></td></tr>)}</tbody>
      </table></div>}
      {!!items.length&&<div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-3 py-2 text-xs text-muted-foreground">
        <span>共 {items.length} 条 · 第 {currentPage} 页</span><div className="flex gap-2"><Button disabled={currentPage<=1} onClick={()=>setPage(currentPage-1)}>上一页</Button><Button disabled={currentPage*8>=items.length} onClick={()=>setPage(currentPage+1)}>下一页</Button></div>
      </div>}
    </section>
  </>;
}

export function RunPage(props:Scope & { governance?:boolean }) {
  const {id}=useParams();
  return <RunDetails key={id} id={id!} {...props}/>;
}

function RunDetails({shopId,id,governance}:Scope & {id:string;governance?:boolean}) {
  const navigate=useNavigate();
  const client=useQueryClient();
  const query=useQuery({queryKey:['runs',shopId,id],queryFn:({signal})=>getJson<Run>(api+'/runs/'+id+'?shopId='+shopId,signal),
    refetchInterval:query=>query.state.data?.status==='运行中'?1600:false});
  const run=query.data;
  const {events,connection}=useStream(id,shopId,!!run&&run.shopId===shopId);
  const cancel=useMutation({mutationFn:()=>requestJson<Run>(api+'/runs/'+id+'/cancel',{method:'POST'}),onSuccess:()=>client.invalidateQueries({queryKey:['runs',shopId]})});
  const retry=useMutation({mutationFn:()=>startRequest(shopId,{scenario:run!.scenario,question:run!.question,target:run!.target,period:run!.period},run!.sessionId),onSuccess:({runId})=>navigate(root(shopId)+'/runs/'+runId)});
  if (query.isPending) return <PageState kind="loading" message="正在恢复任务…"/>;
  if (query.isError) return <PageState kind="error" message={query.error.message} retry={()=>void query.refetch()}/>;
  if (!run || run.shopId!==shopId) return <PageState kind="error" message="当前店铺无法访问该任务。"/>;
  const plan=events.find(event=>event.type==='plan.updated');
  const message=events.flatMap(event=>event.type==='message.delta'?[event.payload.text]:[]).join('');
  const error=cancel.error??retry.error;
  return <>
    <PageHeading title={governance?'运行诊断':run.title}><Button asChild><Link to={governance?'/shops/'+shopId+'/governance/runs':root(shopId)}><ArrowLeft size={14}/>返回</Link></Button>
      {run.status==='运行中'&&<Button onClick={()=>cancel.mutate()} disabled={cancel.isPending}><Square size={14}/>取消任务</Button>}
      {(run.status==='失败'||run.status==='已取消')&&<Button variant="primary" onClick={()=>retry.mutate()} disabled={retry.isPending}>重新调查</Button>}
      {run.report&&<Button variant="primary" asChild><Link to={root(shopId)+'/reports/'+id}>查看报告<ArrowRight size={14}/></Link></Button>}
    </PageHeading>
    {error&&<p role="alert" className="mb-3 text-sm text-negative">{error.message}</p>}
    <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_290px]">
      <section className={panelClass}>
        <header className="flex items-center justify-between gap-2 border-b border-border px-4 py-3"><h2 className="text-sm font-semibold">任务进度</h2><Status value={run.status}/></header>
        <div className="space-y-3 p-4">
          <div className="rounded-md bg-muted px-3 py-2 text-sm"><span className="mr-2 text-xs text-muted-foreground">用户</span>{run.question}</div>
          {plan&&<ol aria-label="调查计划" className="grid gap-2 rounded-md border border-border p-3 text-[13px]">{plan.payload.steps.map((step,index)=><li key={step.id} className="flex gap-2"><span className="text-muted-foreground">{index+1}.</span>{step.title}</li>)}</ol>}
          {message&&<p className="rounded-md bg-accent px-3 py-2 text-sm" aria-live="polite">{message}</p>}
          {run.error&&<p role="alert" className="text-sm text-negative">{run.error}</p>}
          <ol aria-label="工具和执行活动" className="divide-y divide-border">{events.filter(event=>event.type!=='message.delta').map(event=><li key={event.seq} className="flex items-start gap-2 py-2 text-[13px]">
            {event.type==='tool.started'?<CircleDot size={15} className="mt-0.5 text-emphasis"/>:<Check size={15} className="mt-0.5 text-positive"/>}
            <div><p>{eventText[event.type]}</p>{'tool' in event.payload&&<p className="text-xs text-muted-foreground">{event.payload.tool}</p>}</div>
          </li>)}</ol>
        </div>
      </section>
      <aside className={panelClass+' p-4 text-[13px]'}>
        <h2 className="mb-2 font-semibold">调查上下文</h2>
        <dl className="space-y-2 text-muted-foreground"><div><dt>任务 ID</dt><dd className="break-all text-xs">{id}</dd></div><div><dt>统计区间</dt><dd>{run.period==='week'?'最近 7 天':'最近 14 天'}</dd></div><div><dt>连接</dt><dd role="status">{connection}</dd></div></dl>
        <Button className="mt-3" asChild><Link to={root(shopId)+'/sessions/'+run.sessionId}>在会话中继续提问</Link></Button>
      </aside>
    </div>
  </>;
}

export function ReportPage({shopId}:Scope) {
  const {id,evidenceId}=useParams();
  const {state}=useLocation();
  const query=useQuery({queryKey:['reports',shopId,id],queryFn:({signal})=>getJson<Report>(api+'/reports/'+id+'?shopId='+shopId,signal)});
  if (query.isPending) return <PageState kind="loading" message="正在加载调查报告…"/>;
  if (query.isError) return <PageState kind="error" message={query.error.message} retry={()=>void query.refetch()}/>;
  const report=query.data;
  const detail=report.evidence.find(item=>item.id===evidenceId);
  const reportPath=root(shopId)+'/reports/'+id;
  const returnSession=typeof state?.sessionId==='string' && typeof state?.runId==='string' ?
    root(shopId)+'/sessions/'+encodeURIComponent(state.sessionId)+'#run-'+encodeURIComponent(state.runId) : null;
  if (evidenceId&&!detail) return <PageState kind="error" message="在该报告中未找到证据。"/>;
  return <>
    <PageHeading title={detail?'证据详情':report.title} description={'生成时间 '+time(report.generatedAt)+' · 数据截至 '+time(report.asOf)+(report.metricVersion?' · '+report.metricVersion:'')}>
      <Button asChild><Link to={detail?reportPath:returnSession??root(shopId)+'/reports'} state={detail?state:undefined}><ArrowLeft size={14}/>返回{detail?'报告':returnSession?'对话':'历史'}</Link></Button>
      <Button onClick={()=>exportCsv(report.title,[['结论',report.headline],['摘要',report.summary],['建议',report.recommendation],...report.evidence.map(item=>[item.title,item.summary])])}><Download size={15}/>导出报告</Button>
    </PageHeading>
    {detail ? <section className={panelClass+' space-y-3 p-4'}><h2 className="font-semibold">{detail.title}</h2><p className="text-sm">{detail.summary}</p><Button asChild><Link to={detail.path}>打开业务明细<ArrowRight size={14}/></Link></Button></section> :
      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_315px]">
        <article className={panelClass+' space-y-4 p-4'}><div><h2 className="text-lg font-semibold">{report.headline}</h2><p className="mt-1 text-sm text-muted-foreground">{report.summary}</p></div>
          <div className="border-t border-border pt-3"><h3 className="mb-1 text-sm font-semibold">建议</h3><p className="text-sm">{report.recommendation}</p></div>
          <div className="border-t border-border pt-3"><h3 className="mb-1 text-sm font-semibold">数据限制</h3><ul className="list-disc pl-5 text-sm text-muted-foreground">{report.limits.map(item=><li key={item}>{item}</li>)}</ul></div>
        </article>
        <aside className={panelClass}><h2 className="border-b border-border px-4 py-3 text-sm font-semibold">证据引用</h2>
          {report.evidence.length?<ol className="divide-y divide-border">{report.evidence.map((item,index)=><li key={item.id} className="px-4 py-2.5"><Link className="text-[13px] font-medium text-emphasis hover:underline" to={reportPath+'/evidence/'+item.id} state={state}>{index+1}. {item.title}</Link><p className="mt-1 text-xs text-muted-foreground">{item.summary}</p></li>)}</ol>:<p className="p-4 text-sm text-muted-foreground">该报告没有可引用数据。</p>}
        </aside>
      </div>}
  </>;
}
