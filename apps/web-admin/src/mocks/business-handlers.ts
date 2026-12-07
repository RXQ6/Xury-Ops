import { http, HttpResponse } from 'msw';
import { canRead, canWrite, resources, type Resource, type Value } from '../api/commerce';
import { authorizedShops, requireShop, session, signOut, useDemoRole } from './access';
import { command, importInventory, placeOrder, propose } from './commerce-actions';
import { addRecord, BusinessError, loadData, locate, records, saveData, saveRecord, today } from './commerce-store';

export const api = '/api/v1';
export function failure(status: number, code: string, message: string) {
  return HttpResponse.json({ code, message, requestId:crypto.randomUUID(), retryable:status >= 500 }, { status });
}
export function safe<T extends Response>(run: () => T): T | Response {
  try { return run(); } catch (error) {
    if (error instanceof BusinessError) return failure(error.status,'BUSINESS_'+error.status,error.message);
    throw error;
  }
}
async function input(request: Request) {
  const raw: unknown = await request.json().catch(() => null);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (Object.values(raw).some(value => typeof value !== 'string' && typeof value !== 'number')) return null;
  return raw as Record<string,Value>;
}
function resourceName(value: unknown) {
  if (!resources.includes(value as Resource)) throw new BusinessError(404,'业务资源不存在。');
  return value as Resource;
}
const endpoint = api+'/shops/:shopId/:resource';

export const businessHandlers = [
  http.get(api+'/auth/session', () => HttpResponse.json(session())),
  http.post(api+'/auth/login', async ({request}) => {
    const body = await input(request);
    return safe(() => HttpResponse.json(useDemoRole(String(body?.role))));
  }),
  http.post(api+'/auth/logout', () => { signOut(); return HttpResponse.json({ success:true }); }),
  http.get(api+'/shops', () => safe(() => HttpResponse.json(authorizedShops()))),
  http.get(endpoint, ({ params,request }) => safe(() => {
    const shopId = String(params.shopId);
    const profile = requireShop(shopId);
    const resource = resourceName(params.resource);
    if (!canRead(profile.role,resource)) throw new BusinessError(403,'当前角色无权查看该业务。');
    const query = new URL(request.url).searchParams;
    const q = query.get('q')?.trim().toLowerCase();
    const filters = ['status','productId','orderId','inventoryId','campaignId','customerId','warehouse','skuId'];
    const data = records(loadData(),resource,shopId).filter(record =>
      (!q || Object.values(record).some(value => String(value).toLowerCase().includes(q))) &&
      filters.every(key => !query.get(key) || String(record[key]) === query.get(key)));
    const size = Math.min(100,Math.max(1,Math.trunc(Number(query.get('pageSize')) || 20)));
    const page = Math.max(1,Math.trunc(Number(query.get('page')) || 1));
    return HttpResponse.json({ items:data.slice((page-1)*size,page*size), total:data.length, page, pageSize:size });
  })),
  http.get(endpoint+'/:id', ({ params }) => safe(() => {
    const shopId = String(params.shopId);
    const profile = requireShop(shopId);
    const resource = resourceName(params.resource);
    if (!canRead(profile.role,resource)) throw new BusinessError(403,'当前角色无权查看该业务。');
    const value = records(loadData(),resource,shopId).find(item => item.id === params.id);
    if (!value) throw new BusinessError(404,'记录不存在或不属于当前店铺。');
    return HttpResponse.json(value);
  })),
  http.post(endpoint, async ({ params,request }) => {
    const body = await input(request);
    return safe(() => {
      if (!body) throw new BusinessError(422,'提交数据无效。');
      const shopId = String(params.shopId);
      const profile = requireShop(shopId);
      const resource = resourceName(params.resource);
      const allowed = resource === 'approvals'
        ? ['admin','operator'].includes(profile.role) || (profile.role === 'inventory' && body.kind === 'restock') || (profile.role === 'ads' && body.kind === 'budget')
        : canWrite(profile.role,resource);
      if (!allowed) throw new BusinessError(403,'当前角色无权提交该操作。');
      const data = loadData();
      const record = resource === 'orders' ? placeOrder(data,shopId,body) :
        resource === 'imports' ? importInventory(data,shopId,String(body.csv ?? '')) :
        resource === 'approvals' ? propose(data,shopId,body) : saveRecord(data,resource,shopId,body);
      if (resource === 'approvals') {
        record.proposerRole=profile.role;
        record.risk=record.kind==='budget'?'预算变更 · 需要复核':'补货数量 · 需要复核';
      }
      addRecord(data,'audit',shopId,'AUD',{ name:'创建 '+record.name, actor:profile.name, targetId:record.id, status:'成功', createdAt:today });
      saveData(data);
      return HttpResponse.json(record,{status:201});
    });
  }),
  http.patch(endpoint+'/:id', async ({ params,request }) => {
    const body = await input(request);
    return safe(() => {
      if (!body) throw new BusinessError(422,'提交数据无效。');
      const shopId = String(params.shopId);
      const profile = requireShop(shopId);
      const resource = resourceName(params.resource);
      if (!canWrite(profile.role,resource)) throw new BusinessError(403,'当前角色无权修改该业务。');
      const data = loadData();
      const record = saveRecord(data,resource,shopId,body,String(params.id));
      addRecord(data,'audit',shopId,'AUD',{ name:'修改 '+record.name, actor:profile.name, targetId:record.id, status:'成功', createdAt:today });
      saveData(data);
      return HttpResponse.json(record);
    });
  }),
  http.post(endpoint+'/:id/actions/:action', async ({ params,request }) => {
    const body = await input(request);
    return safe(() => {
      const shopId = String(params.shopId);
      const profile = requireShop(shopId);
      const resource = resourceName(params.resource);
      const action = String(params.action);
      const allowed = canWrite(profile.role,resource) ||
        (profile.role === 'inventory' && resource === 'purchase-tasks' && action === 'receive') ||
        (resource === 'notices' && action === 'read');
      if (!allowed) throw new BusinessError(403,'当前角色无权执行该操作。');
      const data = loadData();
      const existing = locate(data,resource,shopId,String(params.id));
      const previous = existing.status;
      if (resource==='approvals' && ['approve','reject'].includes(action) && existing.proposerRole===profile.role) {
        throw new BusinessError(403,'提案发起人不能审批自己的提案。');
      }
      const result = command(data,shopId,resource,String(params.id),action,body ?? {});
      if (resource==='approvals' && ['approve','reject'].includes(action)) existing.reviewerRole=profile.role;
      if (!(resource === 'approvals' && previous === '已执行' && action === 'execute')) addRecord(data,'audit',shopId,'AUD',{ name:'操作 '+action, actor:profile.name, targetId:String(params.id), status:'成功', createdAt:today });
      saveData(data);
      return HttpResponse.json(result);
    });
  }),
];
