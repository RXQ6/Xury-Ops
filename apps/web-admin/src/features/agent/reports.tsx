import { Input } from '../../design/ui/input';
import { Pagination } from '../../design/ui/pagination';
import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query';
import {
  Activity, ArrowLeft, ArrowRight, Check, CheckCheck, ChevronRight, Copy,
  Database, Download, FileText, Flag, Lightbulb, ListChecks, Play,
  Search, ShieldAlert, ShieldCheck, Sparkles, Square, Wrench, XCircle,
} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import {Link, useLocation, useNavigate, useParams} from 'react-router-dom';
import {getJson, requestJson} from '../../api/client';
import {type Report, type Run} from '../../api/investigations';
import {Button} from '../../design/ui/button';
import {PageHeading, PageState, panelClass, Status, statusTone} from '../../design/module-ui';
import {XuryBot} from '../../design/xury-bot';
import {exportCsv} from '../commerce/csv';
import type {Scope} from '../commerce/records';
import type {RunEvent} from '../../../../../packages/contracts/events';

import {api, root, time, eventText, useRuns, startRequest, useStream} from './runtime';

function runTileTone(status: string): string {
  if (status === '已完成') return 'emerald';
  if (status === '运行中') return 'indigo';
  if (status === '失败') return 'rose';
  return 'slate';
}

function eventVisual(type: RunEvent['type'], finished: boolean) {
  switch (type) {
    case 'run.started': return { icon: <Play size={13} aria-hidden />, tone: 'accent' };
    case 'plan.updated': return { icon: <ListChecks size={13} aria-hidden />, tone: 'accent' };
    case 'tool.started': return { icon: <Wrench size={13} aria-hidden />, tone: finished ? 'positive' : 'accent' };
    case 'tool.completed': return { icon: <Database size={13} aria-hidden />, tone: 'positive' };
    case 'tool.failed': return { icon: <XCircle size={13} aria-hidden />, tone: 'negative' };
    case 'report.ready': return { icon: <FileText size={13} aria-hidden />, tone: 'accent' };
    case 'run.finished': return { icon: <Flag size={13} aria-hidden />, tone: 'positive' };
    default: return { icon: <Check size={13} aria-hidden />, tone: 'positive' };
  }
}

export function RunTable({shopId,sessionId,embedded=false,mode='runs'}:{shopId:string;sessionId?:string;embedded?:boolean;mode?:'runs'|'reports'|'governance'}) {
  const [filter,setFilter]=useState('');
  const [search,setSearch]=useState('');
  const [page,setPage]=useState(1);
  const query=useRuns(shopId);
  const scoped=(query.data??[]).filter(run=>
    (!sessionId||run.sessionId===sessionId) && (mode!=='reports'||run.status==='已完成'));
  const items=scoped.filter(run=>
    (!filter||run.status===filter) && (!search||[run.question,run.id,run.title].some(value=>value.toLowerCase().includes(search.toLowerCase()))));
  const title=mode==='reports'?'调查报告':mode==='governance'?'运行审计':'调查记录';
  const subtitle=mode==='governance'?'追踪 AI 调查任务的执行链路、工具调用与连接状态'
    :mode==='reports'?'汇总已完成的结构化经营调查报告与证据引用':'查看历史调查提问与实时执行进度';
  const headingIcon=mode==='governance'?<Activity size={18}/>:mode==='reports'?<FileText size={18}/>:<ShieldCheck size={18}/>;
  const currentPage=Math.min(page,Math.ceil(items.length/8)||1);
  const runningCount=scoped.filter(r=>r.status==='运行中').length;
  const doneCount=scoped.filter(r=>r.status==='已完成').length;
  const failedCount=scoped.filter(r=>r.status==='失败'||r.status==='已取消').length;
  const statuses=['运行中','已完成','已取消','失败'];

  return <>
    {!embedded&&<PageHeading title={title} icon={headingIcon} description={subtitle}/>}
    {!embedded&&query.data&&<div className="crystal-summary-strip" aria-label="运行概况">
      <div className="crystal-summary-card" data-tone="default">
        <span className="crystal-summary-label"><i className="crystal-summary-dot" aria-hidden/>任务总数</span>
        <strong className="crystal-summary-value">{scoped.length}</strong>
        <small className="crystal-summary-note">当前店铺全部记录</small>
      </div>
      <div className="crystal-summary-card" data-tone="positive">
        <span className="crystal-summary-label"><i className="crystal-summary-dot" aria-hidden/>已完成</span>
        <strong className="crystal-summary-value">{doneCount}</strong>
        <small className="crystal-summary-note">可查看链路与报告</small>
      </div>
      <div className="crystal-summary-card" data-tone={runningCount?'warning':'default'}>
        <span className="crystal-summary-label"><i className="crystal-summary-dot" aria-hidden/>运行中</span>
        <strong className="crystal-summary-value">{runningCount}</strong>
        <small className="crystal-summary-note">{runningCount?'实时流式回传中':'当前无活跃任务'}</small>
      </div>
      <div className="crystal-summary-card" data-tone={failedCount?'negative':'default'}>
        <span className="crystal-summary-label"><i className="crystal-summary-dot" aria-hidden/>失败 / 已取消</span>
        <strong className="crystal-summary-value">{failedCount}</strong>
        <small className="crystal-summary-note">{failedCount?'支持进入详情重试':'链路运行稳定'}</small>
      </div>
    </div>}
    <section className={panelClass+' resource-panel'}>
      {embedded&&<h2 className="crystal-card-title">{title}</h2>}
      <div className="crystal-toolbar">
        {mode!=='reports'&&<div className="resource-states" role="group" aria-label="按运行状态筛选">
          {['',...statuses].map(value=><button type="button" aria-pressed={filter===value} key={value}
            onClick={()=>{setFilter(value);setPage(1);}}>
            {value&&<i className="state-dot" data-tone={statusTone(value)} aria-hidden/>}
            {value||'全部'}
          </button>)}
        </div>}
        <div className="ui-filter flex flex-wrap items-center gap-2">
          <label className="ui-search-wrap">
            <span className="sr-only">搜索调查任务</span>
            <Search size={14} aria-hidden/>
            <Input aria-label="搜索调查任务" className="w-56 max-w-full rounded-full" placeholder="搜索任务、问题或 ID" value={search} onChange={event=>{setSearch(event.target.value);setPage(1);}}/>
          </label>
        </div>
      </div>
      {query.isPending&&<PageState bare kind="loading" message="正在读取历史调查…"/>}
      {query.isError&&<PageState bare kind="error" message={query.error.message} retry={()=>void query.refetch()}/>}
      {query.data&&!items.length&&<PageState bare kind="empty" message="当前没有符合条件的调查。"/>}
      {!!items.length&&<div className="overflow-x-auto"><table className="crystal-table min-w-[540px]">
        <thead><tr><th>调查任务</th><th>运行编号</th><th>创建时间</th><th>状态</th></tr></thead>
        <tbody>{items.slice((currentPage-1)*8,currentPage*8).map(run=><tr key={run.id}>
          <td>
            <Link to={mode==='governance'?'/shops/'+shopId+'/governance/runs/'+run.id:root(shopId)+(mode==='reports'?'/reports/':'/runs/')+run.id}
              className="crystal-entity-link">
              <span className="crystal-tile" data-tone={runTileTone(run.status)} aria-hidden>
                {run.status==='已完成'?<CheckCheck size={15}/>:run.status==='失败'?<XCircle size={15}/>:<Sparkles size={15}/>}
              </span>
              <span className="min-w-0">
                <span className="block font-medium text-foreground">{run.title}</span>
                <span className="block max-w-md truncate text-xs font-normal text-muted-foreground">{run.question}</span>
              </span>
              <ChevronRight size={14} className="crystal-row-arrow" aria-hidden/>
            </Link>
          </td>
          <td><span className="crystal-code">{run.id.slice(0,8)}</span></td>
          <td className="text-muted-foreground tabular-nums">{time(run.startedAt)}</td>
          <td><Status value={run.status}/></td>
        </tr>)}</tbody>
      </table></div>}
      {!!items.length&&<Pagination page={currentPage} pageSize={8} total={items.length} onChange={setPage}/>}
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
  const [copied,setCopied]=useState(false);
  const copyTimer=useRef<number|null>(null);
  useEffect(()=>()=>{if(copyTimer.current!==null) window.clearTimeout(copyTimer.current);},[]);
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
  const timelineEvents=events.filter(event=>event.type!=='message.delta');
  const isFinished=run.status==='已完成';
  const error=cancel.error??retry.error;

  async function copyId() {
    try {
      await navigator.clipboard.writeText(id);
      setCopied(true);
      if(copyTimer.current!==null) window.clearTimeout(copyTimer.current);
      copyTimer.current=window.setTimeout(()=>setCopied(false),1600);
    } catch { /* ignore clipboard errors in restricted contexts */ }
  }

  return <>
    <PageHeading
      title={governance?'运行诊断':run.title}
      icon={<Activity size={18}/>}
      description={`追踪任务 ${id.slice(0,8)} 的执行计划、工具调用与输出结论`}>
      <Button asChild><Link to={governance?'/shops/'+shopId+'/governance/runs':root(shopId)}><ArrowLeft size={14}/>返回</Link></Button>
      {run.status==='运行中'&&<Button onClick={()=>cancel.mutate()} disabled={cancel.isPending}><Square size={14}/>取消任务</Button>}
      {(run.status==='失败'||run.status==='已取消')&&<Button variant="accent" onClick={()=>retry.mutate()} disabled={retry.isPending}>重新调查</Button>}
      {run.report&&<Button variant="accent" asChild><Link to={root(shopId)+'/reports/'+id}>查看报告<ArrowRight size={14}/></Link></Button>}
    </PageHeading>
    {error&&<p role="alert" className="mb-3 text-sm text-negative">{error.message}</p>}
    <div className="trace-layout">
      <section className={panelClass+' overflow-hidden'}>
        <header className="crystal-card-title">
          <div className="flex items-center gap-2.5">
            <h2>任务进度</h2>
            <span className="crystal-code">{timelineEvents.length} 个执行节点</span>
          </div>
          <Status value={run.status}/>
        </header>
        <div className="trace-body">
          <div className="trace-prompt">
            <span className="trace-prompt-role">用户</span>
            <p>{run.question}</p>
          </div>
          {plan&&<div>
            <div className="trace-section-head mb-2"><h3>调查计划 · {plan.payload.steps.length} 步</h3></div>
            <ol aria-label="调查计划" className="trace-pipeline">
              {plan.payload.steps.map((step,index)=><li key={step.id} className="trace-step-card" data-done={isFinished}>
                <i className="trace-step-num" aria-hidden>{index+1}</i>
                <span>{step.title}</span>
              </li>)}
            </ol>
          </div>}
          {message&&<div className="trace-summary" aria-live="polite">
            <XuryBot size={26} mood="happy" interactive/>
            <div className="min-w-0">
              <div className="trace-summary-label"><Sparkles size={12} aria-hidden/>结论摘要</div>
              <p>{message}</p>
            </div>
          </div>}
          {run.error&&<div role="alert" className="flex items-center gap-2 rounded-xl border border-negative/30 bg-negative/8 px-3.5 py-2.5 text-sm text-negative"><ShieldAlert size={16} aria-hidden/>{run.error}</div>}
          {timelineEvents.length>0&&<div>
            <div className="trace-section-head mb-2">
              <h3>执行链路 · 工具与事件追踪</h3>
              <span className="text-[11px] text-muted-foreground">{time(run.startedAt)}</span>
            </div>
            <ol aria-label="工具和执行活动" className="trace-timeline">
              {timelineEvents.map((event,idx)=>{
                const vis=eventVisual(event.type,isFinished);
                return <li key={event.seq} className="trace-event">
                  <span className="trace-node" data-tone={vis.tone}>{vis.icon}</span>
                  <div className="trace-event-main">
                    <p className="trace-event-title">{eventText[event.type]}</p>
                    {'tool' in event.payload&&<div className="trace-event-sub">
                      <span className="crystal-tag" data-tone="indigo">{event.payload.tool}</span>
                    </div>}
                  </div>
                  <span className="trace-seq">#{String(idx+1).padStart(2,'0')}</span>
                </li>;
              })}
            </ol>
          </div>}
        </div>
      </section>
      <aside className="trace-aside" aria-label="调查上下文">
        <section className={panelClass+' overflow-hidden'}>
          <h2 className="crystal-card-title">调查上下文</h2>
          <div className="grid gap-3 p-4">
            <div>
              <span className="mb-1.5 block text-[11px] font-medium text-muted-foreground">任务 ID</span>
              <div className="trace-id-box">
                <code title={id}>{id}</code>
                <button type="button" className="trace-copy-btn" onClick={()=>void copyId()}>
                  {copied?<><Check size={12} aria-hidden/>已复制</>:<><Copy size={12} aria-hidden/>复制</>}
                </button>
              </div>
            </div>
            <dl className="grid grid-cols-2 gap-2">
              <div className="crystal-spec-tile">
                <dt>统计区间</dt>
                <dd className="text-[12.5px]">{run.period==='week'?'最近 7 天':'最近 14 天'}</dd>
              </div>
              <div className="crystal-spec-tile">
                <dt>连接</dt>
                <dd role="status" className="flex items-center gap-1.5 text-[12.5px]">
                  <i className={'state-dot '+(connection==='已接收'?'':'animate-pulse')} data-tone={connection==='已接收'?'positive':'warning'} aria-hidden/>
                  {connection}
                </dd>
              </div>
              <div className="crystal-spec-tile">
                <dt>原始事件</dt>
                <dd className="text-[12.5px]">{events.length} 条</dd>
              </div>
              <div className="crystal-spec-tile">
                <dt>状态</dt>
                <dd className="text-[12.5px]">{run.status}</dd>
              </div>
            </dl>
            <div className="grid gap-2 pt-1">
              <Button className="w-full" asChild><Link to={root(shopId)+'/sessions/'+run.sessionId}>在会话中继续提问</Link></Button>
              {run.report&&<Button variant="accent" className="w-full" asChild><Link to={root(shopId)+'/reports/'+id}>查看完整报告<ArrowRight size={14}/></Link></Button>}
            </div>
          </div>
        </section>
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
    <PageHeading
      title={detail?'证据详情':report.title}
      icon={<FileText size={18}/>}
      description={'生成时间 '+time(report.generatedAt)+' · 数据截至 '+time(report.asOf)+(report.metricVersion?' · '+report.metricVersion:'')}>
      <Button asChild><Link to={detail?reportPath:returnSession??root(shopId)+'/reports'} state={detail?state:undefined}><ArrowLeft size={14}/>返回{detail?'报告':returnSession?'对话':'历史'}</Link></Button>
      <Button onClick={()=>exportCsv(report.title,[['结论',report.headline],['摘要',report.summary],['建议',report.recommendation],...report.evidence.map(item=>[item.title,item.summary])])}><Download size={15}/>导出报告</Button>
    </PageHeading>
    {detail ? <section className={panelClass+' overflow-hidden'}>
      <h2 className="crystal-card-title">{detail.title}</h2>
      <div className="space-y-4 p-5">
        <p className="text-sm leading-relaxed text-foreground">{detail.summary}</p>
        <Button variant="accent" asChild><Link to={detail.path}>打开业务明细<ArrowRight size={14}/></Link></Button>
      </div>
    </section> :
      <div className="trace-layout">
        <article className="grid gap-3 min-w-0">
          <div className="crystal-panel p-5">
            <div className="trace-summary">
              <XuryBot size={28} mood="happy" interactive/>
              <div className="min-w-0">
                <div className="trace-summary-label"><Sparkles size={12} aria-hidden/>核心结论</div>
                <h2 className="text-lg font-semibold tracking-tight text-foreground">{report.headline}</h2>
                <p className="mt-1.5 text-sm text-muted-foreground">{report.summary}</p>
              </div>
            </div>
          </div>
          <div className={panelClass+' overflow-hidden'}>
            <h3 className="crystal-card-title"><span className="inline-flex items-center gap-2"><Lightbulb size={15} className="text-positive" aria-hidden/>行动建议</span></h3>
            <p className="p-4 text-sm leading-relaxed text-foreground">{report.recommendation}</p>
          </div>
          <div className={panelClass+' overflow-hidden'}>
            <h3 className="crystal-card-title"><span className="inline-flex items-center gap-2"><ShieldAlert size={15} className="text-warning" aria-hidden/>数据限制</span></h3>
            <ul className="list-disc space-y-1.5 py-4 pr-5 pl-9 text-sm text-muted-foreground">{report.limits.map(item=><li key={item}>{item}</li>)}</ul>
          </div>
        </article>
        <aside className={panelClass+' overflow-hidden'}>
          <h2 className="crystal-card-title">
            <span>证据引用</span>
            <span className="crystal-code">{report.evidence.length} 条</span>
          </h2>
          {report.evidence.length?<ol className="grid gap-2.5 p-3.5">{report.evidence.map((item,index)=><li key={item.id}>
            <Link className="trace-evidence-card" to={reportPath+'/evidence/'+item.id} state={state}>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-foreground">
                  <span className="crystal-code text-emphasis">E{index+1}</span>
                  <span>{item.title}</span>
                </span>
                <ChevronRight size={14} className="shrink-0 text-muted-foreground" aria-hidden/>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{item.summary}</p>
            </Link>
          </li>)}</ol>:<p className="p-4 text-sm text-muted-foreground">该报告没有可引用数据。</p>}
        </aside>
      </div>}
  </>;
}
