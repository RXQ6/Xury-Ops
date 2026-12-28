import { Input } from '../design/ui/input';
import { ActionMenu } from '../design/ui/dropdown-menu';
import { Picker, periods } from '../design/ui/select';
import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query';
import {Archive, ArchiveRestore, Pencil, Activity, ArrowDown, ArrowRight, ArrowUp, ArrowUpRight, Boxes, ChartNoAxesCombined, Megaphone, PanelLeft, PanelRight, Square, X} from 'lucide-react';
import {useLayoutEffect, useRef, useState, type FormEvent, type ReactNode} from 'react';
import {Link, useLocation, useNavigate, useParams, useSearchParams} from 'react-router-dom';
import {getJson, requestJson} from '../api/client';
import {canRead} from '../api/commerce';
import {agentShopPath, scenarios, type AgentTurn, type ChatNote, type ChatSessionSummary, type Run, type Scenario} from '../api/investigations';
import {Button} from '../design/ui/button';
import {XuryBot} from '../design/xury-bot';
import type {Scope} from './commerce/records';
import {allRecords} from '../api/pages';
import {PendingLabel, SessionRail, WorkbenchDialog, WorkbenchInspector, periodLabel, useWideWorkbench, type InspectorSelection} from './agent/workbench-panels';
import './agent/workbench.css';

import {api, root, time, eventText, useRuns, startRequest, useStream} from './agent/runtime';
const defaultQuestion:Record<Scenario,string> = {
  profit:'经营贡献利润有哪些变化？', inventory:'当前库存是否存在缺货风险？',
  ads:'广告计划的 ROAS 表现如何？', combined:'汇总经营、库存和广告的主要发现。',
};
export function AgentHome(props: Scope & { shopName: string }) {
  const { id } = useParams();
  const { search } = useLocation();
  return <ConversationWorkspace key={id ?? search} {...props} sessionId={id} />;
}

const suggestedQuestions = [
  { text: '最近 7 天利润为什么下降？', label: '利润变化', icon: ChartNoAxesCombined, tone: 'indigo' },
  { text: '哪些 SKU 即将缺货？', label: '库存风险', icon: Boxes, tone: 'sky' },
  { text: '广告计划的 ROAS 表现如何？', label: '广告表现', icon: Megaphone, tone: 'amber' },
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
    queryFn:({signal})=>allRecords(shopId,objectKind || 'inventory',signal),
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
        <Picker label="统计区间" variant="inline" value={period} onChange={setPeriod} disabled={send.isPending}
          options={[{value:'',label:sessionId?'沿用区间':'时间范围'},...periods]}/>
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
        {currentSession && <ActionMenu label="会话操作" items={[
          {label:'重命名会话', icon:Pencil, run:()=>setTitleDraft(currentSession.title)},
          {label:archived?'恢复会话':'归档会话', icon:archived?ArchiveRestore:Archive,
            disabled:sessionUpdate.isPending||!!active,run:()=>sessionUpdate.mutate({archived:!archived})},
        ]}/>}
        <Button variant="ghost" className="size-8 min-h-0 shrink-0 p-0" title="查看上下文" aria-label="查看上下文"
          onClick={event => inspect({ view: 'context' }, event.currentTarget)}><PanelRight size={17} aria-hidden /></Button>
      </header>
      {titleDraft !== undefined && <WorkbenchDialog label="重命名会话" onClose={() => setTitleDraft(undefined)}>
        <form className="agent-rename" onSubmit={event => { event.preventDefault(); sessionUpdate.mutate({title:titleDraft}); }}>
          <label htmlFor="agent-title">会话名称</label>
          <Input id="agent-title" value={titleDraft} onChange={event => setTitleDraft(event.target.value)} maxLength={80} autoFocus />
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
            <div className="agent-hero-orb" aria-hidden>
              <XuryBot size={54} animated interactive />
            </div>
            <h2>今天想了解店铺的什么？</h2>
            <p>询问利润变化、库存风险或广告表现，查看结论和经营数据。</p>
            <div className="agent-suggestions">
              {suggestedQuestions.slice(0, canSeeAds ? undefined : 2).map(({ text, label, icon: Icon, tone }) => <button type="button" key={text}
                data-tone={tone}
                disabled={send.isPending} onClick={() => {
                  setQuestion(text);
                  setScenario('');
                  setTarget('');
                  input.current?.focus();
                }}>
                <span className="agent-prompt-head">
                  <span className="crystal-tile" data-tone={tone} aria-hidden><Icon size={16} aria-hidden /></span>
                  <ArrowUpRight size={15} className="agent-prompt-arrow" aria-hidden />
                </span>
                <span className="agent-prompt-copy">
                  <small>{label}</small>
                  <strong>{text}</strong>
                </span>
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
        <div className="grid gap-1.5 text-sm">对象类型
          <Picker label="对象类型" value={objectKind} onChange={value=>setObjectKind(value==='ads'?'ads':'inventory')}
            options={[...(mayChooseInventory?[{value:'inventory',label:'库存'}]:[]),...(mayChooseAds?[{value:'ads',label:'广告计划'}]:[])]}/>
        </div>
        {objects.isPending && <p role="status">正在加载业务对象…</p>}
        {objects.error && <p role="alert">{objects.error.message}</p>}
        {objects.data && !objects.data.length && <p>当前没有可关联的对象。</p>}
        <ul>{objects.data?.map(item => <li key={item.id}><Button variant="ghost" onClick={() => {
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
    <div className="agent-answer-label"><XuryBot size={22} interactive />经营助手</div>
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
  const [hoveredEv, setHoveredEv] = useState<string | null>(null);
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
          className="agent-citation"
          data-active={hoveredEv === item.id || undefined}
          onMouseEnter={() => setHoveredEv(item.id)}
          onMouseLeave={() => setHoveredEv(null)}
          onFocus={() => setHoveredEv(item.id)}
          onBlur={() => setHoveredEv(null)}
          onClick={event => showInspector({ view: 'evidence', runId: run.id, evidenceId: item.id }, event.currentTarget)}>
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
