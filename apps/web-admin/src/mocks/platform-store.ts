import type { DemoRole } from '../api/commerce';
import type { PlatformShop, Tenant, TenantMember } from '../api/platform-shops';

const storageKey = 'commerce-platform-shops-v1';
export const platformTenants:Tenant[] = [
  {id:'qinghe',name:'青禾零售'},
  {id:'studio',name:'生活馆零售'},
];
const members:Record<string,TenantMember[]> = {
  qinghe:[{userId:'admin',displayName:'林晓（店铺管理员）'},{userId:'operator',displayName:'陈晨（运营人员）'},{userId:'inventory',displayName:'周悦（库存人员）'}],
  studio:[{userId:'admin',displayName:'林晓（店铺管理员）'},{userId:'finance',displayName:'沈妍（财务人员）'}],
};
const createdAt = '2026-12-05T00:00:00Z';
const existing:PlatformShop[] = [
  {id:'flagship',tenantId:'qinghe',name:'青禾旗舰店',code:'flagship',status:'active',initialAdminUserId:'admin',initialAdminName:'林晓（店铺管理员）',timezone:'Asia/Shanghai',currency:'CNY',createdAt},
  {id:'outlet',tenantId:'qinghe',name:'青禾奥莱店',code:'outlet',status:'active',initialAdminUserId:'admin',initialAdminName:'林晓（店铺管理员）',timezone:'Asia/Shanghai',currency:'CNY',createdAt},
  {id:'studio',tenantId:'studio',name:'青禾生活馆',code:'studio',status:'active',initialAdminUserId:'admin',initialAdminName:'林晓（店铺管理员）',timezone:'Asia/Shanghai',currency:'CNY',createdAt},
];
type Creation = { shop:PlatformShop; idempotencyKey:string; fingerprint:string; actor:'platform' };

function creations():Creation[] {
  return JSON.parse(localStorage.getItem(storageKey) ?? '[]');
}

export class ShopCreationError extends Error {
  constructor(readonly status:number, readonly code:string, message:string) { super(message); }
}

export const tenantMembers = (tenantId:string) => members[tenantId] ?? [];
export const platformShops = (tenantId:string) => [...creations().map(item=>item.shop),...existing].filter(shop=>shop.tenantId===tenantId);
export const createdShops = () => creations().map(item=>item.shop);
export const assignedShops = (role:DemoRole) => creations().map(item=>item.shop).filter(shop=>shop.initialAdminUserId===role);

export function createPlatformShop(tenantId:string,key:string,body:unknown) {
  if (!key || key.length>128 || !body || typeof body!=='object') throw new ShopCreationError(422,'INVALID_SHOP_INPUT','创建资料或操作标识无效。');
  const fields=body as Record<string,unknown>;
  const name=typeof fields.name==='string'?fields.name.trim():'';
  const code=typeof fields.code==='string'?fields.code.trim().toLowerCase():'';
  const memberId=typeof fields.initialAdminUserId==='string'?fields.initialAdminUserId:'';
  const fingerprint=JSON.stringify([name,code,memberId]);
  const saved=creations();
  const repeated=saved.find(item=>item.shop.tenantId===tenantId&&item.idempotencyKey===key);
  if (repeated) {
    if (repeated.fingerprint!==fingerprint) throw new ShopCreationError(409,'IDEMPOTENCY_KEY_REUSED','该操作标识已用于其他创建资料，请重新提交。');
    return repeated.shop;
  }
  if (name.length<2||name.length>50) throw new ShopCreationError(422,'INVALID_SHOP_NAME','店铺名称须为 2–50 个字符。');
  if (!/^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/.test(code)) throw new ShopCreationError(422,'INVALID_SHOP_CODE','店铺编码须为 3–32 个字母、数字或连字符，首尾须为字母或数字。');
  const member=tenantMembers(tenantId).find(item=>item.userId===memberId);
  if (!member) throw new ShopCreationError(422,'INITIAL_ADMIN_INVALID','所选成员无效，请重新选择首任管理员。');
  if (platformShops(tenantId).some(shop=>shop.code===code)) throw new ShopCreationError(409,'SHOP_CODE_EXISTS','该租户已存在此店铺编码。');
  const shop:PlatformShop={id:crypto.randomUUID(),tenantId,name,code,status:'active',initialAdminUserId:memberId,initialAdminName:member.displayName,timezone:'Asia/Shanghai',currency:'CNY',createdAt:new Date().toISOString()};
  localStorage.setItem(storageKey,JSON.stringify([{shop,idempotencyKey:key,fingerprint,actor:'platform'},...saved]));
  return shop;
}
