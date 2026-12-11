import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpRight, Boxes, CalendarDays, ChartNoAxesCombined, Check, CircleDot, Download, Megaphone, PanelLeft, PanelRight, Square, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { RunEvent } from '../../../../packages/contracts/events';
import { getJson, requestJson } from '../api/client';
import { canRead } from '../api/commerce';
import { acceptEvent } from '../api/events';
import { agentShopPath, scenarios, type AgentTurn, type ChatNote, type ChatSessionSummary, type Report, type Run, type Scenario } from '../api/investigations';
import { Button } from '../design/ui/button';
import { inputClass, PageHeading, PageState, panelClass, Status } from '../design/module-ui';
import { exportCsv, type Scope } from './business-pages';
import { PendingLabel, SessionRail, WorkbenchDialog, WorkbenchInspector, periodLabel, useWideWorkbench, type InspectorSelection } from './agent/workbench-panels';
import './agent/workbench.css';

const api = '/api/v1/agent';
const root = (shopId:string) => '/shops/'+shopId+'/agent';
const time = (value:string) => new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false});
const defaultQuestion:Record<Scenario,string> = {
  profit:'经营贡献利润有哪些变化？', inventory:'当前库存是否存在缺货风险？',
  ads:'广告计划的 ROAS 表现如何？', combined:'汇总经营、库存和广告的主要发现。',
};
const eventText:Record<RunEvent['type'],string> = {
  'run.started':'调查开始','plan.updated':'已生成计划','tool.started':'开始查询','tool.completed':'已取得数据',
  'tool.failed':'工具查询失败','message.delta':'更新摘要','approval.required':'等待人工审批','run.status':'更新任务状态',
  'report.ready':'报告已生成','run.finished':'任务已结束',
};

function useRuns(shopId:string) {
  return useQuery({queryKey:['runs',shopId],queryFn:({signal})=>getJson<Run[]>(api+'/runs?shopId='+shopId,signal),
    refetchInterval:query=>query.state.data?.some(run=>run.status==='运行中')?1600:false});
}

function startRequest(shopId:string, data:{scenario:Scenario;question:string;target?:string;period?:string;demoFailure?:boolean}, sessionId?:string) {
  return (async () => {
    const session=sessionId?{id:sessionId}:await requestJson<{id:string}>(api+'/sessions',{method:'POST',body:JSON.stringify({shopId})});
    return requestJson<{runId:string}>(api+'/sessions/'+session.id+'/runs',{method:'POST',body:JSON.stringify({...data,shopId})});
  })();
}

export function AgentHome(props: Scope & { shopName: string }) {
  const { id } = useParams();
  const { search } = useLocation();
  return <ConversationWorkspace key={id ?? search} {...props} sessionId={id} />;
}

const suggestedQuestions = [
  { text: '最近 7 天利润为什么下降？', label: '利润变化', icon: ChartNoAxesCombined },
  { text: '当前哪些 SKU 存在缺货风险？', label: '库存风险', icon: Boxes },
  { text: '广告计划的 ROAS 表现如何？', label: '广告表现', icon: Megaphone },
];

function ConversationWorkspace({ shopId, shopName, profile, sessionId }: Scope & { shopName: string; sessionId?: string }) {
  const [search] = useSearchParams();
  const { hash } = useLocation();
  const initial = search.get('scenario');
  const [scenario, setScenario] = useState<Scenario | ''>(initial && Object.hasOwn(scenarios, initial) ? initial as Scenario : '');
  const [target, setTarget] = useState(search.get('target') ?? '');
  const initialPeriod = search.get('window');
  const [period, setPeriod] = useState(initialPeriod === 'week' || initialPeriod === 'fortnight' ? initialPeriod : '');
  const [question, setQuestion] = useState('');
  const [titleDraft, setTitleDraft] = useState<string>();
  const [objectKind, setObjectKind] = useState<'' | 'inventory' | 'ads'>('');
  const [historyOpen, setHistoryOpen] = useState(true);
  const [historyDrawer, setHistoryDrawer] = useState(false);
  const [selection, setSelection] = useState<InspectorSelection>();
  const [followLatest, setFollowLatest] = useState(true);
  const input = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const inspectorTrigger = useRef<HTMLElement>(null);
  const historyTrigger = useRef<HTMLButtonElement>(null);
  const draftSessionId = useRef<string>(null);
  const draftTurn = useRef<{ fingerprint:string; id:string }>(null);
  const restoredHash = useRef('');
  const wide = useWideWorkbench();
  const client = useQueryClient();
  const navigate = useNavigate();
  const base = root(shopId);
  const shopApi = agentShopPath(shopId);
  const canSeeAds = ['admin', 'operator', 'ads', 'finance'].includes(profile.role);
  const mayChooseInventory = canRead(profile.role, 'inventory');
  const mayChooseAds = canSeeAds && canRead(profile.role, 'ads');
  const objects = useQuery({
    queryKey:['agent-objects',shopId,objectKind],
    enabled:!!objectKind,
    queryFn:({signal}) => getJson<{items:{id:string;name:string}[]}>(
      '/api/v1/shops/' + encodeURIComponent(shopId) + '/' + objectKind + '?pageSize=50',signal),
  });
  const runs = useRuns(shopId);
  const sessions = useQuery({
    queryKey: ['chat-sessions', shopId],
    queryFn: ({ signal }) => getJson<ChatSessionSummary[]>(shopApi + '/sessions', signal),
  });
  const notes = useQuery({
    queryKey: ['chat-notes', shopId, sessionId], enabled: !!sessionId,
    queryFn: ({ signal }) => getJson<ChatNote[]>(api + '/sessions/' + sessionId + '/messages?shopId=' + shopId, signal),
  });
  const sessionRuns = sessionId ? (runs.data ?? []).filter(run => run.sessionId === sessionId) : [];
  const active = sessionRuns.find(run => run.status === '运行中');
  const latestRun = sessionRuns.reduce<Run | undefined>((latest, run) => !latest || run.startedAt > latest.startedAt ? run : latest, undefined);
  const selectedRun = selection?.runId ? sessionRuns.find(run => run.id === selection.runId) : latestRun;
  const activeStream = useStream(active?.id ?? '', shopId, !!active, true);
  const inspectedStream = useStream(selectedRun?.id ?? '', shopId,
    selection?.view === 'activity' && !!selectedRun && selectedRun.id !== active?.id, true);
  const inspectorStream = selectedRun?.id === active?.id ? activeStream : inspectedStream;
  const turns = [
    ...sessionRuns.map(run => ({ at: run.startedAt, run, note: null })),
    ...(notes.data ?? []).map(note => ({ at: note.createdAt, run: null, note })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  const sessionLoading = !!sessionId && (notes.isPending || runs.isPending);
  const sessionError = sessionId ? notes.error ?? runs.error : null;
  const currentSession = sessions.data?.find(session => session.id === sessionId);
  const archived = !!currentSession?.archived;
  const sessionUpdate = useMutation({
    mutationFn: (details: { title?:string; archived?:boolean }) => requestJson(shopApi + '/sessions/' + sessionId, {
      method:'PATCH', body:JSON.stringify(details),
    }),
    onSuccess: async () => {
      await client.invalidateQueries({queryKey:['chat-sessions',shopId]});
      setTitleDraft(undefined);
    },
  });

  const send = useMutation({
    mutationFn: async (text: string) => {
      const id = sessionId ?? (draftSessionId.current ??= crypto.randomUUID());
      if (!sessionId) {
        await requestJson(shopApi + '/sessions', { method: 'POST', body: JSON.stringify({clientSessionId:id}) });
      }
      const context: AgentTurn['context'] = {
        scenario:scenario || undefined, target:target || undefined,
        period:period === 'week' || period === 'fortnight' ? period : undefined,
      };
      const demoFailure = import.meta.env.DEV && search.get('demo') === 'timeout';
      const fingerprint = JSON.stringify([text,context,demoFailure]);
      if (draftTurn.current?.fingerprint !== fingerprint) draftTurn.current = {fingerprint,id:crypto.randomUUID()};
      await requestJson(shopApi + '/sessions/' + id + '/turns', {
        method:'POST', body:JSON.stringify({clientTurnId:draftTurn.current.id,text,context,demoFailure} satisfies AgentTurn),
      });
      return id;
    },
    onSuccess: id => Promise.all([
      client.invalidateQueries({ queryKey: ['runs', shopId] }),
      client.invalidateQueries({ queryKey: ['chat-notes', shopId, id] }),
      client.invalidateQueries({ queryKey: ['chat-sessions', shopId] }),
    ]),
  });
  const cancel = useMutation({
    mutationFn: (id: string) => requestJson<Run>(api + '/runs/' + id + '/cancel', { method: 'POST' }),
    onSettled: () => client.invalidateQueries({ queryKey: ['runs', shopId] }),
  });
  const retry = useMutation({
    mutationFn: (run: Run) => startRequest(shopId, { scenario: run.scenario, question: run.question, target: run.target, period: run.period }, run.sessionId),
    onSuccess: () => client.invalidateQueries({ queryKey: ['runs', shopId] }),
  });

  useLayoutEffect(() => {
    const viewport = log.current;
    if (!viewport || !turns.length) return;
    const targetId = hash.slice(1);
    const anchor = hash && restoredHash.current !== hash ? document.getElementById(targetId) : null;
    if (anchor && viewport.contains(anchor)) {
      restoredHash.current = hash;
      viewport.scrollTop += anchor.getBoundingClientRect().top - viewport.getBoundingClientRect().top - 16;
      if (viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight >= 72) {
        setFollowLatest(false);
      }
      return;
    }
    if (followLatest) viewport.scrollTop = viewport.scrollHeight;
  }, [sessionLoading, turns.length, activeStream.events.length, active?.id, followLatest, hash]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = question.trim() || (scenario ? defaultQuestion[scenario] : '');
    if (!text || send.isPending || active || archived || sessionLoading || sessionError) return;
    setFollowLatest(true);
    send.mutate(text, { onSuccess: id => {
      draftTurn.current = null;
      setQuestion('');
      setScenario('');
      setTarget('');
      setPeriod('');
      if (!sessionId) navigate(base + '/sessions/' + id);
    } });
  }

  function inspect(next: InspectorSelection, trigger: HTMLElement) {
    inspectorTrigger.current = trigger;
    setSelection(next);
  }

  function closeInspector() {
    setSelection(undefined);
    requestAnimationFrame(() => inspectorTrigger.current?.focus({ preventScroll: true }));
  }

  function closeHistory(restoreFocus = true) {
    setHistoryDrawer(false);
    if (restoreFocus) requestAnimationFrame(() => historyTrigger.current?.focus({ preventScroll: true }));
  }

  const railProps = {
    sessions: sessions.data ?? [], loading: sessions.isPending, error: sessions.error?.message,
    retry: () => void sessions.refetch(), base, sessionId, onNavigate: () => closeHistory(false),
    onNew: () => {
      closeHistory(false);
      if (!sessionId && !search.size && !send.isPending) {
        send.reset();
        draftSessionId.current = null;
        setQuestion('');
        setScenario('');
        setTarget('');
        setPeriod('');
        input.current?.focus();
      }
    },
  };
  const inspector = selection && <WorkbenchInspector selection={selection} onChange={setSelection} onClose={closeInspector}
    run={selectedRun} events={inspectorStream.events} connection={inspectorStream.connection}
    shopName={shopName} base={base} currentContext={{ target, period, scenario: scenario ? scenarios[scenario] : '' }} />;
  const title = currentSession?.title ?? turns[0]?.note?.question ?? turns[0]?.run?.question;
  const failure = send.error ?? cancel.error ?? retry.error;
  const compose = <form className="agent-composer" onSubmit={submit}>
    <label className="sr-only" htmlFor="agent-question">调查问题</label>
    <textarea id="agent-question" ref={input} rows={2} maxLength={500} value={question} readOnly={send.isPending} disabled={archived}
      placeholder={archived ? '恢复会话后可继续提问' : sessionId ? '继续向经营助手提问…' : '例如，帮我看看最近 7 天的贡献利润'}
      onChange={event => setQuestion(event.target.value)} onKeyDown={event => {
        if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return;
        event.preventDefault();
        event.currentTarget.form?.requestSubmit();
      }} />
    <div className="agent-composer-controls">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {(mayChooseInventory || mayChooseAds) && <Button type="button" variant="ghost" disabled={archived || send.isPending}
          className="min-h-8 px-2 text-xs" onClick={() => setObjectKind(mayChooseInventory ? 'inventory' : 'ads')}>关联对象</Button>}
        <label className="agent-chip">
          <CalendarDays size={14} aria-hidden />
          <span className="sr-only">统计区间</span>
          <select value={period} onChange={event => setPeriod(event.target.value)} disabled={send.isPending}>
            <option value="">{sessionId ? '沿用区间' : '时间范围'}</option>
            <option value="week">最近 7 天</option><option value="fortnight">最近 14 天</option>
          </select>
        </label>
        {scenario && <span className="agent-chip">{scenarios[scenario]}<button type="button" disabled={send.isPending} aria-label="移除调查类型" onClick={() => setScenario('')}><X size={13} aria-hidden /></button></span>}
        {target && <span className="agent-chip" title={target}><span className="max-w-28 truncate">{target}</span><button type="button" disabled={send.isPending} aria-label="移除业务对象" onClick={() => setTarget('')}><X size={13} aria-hidden /></button></span>}
      </div>
      {active ? <Button onClick={() => cancel.mutate(active.id)} type="button" variant="outline" disabled={cancel.isPending} aria-label="停止当前调查"><Square size={14} aria-hidden /></Button> :
        <Button variant="primary" type="submit" aria-label={send.isPending ? '正在发送' : '发送'} disabled={send.isPending || archived || sessionLoading || !!sessionError || (!question.trim() && !scenario)}>
          <ArrowUp size={18} aria-hidden />
        </Button>}
    </div>
    {failure && <p className="agent-form-error" role="alert">{failure.message}</p>}
  </form>;

  return <div className="agent-workbench">
    {wide && historyOpen && <SessionRail {...railProps} />}
    {!wide && historyDrawer && <WorkbenchDialog label="会话历史" onClose={closeHistory}>
      <SessionRail {...railProps} onClose={closeHistory} />
    </WorkbenchDialog>}
    <section className="agent-conversation" aria-label="经营助手工作区">
      <header className="agent-conversation-heading">
        <Button variant="ghost" ref={historyTrigger} className="size-8 min-h-0 shrink-0 p-0"
          aria-label={wide && historyOpen ? '收起会话历史' : '打开会话历史'} aria-expanded={wide ? historyOpen : historyDrawer}
          onClick={() => wide ? setHistoryOpen(open => !open) : setHistoryDrawer(true)}><PanelLeft size={17} aria-hidden /></Button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-semibold" title={title}>{title || '经营助手'}</h1>
          <p className="truncate text-xs text-muted-foreground">{shopName}</p>
        </div>
        <span className="agent-demo">演示</span>
        {currentSession && <details className="agent-session-menu">
          <summary aria-label="会话操作">•••</summary>
          <div>
            <Button variant="ghost" onClick={() => setTitleDraft(currentSession.title)}>重命名会话</Button>
            <Button variant="ghost" disabled={sessionUpdate.isPending || !!active} onClick={() => sessionUpdate.mutate({archived:!archived})}>{archived?'恢复会话':'归档会话'}</Button>
          </div>
        </details>}
        <Button variant="ghost" className="size-8 min-h-0 shrink-0 p-0" title="查看上下文" aria-label="查看上下文"
          onClick={event => inspect({ view: 'context' }, event.currentTarget)}><PanelRight size={17} aria-hidden /></Button>
      </header>
      {titleDraft !== undefined && <WorkbenchDialog label="重命名会话" onClose={() => setTitleDraft(undefined)}>
        <form className="agent-rename" onSubmit={event => { event.preventDefault(); sessionUpdate.mutate({title:titleDraft}); }}>
          <label htmlFor="agent-title">会话名称</label>
          <input id="agent-title" className={inputClass} value={titleDraft} onChange={event => setTitleDraft(event.target.value)} maxLength={80} autoFocus />
          {sessionUpdate.error && <p role="alert">{sessionUpdate.error.message}</p>}
          <Button type="button" onClick={() => setTitleDraft(undefined)}>取消</Button>
          <Button type="submit" variant="primary" disabled={!titleDraft.trim() || sessionUpdate.isPending}>保存名称</Button>
        </form>
      </WorkbenchDialog>}
      {titleDraft === undefined && sessionUpdate.error && <p className="agent-form-error" role="alert">{sessionUpdate.error.message}</p>}
      <div className="agent-scroll" ref={log} onScroll={event => {
        const { scrollTop, clientHeight, scrollHeight } = event.currentTarget;
        setFollowLatest(scrollHeight - scrollTop - clientHeight < 72);
      }}>
        <div className="agent-reading" role="log" aria-label="对话消息" aria-live="polite">
          {sessionLoading && <div className="agent-skeleton" role="status"><span>正在恢复对话…</span><i /><i /></div>}
          {sessionError && <div className="agent-muted" role="alert"><p>{sessionError.message}</p>
            <Button variant="ghost" onClick={() => void Promise.all([notes.refetch(), runs.refetch()])}>重试加载</Button>
          </div>}
          {!sessionLoading && !sessionError && !turns.length && <div className="agent-start">
            <span className="agent-mark"><ChartNoAxesCombined size={22} aria-hidden /></span>
            <h2>今天想了解店铺的什么？</h2>
            <p>询问利润变化、库存风险或广告表现，查看结论和经营数据。</p>
            <div className="agent-suggestions">
              {suggestedQuestions.slice(0, canSeeAds ? undefined : 2).map(({ text, label, icon: Icon }) => <button type="button" key={text}
                disabled={send.isPending} onClick={() => {
                  setQuestion(text);
                  setScenario('');
                  setTarget('');
                  input.current?.focus();
                }}>
                <Icon size={16} aria-hidden /><span className="min-w-0"><small>{label}</small><span>{text}</span></span><ArrowUpRight size={14} aria-hidden />
              </button>)}
            </div>
          </div>}
          {turns.map(turn => turn.note ? <article key={turn.note.id} className="agent-turn">
            <UserMessage text={turn.note.question} />
            <AssistantMessage><p className="whitespace-pre-wrap">{turn.note.answer}</p></AssistantMessage>
          </article> : turn.run && <ChatRun key={turn.run.id} run={turn.run} stream={turn.run.id === active?.id ? activeStream : undefined}
            showInspector={inspect} cancel={cancel.mutate} retry={retry.mutate}
            stopping={cancel.isPending && cancel.variables === turn.run.id}
            busy={cancel.isPending || retry.isPending || send.isPending || (!!active && active.id !== turn.run.id)} />)}
        </div>
      </div>
      <div className="agent-compose-dock">
        {!followLatest && <Button className="agent-jump" onClick={() => setFollowLatest(true)}><ArrowDown size={15} aria-hidden />跳到最新</Button>}
        {compose}
      </div>
    </section>
    {objectKind && <WorkbenchDialog label="关联业务对象" onClose={() => setObjectKind('')}>
      <div className="agent-object-picker">
        <header className="flex items-center justify-between"><h2>关联业务对象</h2><Button variant="ghost" aria-label="关闭对象选择" onClick={() => setObjectKind('')}><X size={16} aria-hidden /></Button></header>
        <label>对象类型<select className={inputClass} value={objectKind} onChange={event => setObjectKind(event.target.value === 'ads' ? 'ads' : 'inventory')}>
          {mayChooseInventory && <option value="inventory">库存</option>}
          {mayChooseAds && <option value="ads">广告计划</option>}
        </select></label>
        {objects.isPending && <p role="status">正在加载业务对象…</p>}
        {objects.error && <p role="alert">{objects.error.message}</p>}
        {objects.data && !objects.data.items.length && <p>当前没有可关联的对象。</p>}
        <ul>{objects.data?.items.map(item => <li key={item.id}><Button variant="ghost" onClick={() => {
          setTarget(item.id);
          setScenario(objectKind);
          setObjectKind('');
        }}>{item.name} <span className="text-xs text-muted-foreground">{item.id}</span></Button></li>)}</ul>
      </div>
    </WorkbenchDialog>}
    {wide ? inspector : inspector && <WorkbenchDialog label="调查详情" onClose={closeInspector}>{inspector}</WorkbenchDialog>}
  </div>;
}

function UserMessage({ text }: { text: string }) {
  return <div className="agent-user-message"><span className="sr-only">你</span><p>{text}</p></div>;
}

function AssistantMessage({ children }: { children: ReactNode }) {
  return <div className="agent-answer">
    <div className="agent-answer-label"><span className="agent-mark"><ChartNoAxesCombined size={15} aria-hidden /></span>经营助手</div>
    <div className="agent-answer-body">{children}</div>
  </div>;
}

function ChatRun({ run, stream, showInspector, cancel, retry, stopping, busy }: {
  run: Run;
  stream?: ReturnType<typeof useStream>;
  showInspector: (selection: InspectorSelection, trigger: HTMLElement) => void;
  cancel: (id: string) => void;
  retry: (run: Run) => void;
  stopping: boolean;
  busy: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const replay = useStream(run.id, run.shopId, expanded && !stream, true);
  const steps = (stream?.events ?? replay.events).filter(event => event.type === 'plan.updated').at(-1)?.payload.steps;
  const toolEvents = (stream?.events ?? replay.events).filter(event => event.type === 'tool.started' || event.type === 'tool.completed' || event.type === 'tool.failed');
  const progress = stream?.events.at(-1);
  const streamed = stream?.events.flatMap(event => event.type === 'message.delta' ? [event.payload.text] : []).join('');
  const report = run.report;
  return <article className="agent-turn" id={'run-' + run.id}>
    <UserMessage text={run.question} />
    <AssistantMessage>
      <h3 className="agent-answer-topic">{run.title}<span>{periodLabel(run.period)}</span></h3>
      <details className="agent-inline-activity" onToggle={event => setExpanded(event.currentTarget.open)}>
        <summary>调查过程 <span>{run.status}</span></summary>
        {expanded && <div>
          {steps?.length ? <ol>{steps.map(step => <li key={step.id}>{step.title}</li>)}</ol> : <p role="status">正在读取调查步骤…</p>}
          {!!toolEvents.length && <ul>{toolEvents.map(event => <li key={event.seq}>{eventText[event.type]} · {event.payload.tool}</li>)}</ul>}
        </div>}
      </details>
      {report && <>
        <p className="agent-headline"><span>{report.headline}</span>{report.evidence.map((item, index) => <button key={item.id} type="button"
          aria-label={'查看证据 ' + (index + 1) + '：' + item.title}
          className="agent-citation" onClick={event => showInspector({ view: 'evidence', runId: run.id, evidenceId: item.id }, event.currentTarget)}>
          {index + 1}
        </button>)}</p>
        <p className="agent-summary">{report.summary}</p>
        <p className="agent-source">数据截至 {time(report.asOf)}{report.metricVersion ? ' · ' + report.metricVersion : ''}</p>
      </>}
      {run.status === '运行中' && <>
        {streamed ? <p className="agent-summary">{streamed}</p> : <PendingLabel>{progress ? eventText[progress.type] : '正在准备调查…'}</PendingLabel>}
        {stream?.connection === '正在重连' && <p role="status" className="agent-source">连接中断，正在重连。后台调查仍可能继续。</p>}
      </>}
      {run.status === '失败' && <p role="alert" className="my-2 text-sm text-negative">{run.error || '调查失败，请重试。'}</p>}
      <div className="agent-answer-actions">
        <Button variant="ghost" className="min-h-8 px-2 text-xs font-medium" onClick={event => showInspector({ view: 'activity', runId: run.id }, event.currentTarget)}>
          <Activity size={14} aria-hidden />查看调查活动
        </Button>
        {report && <Link className="agent-output-link" aria-label="查看报告" to={root(run.shopId) + '/reports/' + report.id} state={{ sessionId: run.sessionId, runId: run.id }}>
          <ChartNoAxesCombined size={19} aria-hidden /><span><strong>查看报告</strong><small>{report.title}</small></span><ArrowRight size={15} aria-hidden />
        </Link>}
        {run.status === '运行中' && <Button variant="ghost" className="min-h-8 px-2 text-xs font-medium" disabled={busy} onClick={() => cancel(run.id)}><Square size={13} aria-hidden />{stopping ? '正在停止…' : '取消任务'}</Button>}
        {(run.status === '失败' || run.status === '已取消') && <Button variant="ghost" className="min-h-8 px-2 text-xs font-medium" disabled={busy} onClick={() => retry(run)}>重新调查</Button>}
      </div>
    </AssistantMessage>
  </article>;
}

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

function useStream(id:string,shopId:string,active:boolean,scoped=false): { events: RunEvent[]; connection: string } {
  const [snapshot,setSnapshot]=useState<{id:string;events:RunEvent[];connection:string}>();
  const client=useQueryClient();
  useEffect(()=>{
    if (!active) return;
    const controller = new AbortController();
    let source: EventSource | undefined;
    const updateConnection=(connection:string)=>setSnapshot(previous=>({id,events:previous?.id===id?previous.events:[],connection}));
    const runPath=(scoped?agentShopPath(shopId):api)+'/runs/'+id;
    function subscribe(after=0) {
      if (controller.signal.aborted) return;
      const stream = new EventSource(runPath+'/events'+(after?'?after='+after:''));
      source = stream;
      stream.onopen=()=>updateConnection('已连接');
      stream.onerror=()=>updateConnection(stream.readyState===EventSource.CLOSED?'连接已结束':'正在重连');
      stream.onmessage=message=>{
      let event:RunEvent;
      try {event=JSON.parse(message.data) as RunEvent;} catch {return;}
      if (!event || event.runId!==id || !Object.hasOwn(eventText,event.type)) return;
      setSnapshot(previous=>({
        id,events:acceptEvent(previous?.id===id?previous.events:[],id,event),
        connection:event.type==='run.finished'?'已接收':'已连接',
      }));
      if (event.type==='run.finished') {
        stream.close();
        void client.invalidateQueries({queryKey:['runs',shopId]});
        void client.invalidateQueries({queryKey:['chat-sessions',shopId]});
      }
      };
    }
    if (scoped) {
      void getJson<{run:Run;events:RunEvent[];lastSeq:number}>(runPath,controller.signal).then(data=>{
        if (controller.signal.aborted) return;
        setSnapshot({id,events:data.events,connection:data.run.status==='运行中'?'等待连接':'已接收'});
        if (data.run.status==='运行中') subscribe(data.lastSeq);
        else void client.invalidateQueries({queryKey:['runs',shopId]});
      }).catch(()=>{
        if (!controller.signal.aborted) subscribe();
      });
    } else subscribe();
    return ()=>{controller.abort();source?.close();};
  },[id,shopId,active,client,scoped]);
  return snapshot?.id===id?snapshot:{events:[],connection:'等待连接'};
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
