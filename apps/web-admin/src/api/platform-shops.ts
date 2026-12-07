export type Tenant = { id:string; name:string };
export type TenantMember = { userId:string; displayName:string };
export type PlatformShop = {
  id:string; tenantId:string; name:string; code:string; status:'active'; initialAdminUserId:string;
  initialAdminName:string; timezone:string; currency:string; createdAt:string;
};
export type ShopInput = { name:string; code:string; initialAdminUserId:string };
export type PlatformPage<T> = { items:T[]; total:number; page:number; pageSize:number };

export const platformTenantPath = (tenantId:string) => '/api/v1/platform/tenants/'+encodeURIComponent(tenantId);
