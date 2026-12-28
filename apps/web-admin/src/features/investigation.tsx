import { useQuery } from '@tanstack/react-query';
import { CalendarDays, Check, CircleDot, ClipboardList, FileText, Play, Store, Workflow } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { RunEvent } from '../../../../packages/contracts/events';
import { getJson, type DemoReport, type Shop } from '../api/client';
import { acceptEvent } from '../api/events';
import { Button } from '../design/ui/button';

const runId = 'profit-demo';
const yuan = (amount: string) => '¥' + Math.abs(Number(amount)).toLocaleString('zh-CN');
const eventLabels: Record<RunEvent['type'], string> = {
  'run.started': '调查已开始',
  'plan.updated': '调查计划已确认',
  'tool.started': '开始查询经营指标',
  'tool.completed': '已取得经营指标',
  'tool.failed': '查询经营指标失败',
  'message.delta': '收到结果摘要',
  'approval.required': '等待审批',
  'run.status': '状态已更新',
  'report.ready': '报告已就绪',
  'run.finished': '调查已结束',
};

export function Investigation({ shop }: { shop: Shop }) {
  const connection = useRef<EventSource | null>(null);
  const [events, setEvents] = useState<RunEvent[]>([]);
  const [status, setStatus] = useState('待运行');
  const canRun = shop.id === 'flagship';
  const reportId = events.find(event => event.type === 'report.ready')?.payload.reportId;
  const reportQuery = useQuery({
    queryKey: ['report', shop.id, reportId],
    enabled: !!reportId,
    queryFn: ({ signal }) => getJson<DemoReport>('/api/v1/agent/reports/' + reportId + '?shopId=' + shop.id, signal),
  });
  const report = reportQuery.data;
  const active = status === '正在连接' || status === '接收进度' || status === '正在重连';

  useEffect(() => () => connection.current?.close(), []);

  function stop() {
    connection.current?.close();
    connection.current = null;
    setStatus('已停止查看');
  }

  function start() {
    if (!canRun || connection.current) return;
    setEvents([]);
    setStatus('正在连接');
    const source = new EventSource('/api/v1/agent/runs/' + runId + '/events');
    connection.current = source;
    source.onopen = () => setStatus('接收进度');
    source.onerror = () => {
      if (source.readyState === EventSource.CLOSED) {
        connection.current = null;
        setStatus('连接失败');
      } else setStatus('正在重连');
    };
    source.onmessage = message => {
      let event: RunEvent;
      try {
        event = JSON.parse(message.data) as RunEvent;
      } catch {
        return;
      }
      if (!event || event.runId !== runId || !Number.isSafeInteger(event.seq) || !Object.hasOwn(eventLabels, event.type)) return;
      setEvents(previous => acceptEvent(previous, runId, event));
      if (event.type === 'run.finished') {
        source.close();
        connection.current = null;
        setStatus(event.payload.status === 'succeeded' ? '已完成' : '任务已结束');
      }
    };
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[23px] font-semibold tracking-tight">经营调查</h1>
        {canRun && (active ? <Button onClick={stop}>停止查看进度</Button> : <Button variant="primary" onClick={start}><Play size={15} aria-hidden />运行模拟调查</Button>)}
      </div>
      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_292px]">
        <section className="min-w-0 rounded-lg border border-border bg-card">
          <header className="flex items-center justify-between gap-4 border-b border-border px-5 py-4">
            <div className="flex items-center gap-2.5"><span className="grid size-8 shrink-0 place-items-center rounded-md bg-accent text-emphasis"><Workflow size={17} aria-hidden /></span>
              <div><h2 className="text-sm font-semibold">利润变化调查</h2><p className="text-xs text-muted-foreground">只读 · 模拟</p></div>
            </div>
            <span role="status" className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-muted px-2 py-1 text-xs text-muted-foreground"><span aria-hidden className={'size-1.5 rounded-full ' + (status === '已完成' ? 'bg-positive' : active ? 'bg-emphasis' : 'bg-comparison')} />{status}</span>
          </header>
          <div className="px-5 pt-5 pb-3">
            <p className="text-[15px] font-medium">{canRun ? '净销售收入上涨，哪些项目导致经营贡献利润下滑？' : '当前店铺暂无模拟调查。'}</p>
            {canRun && !events.length && <p className="mt-1 text-[13px] leading-5 text-muted-foreground">运行调查后，将按顺序显示核对步骤和报告。</p>}
          </div>
          {!!events.length && <section aria-labelledby="progress" className="mx-5 my-3 overflow-hidden rounded-md border border-border">
            <div className="flex items-center gap-2 border-b border-border bg-muted px-3 py-2"><ClipboardList size={15} className="text-muted-foreground" aria-hidden /><h3 id="progress" className="text-[13px] font-semibold">任务进度</h3></div>
            <ol aria-label="调查事件" className="py-1">
              {events.map(event => <li key={event.seq} className="mx-3 flex items-start gap-2.5 border-b border-border py-2 last:border-0">
                {event.type === 'tool.started' && !events.some(item => item.type === 'tool.completed') ? <CircleDot size={15} className="mt-0.5 text-emphasis" aria-hidden /> : <Check size={15} className="mt-0.5 text-positive" aria-hidden />}
                <div className="text-[13px]"><span>{eventLabels[event.type]}</span>
                  {event.type === 'plan.updated' && <p className="mt-0.5 text-xs text-muted-foreground">{event.payload.steps.map(step => step.title).join('、')}</p>}
                </div>
              </li>)}
            </ol>
          </section>}
          {reportId && reportQuery.isPending && <p role="status" className="px-5 pb-5 text-sm">正在加载报告…</p>}
          {reportQuery.isError && <div className="space-y-3 px-5 pb-5"><p role="alert">无法加载报告。</p><Button onClick={() => void reportQuery.refetch()}>重试报告</Button></div>}
          {report && <div className="px-5 pt-2 pb-5">
            <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground"><FileText size={15} aria-hidden />调查报告</div>
            <h3 className="mt-1.5 text-lg font-semibold tracking-tight">经营贡献利润{Number(report.contributionChange) < 0 ? '下降' : '增加'} {yuan(report.contributionChange)}</h3>
            <dl className="mt-2 divide-y divide-border text-[13px]">{report.effects.map(effect => <div key={effect.label} className="flex justify-between gap-2 py-2"><dt className="text-muted-foreground">{effect.label}</dt><dd className="font-medium tabular-nums">{Number(effect.amount) < 0 ? '−' : '+'}{yuan(effect.amount)}</dd></div>)}</dl>
          </div>}
        </section>
        <aside aria-label="上下文与证据" className="space-y-3">
          <section className="rounded-lg border border-border bg-card">
            <h2 className="border-b border-border px-4 py-3 text-sm font-semibold">调查上下文</h2>
            <dl className="grid gap-3 px-4 py-3 text-[13px]">
              <div className="grid grid-cols-[1fr_auto] gap-1"><dt className="flex items-center gap-2 text-muted-foreground"><Store size={14} aria-hidden />店铺</dt><dd>{shop.name}</dd></div>
              {canRun && <div><dt className="flex items-center gap-2 text-muted-foreground"><CalendarDays size={14} aria-hidden />分析与对比区间</dt><dd className="ml-5 mt-1 text-xs tabular-nums">{report ? `${report.metricVersion} · 截至 ${report.asOf.slice(0, 10)}` : '最近 7 天对比前 7 天'}</dd></div>}
            </dl>
          </section>
          <section className="rounded-lg border border-border bg-card">
            <h2 className="border-b border-border px-4 py-3 text-sm font-semibold">报告证据</h2>
            {report ? <div className="divide-y divide-border px-4">{report.evidence.map(item => <details key={item.id} className="py-2.5 text-[13px]"><summary className="cursor-pointer">{item.label}</summary><p className="mt-1.5 text-xs tabular-nums text-muted-foreground">{yuan(item.previous)} → {yuan(item.current)} · {report.metricVersion}</p></details>)}</div> :
              <p className="px-4 py-3 text-xs text-muted-foreground">报告生成后可核对数据来源。</p>}
          </section>
        </aside>
      </div>
    </>
  );
}
