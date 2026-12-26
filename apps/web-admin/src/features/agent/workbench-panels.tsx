import { Activity, ArrowRight, BookOpen, Check, CircleDot, Clock3, FileText, MessageSquare, Plus, Search, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { RunEvent } from '../../../../../packages/contracts/events';
import type { ChatSessionSummary, Run } from '../../api/investigations';
import { Button } from '../../design/ui/button';

export type InspectorSelection = {
  view: 'evidence' | 'activity' | 'context';
  runId?: string;
  evidenceId?: string;
};

const tabs = [
  { value: 'evidence', label: '证据', icon: BookOpen },
  { value: 'activity', label: '活动', icon: Activity },
  { value: 'context', label: '上下文', icon: FileText },
] as const;

const toolNames: Record<string, string> = {
  'sales.overview': '核对销售与利润',
  'inventory.risk': '核对库存风险',
  'ads.performance': '核对广告表现',
  'commerce.snapshot': '汇总经营数据',
};

const date = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
});
const day = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' });
const wideQuery = '(min-width: 80rem)';
const subscribe = (onChange: () => void) => {
  const media = window.matchMedia(wideQuery);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
};

export function useWideWorkbench() {
  return useSyncExternalStore(subscribe, () => window.matchMedia(wideQuery).matches);
}

export function WorkbenchDialog({ label, onClose, children }: {
  label: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return <dialog ref={ref} className="agent-drawer" aria-label={label} onCancel={event => {
    event.preventDefault();
    onClose();
  }} onClick={event => {
    if (event.target === event.currentTarget) onClose();
  }}>{children}</dialog>;
}

export function SessionRail({ sessions, loading, error, retry, base, sessionId, onNavigate, onNew, onClose }: {
  sessions: ChatSessionSummary[];
  loading: boolean;
  error?: string;
  retry: () => void;
  base: string;
  sessionId?: string;
  onNavigate: () => void;
  onNew: () => void;
  onClose?: () => void;
}) {
  const [search, setSearch] = useState('');
  const term = search.trim().toLocaleLowerCase();
  const matches = sessions.filter(session => session.title.toLocaleLowerCase().includes(term));
  const today = day.format(new Date());
  const groups = [
    { title: '运行中', sessions: matches.filter(session => session.running && !session.archived) },
    { title: '今天', sessions: matches.filter(session => !session.archived && !session.running && day.format(new Date(session.updatedAt)) === today) },
    { title: '近期', sessions: matches.filter(session => !session.archived && !session.running && day.format(new Date(session.updatedAt)) !== today) },
    { title: '已归档', sessions: matches.filter(session => session.archived) },
  ];

  return <nav className="agent-rail" aria-label="会话历史">
    <div className="flex items-center justify-between gap-2">
      <h2 className="text-sm font-semibold">会话历史</h2>
      {onClose && <Button variant="ghost" aria-label="关闭会话历史" className="size-8 min-h-0 p-0" onClick={onClose}><X size={16} aria-hidden /></Button>}
    </div>
    <Button asChild variant="outline" className="agent-new-btn mt-3 w-full justify-start"><Link to={base} onClick={onNew}><Plus size={16} aria-hidden />新对话</Link></Button>
    <label className="agent-search mt-3">
      <Search size={15} aria-hidden />
      <input type="search" aria-label="搜索对话" placeholder="搜索对话" value={search} onChange={event => setSearch(event.target.value)} />
    </label>
    <div className="agent-rail-scroll">
      {loading && <p role="status" className="agent-muted">正在加载对话…</p>}
      {error && <div className="agent-muted" role="alert"><p>{error}</p><Button variant="ghost" onClick={retry}>重试</Button></div>}
      {!loading && !error && !matches.length && <p className="agent-muted">{term ? '没有匹配的对话' : '暂无对话'}</p>}
      {groups.filter(group => group.sessions.length).map(group => <section key={group.title} className="mb-4">
        <h3 className="mb-1 px-2 text-xs font-medium text-muted-foreground">{group.title}</h3>
        <ul>{group.sessions.map(session => <li key={session.id}>
          <Link className="agent-session-link" aria-current={sessionId === session.id ? 'page' : undefined} title={session.title}
            to={base + '/sessions/' + session.id} onClick={onNavigate}>
            <MessageSquare size={14} aria-hidden className="shrink-0" /><span className="truncate">{session.title}</span>
          </Link>
        </li>)}</ul>
      </section>)}
    </div>
    <Link to={base + '/reports'} onClick={onNavigate} className="agent-session-link agent-history-link"><FileText size={15} aria-hidden />历史报告<ArrowRight size={13} className="ml-auto" aria-hidden /></Link>
  </nav>;
}

export function WorkbenchInspector({ selection, onChange, onClose, run, events, connection, shopName, base, currentContext }: {
  selection: InspectorSelection;
  onChange: (selection: InspectorSelection) => void;
  onClose: () => void;
  run?: Run;
  events: RunEvent[];
  connection: string;
  shopName: string;
  base: string;
  currentContext: { target: string; period: string; scenario: string };
}) {
  const evidenceHeading = useRef<HTMLHeadingElement>(null);
  const selectedEvidence = run?.report?.evidence.find(item => item.id === selection.evidenceId);
  const plan = events.filter(event => event.type === 'plan.updated').at(-1);
  const approval = events.filter(event => event.type === 'approval.required').at(-1);
  const activity = events.filter(event => event.type === 'tool.started' || event.type === 'tool.completed' || event.type === 'tool.failed');
  const report = run?.report;

  useEffect(() => {
    if (selection.view === 'evidence' && selection.evidenceId) evidenceHeading.current?.focus();
  }, [selection.view, selection.evidenceId, selection.runId]);

  return <aside className="agent-inspector" aria-label="工作台详情">
    <div className="agent-inspector-heading">
      <h2 className="text-sm font-semibold">调查详情</h2>
      <Button variant="ghost" aria-label="关闭详情" className="size-8 min-h-0 p-0" onClick={onClose}><X size={17} aria-hidden /></Button>
    </div>
    <div role="group" aria-label="详情视图" className="agent-inspector-tabs">
      {tabs.map(({ value, label, icon: Icon }) => <button key={value} type="button" aria-pressed={selection.view === value}
        onClick={() => onChange({ ...selection, view: value })}><Icon size={14} aria-hidden />{label}</button>)}
    </div>
    <div className="agent-inspector-body">
      {selection.view === 'evidence' && (report?.evidence.length ? <>
        <dl className="agent-context-data">
          <div><dt>数据截至</dt><dd>{date.format(new Date(report.asOf))}</dd></div>
          {report.metricVersion && <div><dt>指标口径</dt><dd>{report.metricVersion}</dd></div>}
        </dl>
        <ol className="divide-y divide-border">
          {report.evidence.map((item, index) => <li key={item.id} className="py-2">
            <button type="button" className="agent-evidence-row" aria-pressed={selectedEvidence?.id === item.id}
              onClick={() => onChange({ ...selection, evidenceId: item.id })}>
              <span className="agent-citation">{index + 1}</span><span>{item.title}</span>
            </button>
            {selectedEvidence?.id === item.id && <section className="agent-evidence-detail">
              <h3 className="text-sm font-semibold" ref={evidenceHeading} tabIndex={-1}>{item.title}</h3>
              <p className="mt-1 break-words text-sm leading-6 text-muted-foreground">{item.summary}</p>
              <Link className="agent-text-link mt-2" to={item.path}>打开业务明细<ArrowRight size={14} aria-hidden /></Link>
            </section>}
          </li>)}
        </ol>
      </> : <p className="agent-muted">{run?.status === '运行中' ? '调查完成后可以查看证据。' : '当前没有可查看的证据。'}</p>)}
      {selection.view === 'activity' && (run ? <>
        <div className="mb-4">
          <h3 className="text-sm font-semibold">{run.title}</h3>
          <p className="mt-1 text-xs text-muted-foreground">{run.status} · {date.format(new Date(run.startedAt))}</p>
          {run.status === '运行中' && connection !== '已连接' && connection !== '已接收' &&
            <p className="mt-1 text-xs text-muted-foreground" role="status">{connection}</p>}
        </div>
        <h3 className="text-xs font-semibold text-muted-foreground">调查计划</h3>
        {plan ? <ol className="agent-activity-list">{plan.payload.steps.map((step, index) => <li key={step.id}>
          <span className="agent-citation">{index + 1}</span><span>{step.title}</span>
        </li>)}</ol> : <p className="agent-muted">{run.status === '运行中' ? '正在读取调查计划…' : '暂无执行步骤。'}</p>}
        {!!activity.length && <><h3 className="mt-4 text-xs font-semibold text-muted-foreground">工具活动</h3>
          <ol className="agent-activity-list">{activity.map(event => <li key={event.seq}>
            {event.type === 'tool.completed' ? <Check size={15} className="text-positive" aria-hidden /> :
              event.type === 'tool.failed' ? <X size={15} className="text-negative" aria-hidden /> : <CircleDot size={15} className="text-emphasis" aria-hidden />}
            <span>{toolNames[event.payload.tool] ?? event.payload.tool}<small className="block text-muted-foreground">
              {event.type === 'tool.completed' ? '已取得数据' : event.type === 'tool.failed' ? '查询失败' : '开始查询'}
            </small></span>
          </li>)}</ol></>}
        {approval && <Link className="agent-text-link mt-3" to={base.replace(/\/agent$/, '') + '/approvals/' + encodeURIComponent(approval.payload.approvalId)}>查看审批<ArrowRight size={14} aria-hidden /></Link>}
        <Link className="agent-text-link mt-4" to={base + '/runs/' + run.id}>打开执行详情<ArrowRight size={14} aria-hidden /></Link>
      </> : <p className="agent-muted">发起调查后可以查看执行过程。</p>)}
      {selection.view === 'context' && <dl className="agent-context-data">
        <div><dt>当前店铺</dt><dd>{shopName}</dd></div>
        <div><dt>统计区间</dt><dd>{periodLabel(run?.period ?? currentContext.period)}</dd></div>
        <div><dt>调查主题</dt><dd>{run?.title ?? (currentContext.scenario || '根据问题选择')}</dd></div>
        {(run ? run.target : currentContext.target) && <div><dt>业务对象</dt><dd>{run ? run.target : currentContext.target}</dd></div>}
        {run && <div><dt>发起时间</dt><dd>{date.format(new Date(run.startedAt))}</dd></div>}
      </dl>}
    </div>
  </aside>;
}

export function periodLabel(period: string) {
  if (period === 'week') return '最近 7 天';
  if (period === 'fortnight') return '最近 14 天';
  return '沿用会话区间';
}

export function PendingLabel({ children }: { children: ReactNode }) {
  return <span className="inline-flex items-center gap-2 text-[13px] text-muted-foreground"><Clock3 size={15} className="text-emphasis" aria-hidden />{children}</span>;
}
