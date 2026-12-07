import { http, HttpResponse } from 'msw';
import { session } from './access';
import { api, failure, safe } from './business-handlers';
import { BusinessError } from './commerce-store';
import { createPlatformShop, platformShops, platformTenants, ShopCreationError, tenantMembers } from './platform-store';

function assertPlatform(tenantId?:string) {
  const profile=session();
  if (!profile) throw new BusinessError(401,'请进入演示账号。');
  if (profile.role!=='platform') throw new BusinessError(403,'当前账号无权管理平台店铺。');
  if (tenantId && !platformTenants.some(tenant=>tenant.id===tenantId)) throw new BusinessError(404,'该租户不存在或不可管理。');
}
function page<T>(items:T[],url:string) {
  const params=new URL(url).searchParams;
  const page=Math.max(1,Math.trunc(Number(params.get('page')) || 1));
  const pageSize=Math.min(100,Math.max(1,Math.trunc(Number(params.get('pageSize')) || 20)));
  return {items:items.slice((page-1)*pageSize,page*pageSize),total:items.length,page,pageSize};
}
const root=api+'/platform/tenants';

export const platformHandlers=[
  http.get(root,()=>safe(()=>{assertPlatform();return HttpResponse.json(platformTenants); })),
  http.get(root+'/:tenantId/members',({params,request})=>safe(()=>{
    const id=String(params.tenantId);
    assertPlatform(id);
    const q=new URL(request.url).searchParams.get('q')?.trim().toLowerCase() ?? '';
    return HttpResponse.json(page(tenantMembers(id).filter(item=>(item.displayName+' '+item.userId).toLowerCase().includes(q)),request.url));
  })),
  http.get(root+'/:tenantId/shops',({params,request})=>safe(()=>{
    const id=String(params.tenantId);
    assertPlatform(id);
    const q=new URL(request.url).searchParams.get('q')?.trim().toLowerCase() ?? '';
    return HttpResponse.json(page(platformShops(id).filter(item=>(item.name+' '+item.code).toLowerCase().includes(q)),request.url));
  })),
  http.post(root+'/:tenantId/shops',async({params,request})=>{
    const body=await request.json().catch(()=>null);
    return safe(()=>{
      const id=String(params.tenantId);
      assertPlatform(id);
      try {
        return HttpResponse.json(createPlatformShop(id,request.headers.get('Idempotency-Key')??'',body),{status:201});
      } catch (error) {
        if (error instanceof ShopCreationError) return failure(error.status,error.code,error.message);
        throw error;
      }
    });
  }),
];
