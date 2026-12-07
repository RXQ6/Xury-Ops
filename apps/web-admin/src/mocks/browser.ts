import { http, HttpResponse } from 'msw';
import { setupWorker } from 'msw/browser';
import { demoReportId, demoRunId, profitReport, runEvents, salesOverview } from './seed';
import { businessHandlers, failure, safe } from './business-handlers';
import { investigationHandlers } from './investigation-handlers';
import { requireShop } from './access';
import { canRead } from '../api/commerce';
import { loadData, records } from './commerce-store';
import { platformHandlers } from './platform-handlers';

const api = '/api/v1';
export const worker = setupWorker(
  http.get(api + '/shops/:shopId/metrics/sales', ({ params, request }) => safe(() => {
    const shopId = String(params.shopId);
    const profile = requireShop(shopId);
    const parameters = new URL(request.url).searchParams;
    if (parameters.get('scenario') === 'unavailable') return failure(503, 'METRICS_UNAVAILABLE', '经营指标暂时不可用。');
    const window = parameters.get('window') ?? 'week';
    if (window !== 'week' && window !== 'fortnight') return failure(400, 'INVALID_WINDOW', '不支持的统计区间。');
    const overview=salesOverview(shopId,window);
    const data=loadData();
    const first=overview.daily.current[0]?.date;
    const last=overview.daily.current.at(-1)?.date;
    const adDays=canRead(profile.role,'ads') && first && last ? records(data,'ad-days',shopId).filter(day=>String(day.date)>=first&&String(day.date)<=last):[];
    const spend=adDays.reduce((sum,day)=>sum+Number(day.spend),0);
    const attributed=adDays.reduce((sum,day)=>sum+Number(day.revenue),0);
    return HttpResponse.json({...overview,operations:{
      stockRisks:records(data,'inventory',shopId).filter(item=>item.status==='缺货风险').length,
      pendingOrders:canRead(profile.role,'orders')?records(data,'orders',shopId).filter(item=>item.status==='待支付').length:null,
      roas:spend?(attributed/spend).toFixed(2):null,
    }});
  })),
  http.get(api + '/agent/reports/:reportId', ({ params, request }) => {
    if (params.reportId !== demoReportId) return;
    const shopId = new URL(request.url).searchParams.get('shopId');
    return safe(() => {
      if (shopId !== 'flagship') return failure(404, 'REPORT_NOT_FOUND', '无法读取该报告。');
      requireShop(shopId);
      return HttpResponse.json(profitReport());
    });
  }),
  http.get(api + '/agent/runs/:runId/events', ({ request, params }) => {
    if (params.runId !== demoRunId) return;
    const access = safe(() => { requireShop('flagship'); return new Response(null,{status:204}); });
    if (!access.ok) return access;
    const after = Number(request.headers.get('Last-Event-ID') ?? 0);
    if (!Number.isSafeInteger(after) || after < 0) return failure(400, 'INVALID_EVENT_CURSOR', '事件游标无效。');
    const pending = runEvents.filter(event => event.seq > after);
    const encoder = new TextEncoder();
    let timer: ReturnType<typeof setInterval>;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        timer = setInterval(() => {
          const event = pending.shift();
          if (!event) {
            clearInterval(timer);
            controller.close();
            return;
          }
          controller.enqueue(encoder.encode('id: ' + event.seq + '\n' + 'data: ' + JSON.stringify(event) + '\n\n'));
        }, 210);
      },
      cancel() { clearInterval(timer); },
    });
    return new HttpResponse(stream, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' } });
  }),
  ...businessHandlers,
  ...platformHandlers,
  ...investigationHandlers,
);
