import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  ArrowUpRight,
  Boxes,
  ChartNoAxesCombined,
  Maximize2,
  Megaphone,
  RotateCcw,
  Square,
  X,
} from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { Link } from 'react-router-dom';
import { getJson, requestJson } from '../api/client';
import type { DemoRole } from '../api/commerce';
import { agentShopPath, type AgentTurn, type ChatNote, type Run } from '../api/investigations';
import { Button } from '../design/ui/button';
import { Hint, GlassTip } from '../design/ui/tooltip';
import { XuryBot } from '../design/xury-bot';
import { api, eventText, root, useRuns, useStream } from '../features/agent/runtime';
import { PendingLabel } from '../features/agent/workbench-panels';
import './assistant-drawer.css';

const quickPrompts = [
  { title: '解释利润变动', text: '最近 7 天利润为什么下降？', hint: '拆解净收入、成本与运营费用', icon: ChartNoAxesCombined },
  { title: '排查库存风险', text: '哪些 SKU 即将缺货？', hint: '查看可售天数与补货优先级', icon: Boxes },
  { title: '诊断广告效率', text: '广告计划的 ROAS 表现如何？', hint: '对照消耗与归因收入样本', icon: Megaphone },
];

export const DEFAULT_ASSISTANT_WIDTH = 328;
const MIN_ASSISTANT_WIDTH = 280;
const MAX_ASSISTANT_WIDTH = 520;

export type PendingPrompt = { id: number; text: string };

function clampWidth(value: number) {
  return Math.max(MIN_ASSISTANT_WIDTH, Math.min(MAX_ASSISTANT_WIDTH, Math.round(value)));
}

function compactYuan(raw: string) {
  const n = Math.abs(Number(raw));
  if (!Number.isFinite(n)) return raw;
  if (n >= 1000) return `${(n / 1000).toFixed(n % 1000 === 0 ? 0 : 1)}k`;
  return String(Math.round(n));
}

export function AssistantDrawer({
  shopId,
  shopName,
  role,
  width,
  onWidthChange,
  onDraggingChange,
  pendingPrompt,
  onPromptConsumed,
  onClose,
}: {
  shopId: string;
  shopName: string;
  role: DemoRole;
  width: number;
  onWidthChange: (next: number) => void;
  onDraggingChange?: (dragging: boolean) => void;
  pendingPrompt?: PendingPrompt | null;
  onPromptConsumed: () => void;
  onClose: () => void;
}) {
  const storageKey = `xury-assistant-session:${shopId}`;
  const [sessionId, setSessionId] = useState<string | undefined>(() => {
    try {
      return sessionStorage.getItem(storageKey) || undefined;
    } catch {
      return undefined;
    }
  });
  const [question, setQuestion] = useState('');
  const [dragging, setDragging] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const draftSession = useRef<string | null>(null);
  const draftTurn = useRef<{ fingerprint: string; id: string } | null>(null);
  const consumedId = useRef<number | null>(null);
  const client = useQueryClient();
  const shopApi = agentShopPath(shopId);
  const agentBase = root(shopId);
  const canSeeAds = ['admin', 'operator', 'ads', 'finance'].includes(role);

  const runs = useRuns(shopId);
  const notes = useQuery({
    queryKey: ['chat-notes', shopId, sessionId],
    enabled: !!sessionId,
    queryFn: ({ signal }) =>
      getJson<ChatNote[]>(api + '/sessions/' + sessionId + '/messages?shopId=' + shopId, signal),
  });

  const sessionRuns = sessionId ? (runs.data ?? []).filter((run) => run.sessionId === sessionId) : [];
  const active = sessionRuns.find((run) => run.status === '运行中');
  const activeStream = useStream(active?.id ?? '', shopId, !!active, true);
  const turns = [
    ...sessionRuns.map((run) => ({ at: run.startedAt, run, note: null })),
    ...(notes.data ?? []).map((note) => ({ at: note.createdAt, run: null, note })),
  ].sort((a, b) => a.at.localeCompare(b.at));

  const persistSession = (id: string | undefined) => {
    setSessionId(id);
    try {
      if (id) sessionStorage.setItem(storageKey, id);
      else sessionStorage.removeItem(storageKey);
    } catch {
      /* ignore storage restrictions */
    }
  };

  const send = useMutation({
    mutationFn: async (text: string) => {
      const id = sessionId ?? (draftSession.current ??= crypto.randomUUID());
      if (!sessionId) {
        await requestJson(shopApi + '/sessions', {
          method: 'POST',
          body: JSON.stringify({ clientSessionId: id }),
        });
      }
      const fingerprint = JSON.stringify([id, text]);
      if (draftTurn.current?.fingerprint !== fingerprint) {
        draftTurn.current = { fingerprint, id: crypto.randomUUID() };
      }
      await requestJson(shopApi + '/sessions/' + id + '/turns', {
        method: 'POST',
        body: JSON.stringify({ clientTurnId: draftTurn.current.id, text, context: {} } satisfies AgentTurn),
      });
      return id;
    },
    onSuccess: async (id) => {
      draftTurn.current = null;
      draftSession.current = null;
      persistSession(id);
      setQuestion('');
      await Promise.all([
        client.invalidateQueries({ queryKey: ['runs', shopId] }),
        client.invalidateQueries({ queryKey: ['chat-notes', shopId, id] }),
        client.invalidateQueries({ queryKey: ['chat-sessions', shopId] }),
      ]);
    },
  });

  const cancel = useMutation({
    mutationFn: (id: string) => requestJson<Run>(api + '/runs/' + id + '/cancel', { method: 'POST' }),
    onSettled: () => client.invalidateQueries({ queryKey: ['runs', shopId] }),
  });

  useEffect(() => {
    if (!pendingPrompt || consumedId.current === pendingPrompt.id) return;
    if (active || send.isPending) return;
    consumedId.current = pendingPrompt.id;
    onPromptConsumed();
    send.mutate(pendingPrompt.text);
  }, [pendingPrompt, active, send, onPromptConsumed]);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns.length, activeStream.events.length, active?.id]);

  function startResize(event: ReactPointerEvent<HTMLDivElement>) {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = width;
    setDragging(true);
    onDraggingChange?.(true);
    const onMove = (move: PointerEvent) => {
      onWidthChange(clampWidth(startWidth + (startX - move.clientX)));
    };
    const onUp = () => {
      setDragging(false);
      onDraggingChange?.(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = question.trim();
    if (!text || send.isPending || active) return;
    send.mutate(text);
  }

  function startNewChat() {
    if (send.isPending) return;
    send.reset();
    draftSession.current = null;
    draftTurn.current = null;
    persistSession(undefined);
    setQuestion('');
    inputRef.current?.focus();
  }

  const latestScenario = turns.at(-1)?.run?.scenario;
  const followups = turns.length
    ? [
        latestScenario === 'profit' ? '查看过去两周' : '最近 7 天利润为什么下降？',
        canSeeAds ? '哪项广告低效？' : '哪些 SKU 即将缺货？',
      ]
    : ['查看过去两周', ...(canSeeAds ? ['哪项广告低效？'] : ['哪些 SKU 即将缺货？'])];

  return (
    <>
      <button type="button" className="assistant-shade" aria-label="关闭经营助手" onClick={onClose} />
      <aside className="assistant-panel" aria-label="经营助手侧栏">
        <div
          className="assistant-resizer"
          role="separator"
          aria-orientation="vertical"
          aria-label="调整经营助手宽度"
          aria-valuemin={MIN_ASSISTANT_WIDTH}
          aria-valuemax={MAX_ASSISTANT_WIDTH}
          aria-valuenow={width}
          tabIndex={0}
          data-dragging={dragging}
          title="拖动调整宽度，双击恢复默认"
          onPointerDown={startResize}
          onDoubleClick={() => onWidthChange(DEFAULT_ASSISTANT_WIDTH)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowLeft') onWidthChange(clampWidth(width + 24));
            if (event.key === 'ArrowRight') onWidthChange(clampWidth(width - 24));
          }}
        />
        <div className="assistant-shell">
          <header className="assistant-head">
            <XuryBot size={28} interactive />
            <h2>经营助手</h2>
            <span className="assistant-scope-pill" title={`${shopName} · 当前店铺 · 可核验`}>
              当前店铺 · 可核验
            </span>
            <div className="assistant-head-actions">
              {turns.length > 0 && (
                <Hint text="新对话">
                  <Button
                    variant="ghost"
                    className="size-7 min-h-0 p-0"
                    aria-label="新建助手对话"
                    onClick={startNewChat}
                    disabled={send.isPending}
                  >
                    <RotateCcw size={13} aria-hidden />
                  </Button>
                </Hint>
              )}
              <Hint text="全屏工作台">
                <Button asChild variant="ghost" className="size-7 min-h-0 p-0" aria-label="在全屏工作台打开">
                  <Link to={sessionId ? `${agentBase}/sessions/${sessionId}` : agentBase}>
                    <Maximize2 size={13} aria-hidden />
                  </Link>
                </Button>
              </Hint>
              <Hint text="隐藏助手 (Ctrl+J)">
                <Button
                  variant="ghost"
                  className="size-7 min-h-0 p-0"
                  aria-label="关闭经营助手"
                  onClick={onClose}
                >
                  <X size={14} aria-hidden />
                </Button>
              </Hint>
            </div>
          </header>

          <div className="assistant-body" ref={scrollRef} role="log" aria-label="助手对话" aria-live="polite">
            {!turns.length && !send.isPending && (
              <div className="assistant-welcome">
                <div className="assistant-welcome-hero">
                  <div className="flex items-center gap-2.5">
                    <XuryBot size={42} animated interactive />
                    <h3>嗨，我是 Xury</h3>
                  </div>
                  <p>基于{shopName}当前数据回答经营问题，所有结论均附可核验的证据编号。</p>
                </div>
                <div className="assistant-prompts">
                  {quickPrompts.slice(0, canSeeAds ? undefined : 2).map(({ title, text, hint, icon: Icon }) => (
                    <button
                      key={text}
                      type="button"
                      className="assistant-prompt-card"
                      onClick={() => send.mutate(text)}
                    >
                      <Icon size={15} aria-hidden />
                      <span>
                        <strong>{title}</strong>
                        <small>{hint}</small>
                      </span>
                      <ArrowUpRight size={13} className="mt-0.5 text-muted-foreground" aria-hidden />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {turns.map((turn) =>
              turn.note ? (
                <article key={turn.note.id} className="assistant-turn">
                  <div className="assistant-user">{turn.note.question}</div>
                  <div className="assistant-card-reply">
                    <p className="whitespace-pre-wrap assistant-reply-summary">{turn.note.answer}</p>
                  </div>
                </article>
              ) : (
                turn.run && (
                  <DrawerRun
                    key={turn.run.id}
                    run={turn.run}
                    agentBase={agentBase}
                    stream={turn.run.id === active?.id ? activeStream : undefined}
                    onCancel={(id) => cancel.mutate(id)}
                    stopping={cancel.isPending && cancel.variables === turn.run.id}
                  />
                )
              ),
            )}

            {send.isPending && (
              <div className="assistant-card-reply">
                <PendingLabel>正在核对店铺数据…</PendingLabel>
              </div>
            )}
            {send.error && (
              <p role="alert" className="rounded-lg bg-[var(--negative-bg)] px-3 py-2 text-xs text-negative">
                {send.error.message}
              </p>
            )}
          </div>

          <footer className="assistant-footer">
            {!active && !send.isPending && (
              <div className="assistant-followups">
                {followups.map((item) => (
                  <button
                    key={item}
                    type="button"
                    className="assistant-chip"
                    onClick={() =>
                      send.mutate(item === '查看过去两周' ? '那过去两周呢？' : item === '哪项广告低效？' ? '广告计划的 ROAS 表现如何？' : item)
                    }
                  >
                    {item}
                    <ArrowUpRight size={11} aria-hidden />
                  </button>
                ))}
              </div>
            )}
            <form className="assistant-composer" onSubmit={submit}>
              <label className="sr-only" htmlFor="drawer-assistant-input">
                向经营助手提问
              </label>
              <textarea
                id="drawer-assistant-input"
                ref={inputRef}
                rows={2}
                maxLength={500}
                value={question}
                disabled={send.isPending}
                placeholder="继续追问经营问题…"
                onChange={(event) => setQuestion(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229)
                    return;
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }}
              />
              {active ? (
                <Button
                  type="button"
                  variant="outline"
                  className="assistant-send"
                  aria-label="停止当前助手任务"
                  onClick={() => cancel.mutate(active.id)}
                  disabled={cancel.isPending}
                >
                  <Square size={12} aria-hidden />
                </Button>
              ) : (
                <Button
                  type="submit"
                  variant="accent"
                  className="assistant-send"
                  aria-label="发送助手问题"
                  disabled={send.isPending || !question.trim()}
                >
                  <ArrowRight size={14} aria-hidden />
                </Button>
              )}
            </form>
          </footer>
        </div>
      </aside>
    </>
  );
}

function DrawerRun({
  run,
  agentBase,
  stream,
  onCancel,
  stopping,
}: {
  run: Run;
  agentBase: string;
  stream?: ReturnType<typeof useStream>;
  onCancel: (id: string) => void;
  stopping: boolean;
}) {
  const report = run.report;
  const streamed = stream?.events
    .flatMap((event) => (event.type === 'message.delta' ? [event.payload.text] : []))
    .join('');
  const progress = stream?.events.at(-1);
  const breakdown = report?.breakdown?.filter((item) => Number(item.amount) > 0) ?? [];
  const totalBreakdown = breakdown.reduce((sum, item) => sum + Number(item.amount), 0);

  return (
    <article className="assistant-turn">
      <div className="assistant-user">{run.question}</div>
      <div className="assistant-card-reply">
        {report ? (
          <>
            <p className="assistant-reply-headline">{report.headline}</p>
            <p className="assistant-reply-summary">{report.summary}</p>
            {breakdown.length > 0 && totalBreakdown > 0 && (
              <div className="assistant-stack-wrap" aria-label="成本费用变动构成">
                <div className="assistant-stack-bar">
                  {breakdown.map((item) => {
                    const value = Number(item.amount);
                    const share = ((value / totalBreakdown) * 100).toFixed(1);
                    return (
                      <GlassTip
                        key={item.label}
                        side="top"
                        content={
                          <div>
                            <div className="glass-tip-head">
                              <span className="glass-tip-title">
                                <i className="glass-tip-dot" aria-hidden />
                                {item.label}变动
                              </span>
                            </div>
                            <div className="glass-tip-row">
                              <span>变动金额</span>
                              <strong>+¥{value.toLocaleString('zh-CN')}</strong>
                            </div>
                            <div className="glass-tip-row">
                              <span>占成本费用增幅</span>
                              <strong>{share}%</strong>
                            </div>
                          </div>
                        }
                      >
                        <span
                          className="assistant-stack-seg"
                          tabIndex={0}
                          style={{ flexGrow: value }}
                        />
                      </GlassTip>
                    );
                  })}
                </div>
                <div className="assistant-stack-legend">
                  {breakdown.map((item) => (
                    <span key={item.label}>
                      {item.label} +{compactYuan(item.amount)}
                    </span>
                  ))}
                </div>
              </div>
            )}
            {report.evidence.length > 0 && (
              <div className="assistant-evidence-row">
                {report.evidence.map((item, index) => (
                  <Link
                    key={item.id}
                    className="assistant-evidence-pill"
                    to={`${agentBase}/reports/${report.id}/evidence/${item.id}`}
                    state={{ sessionId: run.sessionId, runId: run.id }}
                    title={item.summary}
                  >
                    <b>E{index + 1}</b>
                    <span>{item.title}</span>
                    <ArrowUpRight size={11} aria-hidden />
                  </Link>
                ))}
              </div>
            )}
            <details className="assistant-tool-trace">
              <summary>
                <span>调用轨迹 · {run.scenario === 'inventory' ? '库存风险查询' : run.scenario === 'ads' ? '广告统计查询' : '经营指标查询'}</span>
                <span className="tabular-nums text-muted-foreground">{report.metricVersion ?? '口径 v1'}</span>
              </summary>
              <div className="assistant-tool-trace-body">
                <span>引用证据：{report.evidence.length} 条</span>
                <span>周期：{run.period === 'fortnight' ? '近 14 天' : '近 7 天'}</span>
                <span>快照：{report.asOf.slice(0, 10)}</span>
              </div>
            </details>
            {run.scenario === 'inventory' && report.evidence.length > 0 && (
              <Link
                className="assistant-inline-proposal"
                to={`/shops/${run.shopId}/approvals/new`}
              >
                <span>
                  <strong>建议动作：发起补货审批提案</strong>
                  <small>基于以上缺货风险证据快速提报</small>
                </span>
                <ArrowRight size={13} aria-hidden />
              </Link>
            )}
          </>
        ) : run.status === '运行中' ? (
          streamed ? (
            <p className="assistant-reply-summary">{streamed}</p>
          ) : (
            <PendingLabel>{progress ? eventText[progress.type] : '正在准备调查…'}</PendingLabel>
          )
        ) : run.status === '失败' ? (
          <p role="alert" className="text-xs text-negative">
            {run.error || '调查失败，请稍后重试。'}
          </p>
        ) : (
          <p className="assistant-reply-summary">任务状态：{run.status}</p>
        )}

        <div className="assistant-reply-foot">
          {report && (
            <Link
              className="assistant-link"
              to={`${agentBase}/reports/${report.id}`}
              state={{ sessionId: run.sessionId, runId: run.id }}
            >
              完整报告 <ArrowUpRight size={12} aria-hidden />
            </Link>
          )}
          <Link className="text-muted-foreground hover:text-foreground" to={`${agentBase}/runs/${run.id}`}>
            执行详情
          </Link>
          {run.status === '运行中' && (
            <button
              type="button"
              className="ml-auto text-muted-foreground hover:text-foreground"
              onClick={() => onCancel(run.id)}
              disabled={stopping}
            >
              {stopping ? '正在停止…' : '取消'}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
