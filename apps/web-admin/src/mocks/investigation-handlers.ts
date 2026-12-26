import { http, HttpResponse } from 'msw';
import type { RunEvent } from '../../../../packages/contracts/events';
import { inventoryAvailable, money } from '../api/commerce';
import { scenarios, type AgentTurn, type ChatSessionSummary, type ChatNote, type Evidence, type Report, type Run, type Scenario } from '../api/investigations';
import { requireShop, session } from './access';
import { api, safe, failure } from './business-handlers';
import { BusinessError, loadData, records } from './commerce-store';
import { salesOverview } from './seed';

type TurnIdentity = {clientTurnId?:string;turnFingerprint?:string};
type StoredRun = Run & TurnIdentity & { savedReport:Report; fail:boolean; cancelledAt?:string };
const key = 'commerce-demo-runs-v1';
const sessionKey = 'commerce-demo-agent-sessions-v1';
const eventInterval = 480;
const stepCount = 8;
const readRuns = ():StoredRun[] => JSON.parse(localStorage.getItem(key) ?? '[]');
const writeRuns = (runs:StoredRun[]) => localStorage.setItem(key,JSON.stringify(runs));
const readSessions = ():Record<string,string> => JSON.parse(localStorage.getItem(sessionKey) ?? '{}');

function status(run:StoredRun):Run {
  const {savedReport,fail,cancelledAt,clientTurnId,turnFingerprint,...result} = run;
  if (cancelledAt) return { ...result,status:'已取消' };
  if (Date.now() - Date.parse(run.startedAt) < stepCount * eventInterval) return { ...result,status:'运行中' };
  if (fail) return { ...result,status:'失败',error:'模拟工具查询超时。可重试任务。' };
  return { ...result,status:'已完成',report:savedReport };
}

function getRun(id:string) {
  const run = readRuns().find(item=>item.id===id);
  if (!run) throw new BusinessError(404,'该调查不存在。');
  const profile = assertSession(run.shopId,run.sessionId);
  if ((run.scenario === 'ads' || run.scenario === 'combined') && !['admin','operator','ads','finance'].includes(profile.role)) {
    throw new BusinessError(403,'当前角色无权查看广告调查。');
  }
  return run;
}

function reportFor(shopId:string, scenario:Scenario, target:string, period:'week'|'fortnight', id:string, startedAt:string):Report {
  const dataset = loadData();
  const source = salesOverview(shopId,period);
  const evidence:Evidence[] = [];
  let breakdown: { label:string; amount:string }[] | undefined;
  let headline = '当前范围暂无可用经营数据';
  let summary = '请检查店铺范围或导入数据后重试。';
  let recommendation = '核对数据覆盖范围。';
  const path = '/shops/'+shopId;
  if (scenario==='profit' || scenario==='combined') {
    const profit = source.metrics.find(item=>item.id==='profit');
    const revenue = source.metrics.find(item=>item.id==='revenue');
    const gross = source.metrics.find(item=>item.id==='gross');
    if (profit && revenue) {
      const delta = Number(profit.current)-Number(profit.previous);
      const revDelta = Number(revenue.current)-Number(revenue.previous);
      headline = '经营贡献利润'+(delta<0?'下降':'变动')+' '+money(Math.abs(delta));
      if (gross) {
        const costChange = (Number(revenue.current)-Number(gross.current))-(Number(revenue.previous)-Number(gross.previous));
        const opexChange = (Number(gross.current)-Number(profit.current))-(Number(gross.previous)-Number(profit.previous));
        breakdown = [
          { label:'商品成本', amount:String(costChange) },
          { label:'广告及其他', amount:String(opexChange) },
        ].filter(item => Number(item.amount) > 0);
        summary = source.currentLabel+' 对比 '+source.comparisonLabel+'，净销售收入 '+(revDelta>=0?'+':'−')+money(Math.abs(revDelta))+
          '，商品成本 '+(costChange>=0?'+':'−')+money(Math.abs(costChange))+
          '，广告及其他 '+(opexChange>=0?'+':'−')+money(Math.abs(opexChange))+
          '，贡献利润净'+(delta>=0?'增加 ':'减少 ')+money(Math.abs(delta))+'。';
      } else {
        summary = source.currentLabel+' 对比 '+source.comparisonLabel+'，净销售收入由 '+money(revenue.previous)+' 变为 '+money(revenue.current)+'。';
      }
      evidence.push({ id:'revenue',title:'净销售收入',summary:money(revenue.previous)+' → '+money(revenue.current),path:path+'/analytics/sales?window='+period });
      evidence.push({ id:'profit',title:'经营贡献利润',summary:money(profit.previous)+' → '+money(profit.current),path:path+'/analytics/profit?window='+period });
      recommendation = '进一步核对广告消耗、商品成本和直接运营费用。';
    }
  }
  if (scenario==='inventory' || scenario==='combined') {
    const items = records(dataset,'inventory',shopId).filter(item=>!target||item.id===target);
    if (target && !items.length) throw new BusinessError(404,'该库存记录不属于当前店铺。');
    const risks = items.filter(item=>item.status==='缺货风险');
    if (scenario==='inventory') {
      headline = items.length ? risks.length+' 个 SKU 需要关注补货' : '当前店铺暂无库存记录';
      summary = '核对 '+items.length+' 个 SKU 的可售数量和采购周期。';
      recommendation = risks.length?'核对在途数量后提交补货提案。':'继续观察库存数据完整性。';
    }
    for (const item of (target?items:risks).slice(0,5)) evidence.push({id:item.id,title:String(item.name),summary:'可售 '+inventoryAvailable(item)+' 件 · 日销 '+item.dailySales+' 件 · '+item.status,path:path+'/inventory/'+item.id});
  }
  if (scenario==='ads' || scenario==='combined') {
    const items = records(dataset,'ads',shopId).filter(item=>!target||item.id===target);
    if (target && !items.length) throw new BusinessError(404,'该广告计划不属于当前店铺。');
    if (scenario==='ads') {
      headline = items.length ? '已核对 '+items.length+' 个广告计划的 ROAS' : '当前店铺暂无广告数据';
      summary = '归因收入与消耗来自计划的模拟日统计。';
      recommendation = '结合点击、转化与花费样本评估预算。';
    }
    for (const item of items.slice(0,5)) evidence.push({id:item.id,title:String(item.name),summary:'消耗 '+money(item.spend)+' · 归因 '+money(item.revenue)+' · ROAS '+item.roas,path:path+'/marketing/ads/'+item.id});
  }
  const scopeNote=scenario==='inventory'?'库存依据为任务启动时的店铺快照。':scenario==='ads'?'广告归因收入以模拟日统计为准。':'销售与广告使用独立口径。';
  return { id,title:scenarios[scenario],headline,summary,evidence,recommendation,breakdown,
    limits:['本报告由固定规则与演示数据生成。',scopeNote],metricVersion:'经营口径 v1',
    generatedAt:new Date(Date.parse(startedAt)+stepCount*eventInterval).toISOString(),asOf:scenario==='inventory'?startedAt:source.asOf };
}

function eventList(run:StoredRun): RunEvent[] {
  const common = { runId:run.id,occurredAt:run.startedAt };
  const tool = run.scenario === 'inventory' ? '库存查询' : run.scenario === 'ads' ? '广告日统计查询' : '经营指标查询';
  const list:RunEvent[] = [
    { ...common, seq:1,type:'run.started',payload:{ title:run.title } },
    { ...common, seq:2,type:'plan.updated',payload:{ revision:1,steps:[{id:'scope',title:'核对店铺、对象与时间范围'},{id:'tool',title:'查询数据并验证指标口径'},{id:'report',title:'汇总证据并生成报告'}] } },
    { ...common, seq:3,type:'tool.started',payload:{ callId:'lookup',tool } },
  ];
  if (run.fail) {
    list.push({ ...common,seq:4,type:'tool.failed',payload:{ callId:'lookup',tool,code:'DEMO_TIMEOUT',retryable:true } });
  } else {
    list.push({ ...common,seq:4,type:'tool.completed',payload:{ callId:'lookup',tool,evidenceIds:run.savedReport.evidence.map(item=>item.id) } });
    list.push({ ...common,seq:5,type:'message.delta',payload:{ messageId:'summary',text:run.savedReport.headline } });
    list.push({ ...common,seq:6,type:'message.delta',payload:{ messageId:'summary',text:'。'+run.savedReport.summary } });
    list.push({ ...common,seq:7,type:'report.ready',payload:{ reportId:run.savedReport.id } });
  }
  list.push({ ...common,seq:8,type:'run.finished',payload:{ status:run.fail?'failed':'succeeded' } });
  if (run.cancelledAt) {
    const cutoff = Math.min(7,Math.floor((Date.parse(run.cancelledAt)-Date.parse(run.startedAt))/eventInterval));
    return [...list.filter(item=>item.seq<=cutoff),{...common,seq:8,type:'run.finished',payload:{status:'cancelled'}}];
  }
  return list.map(event=>({ ...event, occurredAt:new Date(Date.parse(run.startedAt)+event.seq*eventInterval).toISOString() }));
}

export function startEventStream(request:Request,getEvents:()=>RunEvent[], delay:(event:RunEvent)=>number) {
  let cursor = Number(request.headers.get('Last-Event-ID') ?? new URL(request.url).searchParams.get('after') ?? 0);
  if (!Number.isSafeInteger(cursor)||cursor<0) return failure(400,'INVALID_EVENT_CURSOR','事件游标无效。');
  const encoder = new TextEncoder();
  let timer:ReturnType<typeof setInterval>;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      timer=setInterval(()=>{
        const events = getEvents();
        for (const event of events) {
          if (event.seq <= cursor || delay(event)>0) continue;
          controller.enqueue(encoder.encode('id: '+event.seq+'\ndata: '+JSON.stringify(event)+'\n\n'));
          cursor=event.seq;
          if (event.type==='run.finished') { clearInterval(timer);controller.close();return; }
        }
        if (events.at(-1)?.seq===cursor) { clearInterval(timer);controller.close(); }
      },125);
    },
    cancel(){clearInterval(timer);},
  });
  return new HttpResponse(stream,{headers:{'Content-Type':'text/event-stream','Cache-Control':'no-cache'}});
}

type TurnInput = {shopId:string;scenario?:Scenario;question:string;target?:string;period?:'week'|'fortnight';demoFailure?:boolean;clientTurnId?:string};
type StoredNote = ChatNote & TurnIdentity & {sessionId:string;shopId:string};
const notesKey='commerce-demo-agent-notes-v1';
const notes=():StoredNote[]=>JSON.parse(localStorage.getItem(notesKey)??'[]');

function validateTurn(sessionId:string,body:TurnInput) {
  const profile=assertSession(body.shopId,sessionId);
  const history=readRuns().filter(run=>run.sessionId===sessionId&&run.shopId===body.shopId);
  if (metadata()[sessionId]?.archived) throw new BusinessError(409,'恢复会话后才能发送消息。');
  if (typeof body.question!=='string'||!body.question.trim()||body.question.length>500) throw new BusinessError(422,'请填写有效的调查问题。');
  return {profile,history};
}

function createRun(sessionId:string,body:TurnInput,scenario:Scenario) {
  const {profile}=validateTurn(sessionId,body);
  if ((scenario==='ads'||scenario==='combined')&&!['admin','operator','ads','finance'].includes(profile.role)) throw new BusinessError(403,'当前角色无权调查广告数据。');
  const id=crypto.randomUUID();
  const startedAt=new Date().toISOString();
  const period=body.period==='fortnight'?'fortnight':'week';
  const target=body.target??'';
  if (target && (scenario === 'ads' || scenario === 'inventory') &&
    !records(loadData(),scenario,body.shopId).some(item => item.id === target)) {
    throw new BusinessError(404,'当前店铺没有该业务对象。');
  }
  const run:StoredRun={id,shopId:body.shopId,sessionId,title:scenarios[scenario],scenario,status:'运行中',startedAt,question:body.question,target,period,fail:!!body.demoFailure,clientTurnId:body.clientTurnId,turnFingerprint:turnFingerprint(body),savedReport:reportFor(body.shopId,scenario,target,period,id,startedAt)};
  writeRuns([run,...readRuns()]);
  return {runId:id};
}

function inferScenario(question:string):Scenario|undefined {
  const matched:Scenario[]=[];
  if (/利润|营收|销售额|销售收入|毛利|profit/i.test(question)) matched.push('profit');
  if (/库存|缺货|补货|可售|sku/i.test(question)) matched.push('inventory');
  if (/广告|投放|消耗|roas/i.test(question)) matched.push('ads');
  if (/综合经营|经营概况|整体经营/.test(question)||matched.length>1) return 'combined';
  return matched[0];
}

const v2 = '/api/v2/agent/shops/:shopId';
const metadataKey = 'commerce-demo-agent-session-meta-v1';
type SessionMeta = { title?: string; archived?: boolean; owner?: string };
const metadata = (): Record<string, SessionMeta> => JSON.parse(localStorage.getItem(metadataKey) ?? '{}');
const currentOwner = () => {
  const profile = session();
  return profile ? profile.role + ':' + profile.name : '';
};
const visibleSession = (meta: SessionMeta | undefined) => !meta?.owner || meta.owner === currentOwner() || meta.owner === session()?.name;

function turnFingerprint(body: TurnInput) {
  return JSON.stringify([body.question, body.target, body.period, body.scenario, body.demoFailure]);
}

function assertSession(shopId: string, id: string) {
  const profile = requireShop(shopId);
  const belongs = readSessions()[id] === shopId || readRuns().some(run => run.sessionId === id && run.shopId === shopId);
  if (!belongs || !visibleSession(metadata()[id])) throw new BusinessError(404, '会话不存在。');
  return profile;
}

function respondToTurn(id: string, body: TurnInput) {
  const {history}=validateTurn(id,body);
  const prior = [...history, ...notes().filter(note => note.sessionId === id && note.shopId === body.shopId)]
    .find(item => item.clientTurnId === body.clientTurnId && body.clientTurnId);
  if (prior) {
    if (prior.turnFingerprint !== turnFingerprint(body)) throw new BusinessError(409,'这条消息已经使用了不同的内容。');
    return 'scenario' in prior ? HttpResponse.json({runId:prior.id},{status:202}) : HttpResponse.json({noteId:prior.id},{status:201});
  }
  if (body.clientTurnId && history.some(run => status(run).status === '运行中')) throw new BusinessError(409,'当前会话已有运行中的调查。');
  const previous=history[0];
  const topic=inferScenario(body.question);
  const sameTopic=!topic||topic===previous?.scenario;
  const followUp=/为什么|原因|再查|再看|那|证据|明细|依据|上一|刚才|对比|换成/.test(body.question);
  const scenario=body.scenario??topic??(followUp?previous?.scenario:undefined);
  if (scenario&&Object.hasOwn(scenarios,scenario)) {
    const period=body.period??(/14\s*天|两周|十四天/.test(body.question)?'fortnight':/7\s*天|一周|七天/.test(body.question)?'week':previous?.period);
    const target=body.target||(sameTopic&&followUp?previous?.target:undefined);
    return HttpResponse.json(createRun(id,{...body,period,target},scenario),{status:202});
  }
  const note:StoredNote={id:crypto.randomUUID(),sessionId:id,shopId:body.shopId,question:body.question,
    answer:'我可以帮你核对当前店铺的利润变化、库存风险和广告 ROAS。你想先看哪一项？可以直接说「最近 7 天利润为什么下降？」',
    createdAt:new Date().toISOString(), clientTurnId:body.clientTurnId, turnFingerprint:turnFingerprint(body)};
  localStorage.setItem(notesKey,JSON.stringify([...notes(),note]));
  return HttpResponse.json({noteId:note.id},{status:201});
}

function sessionSummaries(shopId: string) {
  requireShop(shopId);
  const meta = metadata();
  const shopRuns = readRuns().filter(run => run.shopId === shopId);
  const sources = [
    ...shopRuns.map(run => ({ id: run.sessionId, title: run.question, at: run.startedAt })),
    ...notes().filter(note => note.shopId === shopId).map(note => ({ id: note.sessionId, title: note.question, at: note.createdAt })),
  ].sort((a,b) => a.at.localeCompare(b.at));
  const summaries = new Map<string, ChatSessionSummary>();
  for (const item of sources) {
    const details = meta[item.id];
    if (!visibleSession(details)) continue;
    summaries.set(item.id, { id:item.id, title:details?.title ?? summaries.get(item.id)?.title ?? item.title, updatedAt:item.at,
      archived:!!details?.archived, running:shopRuns.some(run => run.sessionId === item.id && status(run).status === '运行中') });
  }
  return Array.from(summaries.values()).sort((a,b) => b.updatedAt.localeCompare(a.updatedAt));
}

export const investigationHandlers = [
  http.get(v2+'/runs/:id',({params}) => safe(() => {
    const run = getRun(String(params.id));
    if (run.shopId !== params.shopId) throw new BusinessError(404,'该店铺没有此调查。');
    const elapsed = Math.floor((Date.now() - Date.parse(run.startedAt)) / eventInterval);
    const snapshot = status(run);
    const events = eventList(run).filter(event => snapshot.status !== '运行中' || event.seq <= elapsed);
    return HttpResponse.json({run:snapshot,events,lastSeq:events.at(-1)?.seq ?? 0});
  })),
  http.get(v2+'/runs/:id/events',({params,request}) => safe(() => {
    const run = getRun(String(params.id));
    if (run.shopId !== params.shopId) throw new BusinessError(404,'该店铺没有此调查。');
    return startEventStream(request,() => eventList(getRun(run.id)), event => {
      if (getRun(run.id).cancelledAt && event.type === 'run.finished') return 0;
      return Date.parse(run.startedAt) + event.seq * eventInterval - Date.now();
    });
  })),
  http.get(v2+'/sessions', ({params}) => safe(() => HttpResponse.json(sessionSummaries(String(params.shopId))))),
  http.post(v2+'/sessions', async ({params,request}) => {
    const {clientSessionId:id} = await request.json() as {clientSessionId:string};
    const shopId = String(params.shopId);
    return safe(() => {
      requireShop(shopId);
      if (!/^[0-9a-f-]{36}$/i.test(id)) throw new BusinessError(422,'会话标识无效。');
      if (Object.hasOwn(readSessions(),id)) {
        assertSession(shopId,id);
      } else {
        localStorage.setItem(sessionKey,JSON.stringify({...readSessions(),[id]:shopId}));
        localStorage.setItem(metadataKey,JSON.stringify({...metadata(),[id]:{owner:currentOwner()}}));
      }
      return HttpResponse.json({id},{status:201});
    });
  }),
  http.patch(v2+'/sessions/:id',async ({params,request}) => {
    const body = await request.json() as {title?:string; archived?:boolean};
    return safe(() => {
      const id = String(params.id);
      assertSession(String(params.shopId),id);
      if (body.title !== undefined && (typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 80)) throw new BusinessError(422,'会话名称须为 1 至 80 字。');
      if (body.archived !== undefined && typeof body.archived !== 'boolean') throw new BusinessError(422,'归档状态无效。');
      const meta = metadata();
      meta[id] = {...meta[id], owner:meta[id]?.owner ?? currentOwner()};
      if (body.title !== undefined) meta[id].title = body.title.trim();
      if (body.archived !== undefined) meta[id].archived = body.archived;
      localStorage.setItem(metadataKey,JSON.stringify(meta));
      return HttpResponse.json({id,...meta[id]});
    });
  }),
  http.post(v2+'/sessions/:id/turns', async ({params,request}) => {
    const input = await request.json() as AgentTurn;
    const id = String(params.id);
    const shopId = String(params.shopId);
    const result = safe(() => {
      assertSession(shopId,id);
      if (metadata()[id]?.archived) throw new BusinessError(409,'恢复会话后才能发送消息。');
      if (!/^[0-9a-f-]{36}$/i.test(input.clientTurnId)) throw new BusinessError(422,'消息标识无效。');
      return respondToTurn(id,{shopId,question:input.text,scenario:input.context?.scenario,target:input.context?.target,
        period:input.context?.period,demoFailure:input.demoFailure,clientTurnId:input.clientTurnId});
    });
    if (!result.ok) return result;
    return HttpResponse.json({turnId:input.clientTurnId,...await result.json()},{status:202});
  }),
  http.get(api+'/agent/sessions',({request})=>safe(()=>{
    const shopId=new URL(request.url).searchParams.get('shopId')??'';
    requireShop(shopId);
    const shopRuns=readRuns().filter(run=>run.shopId===shopId);
    const shopNotes=notes().filter(note=>note.shopId===shopId);
    const activity=[...shopRuns.map(run=>({id:run.sessionId,title:run.question,updatedAt:run.startedAt})),...shopNotes.map(note=>({id:note.sessionId,title:note.question,updatedAt:note.createdAt}))].sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
    return HttpResponse.json(activity.filter((item,index)=>activity.findIndex(row=>row.id===item.id)===index).slice(0,20));
  })),
  http.get(api+'/agent/runs',({request})=>safe(()=>{
    const shopId=new URL(request.url).searchParams.get('shopId') ?? '';
    const profile=requireShop(shopId);
    const meta=metadata();
    const mayReadAds=['admin','operator','ads','finance'].includes(profile.role);
    return HttpResponse.json(readRuns().filter(run=>run.shopId===shopId && visibleSession(meta[run.sessionId]) &&
      (mayReadAds || (run.scenario!=='ads' && run.scenario!=='combined'))).map(status));
  })),
  http.post(api+'/agent/sessions',async({request})=>{
    const body=await request.json() as {shopId:string};
    return safe(()=>{
      requireShop(body.shopId);
      const id=crypto.randomUUID();
      localStorage.setItem(sessionKey,JSON.stringify({...readSessions(),[id]:body.shopId}));
      return HttpResponse.json({id,shopId:body.shopId},{status:201});
    });
  }),
  http.post(api+'/agent/sessions/:id/runs',async({params,request})=>{
    const body=await request.json() as TurnInput;
    return safe(()=>{
      if (!body.scenario||!Object.hasOwn(scenarios,body.scenario)) throw new BusinessError(422,'请选择有效的调查类型。');
      return HttpResponse.json(createRun(String(params.id),body,body.scenario),{status:202});
    });
  }),
  http.get(api+'/agent/sessions/:id/messages',({params,request})=>safe(()=>{
    const shopId=new URL(request.url).searchParams.get('shopId')??'';
    assertSession(shopId,String(params.id));
    return HttpResponse.json(notes().filter(note=>note.sessionId===params.id&&note.shopId===shopId)
      .map(({id,question,answer,createdAt})=>({id,question,answer,createdAt})));
  })),
  http.post(api+'/agent/sessions/:id/messages',async({params,request})=>{
    const body=await request.json() as TurnInput;
    const id=String(params.id);
    return safe(()=>{
      return respondToTurn(id,body);
    });
  }),
  http.get(api+'/agent/runs/:id',({params,request})=>safe(()=>{
    const run=getRun(String(params.id));
    const expected=new URL(request.url).searchParams.get('shopId');
    if(expected && run.shopId!==expected) throw new BusinessError(404,'该店铺没有此调查。');
    return HttpResponse.json(status(run));
  })),
  http.post(api+'/agent/runs/:id/cancel',({params})=>safe(()=>{
    const run=getRun(String(params.id));
    if (status(run).status!=='运行中') throw new BusinessError(409,'任务已结束。');
    run.cancelledAt=new Date().toISOString();
    writeRuns(readRuns().map(item=>item.id===run.id?run:item));
    return HttpResponse.json(status(run));
  })),
  http.get(api+'/agent/runs/:id/events',({params,request})=>safe(()=>{
    const run=getRun(String(params.id));
    return startEventStream(request,()=>eventList(getRun(run.id)),event=>{
      const current=getRun(run.id);
      if (current.cancelledAt && event.type==='run.finished') return 0;
      return Date.parse(current.startedAt)+event.seq*eventInterval-Date.now();
    });
  })),
  http.get(api+'/agent/reports/:id',({params,request})=>safe(()=>{
    const run=getRun(String(params.id));
    if (new URL(request.url).searchParams.get('shopId')!==run.shopId) throw new BusinessError(404,'报告不存在。');
    const report=status(run).report;
    if (!report) throw new BusinessError(404,'该调查暂无可用报告。');
    return HttpResponse.json(report);
  })),
];
