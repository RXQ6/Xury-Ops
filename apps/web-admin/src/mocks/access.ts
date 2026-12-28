import { roleNames, type DemoRole, type Session } from '../api/commerce';
import { BusinessError } from './commerce-store';
import { shops } from './seed';
import { assignedShops } from './platform-store';

const sessionKey = 'commerce-demo-session';
export const rolePersonas: Record<DemoRole, string> = {
  platform: '顾言',
  admin: '林晓',
  operator: '陈晨',
  inventory: '周悦',
  finance: '沈妍',
  ads: '陆川',
};
export function session(): Session | null {
  const raw = localStorage.getItem(sessionKey);
  return raw ? JSON.parse(raw) as Session | null : { name:'林晓', role:'admin' };
}
export function useDemoRole(role: string): Session {
  if (!Object.hasOwn(roleNames,role)) throw new BusinessError(422,'请选择演示角色。');
  const typed = role as DemoRole;
  const profile = { name: rolePersonas[typed] ?? '林晓', role: typed };
  localStorage.setItem(sessionKey,JSON.stringify(profile));
  return profile;
}
export function signOut() { localStorage.setItem(sessionKey,'null'); }
export function authorizedShops() {
  const profile = session();
  if (!profile) throw new BusinessError(401,'请进入演示账号。');
  if (profile.role === 'platform') return [];
  const existing=profile.role === 'admin' || profile.role === 'operator' ? shops : shops.filter(shop => shop.id === 'flagship');
  return [...existing,...assignedShops(profile.role).map(shop=>({id:shop.id,name:shop.name,timezone:shop.timezone,currency:shop.currency,memberRole:'admin' as const}))];
}
export function requireShop(shopId: string) {
  const shop=authorizedShops().find(shop => shop.id === shopId);
  if (!shop) throw new BusinessError(404,'无法访问该店铺。');
  const profile=session()!;
  return shop.memberRole?{...profile,role:shop.memberRole}:profile;
}
