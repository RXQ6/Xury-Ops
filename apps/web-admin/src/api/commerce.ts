export type Value = string | number;
export type BusinessRecord = { id: string; shopId: string } & Record<string, Value>;
export const resources = ['products','skus','categories','orders','refunds','inventory','ledger','purchase-tasks','promotions','ads','ad-days','customers','imports','members','roles','audit','evaluations','inspections','notices','approvals','receipts'] as const;
export type Resource = typeof resources[number];
export type ListPage = { items: BusinessRecord[]; total: number; page: number; pageSize: number };
export type DemoRole = 'platform' | 'admin' | 'operator' | 'inventory' | 'finance' | 'ads';
export type Session = { name: string; role: DemoRole };
export const roleNames: Record<DemoRole, string> = { platform:'平台管理员', admin:'店铺管理员', operator:'运营人员', inventory:'库存人员', finance:'财务人员', ads:'广告运营' };

export function canRead(role: DemoRole, resource: Resource) {
  if (['members','roles','audit','evaluations','inspections','imports'].includes(resource)) return role === 'admin';
  if (['orders','refunds','customers'].includes(resource)) return ['admin','operator','finance'].includes(role);
  if (['ads','ad-days'].includes(resource)) return ['admin','operator','ads','finance'].includes(role);
  return true;
}

export function canWrite(role: DemoRole, resource: Resource) {
  if (role === 'admin') return true;
  if (role === 'operator') return ['products','skus','categories','orders','refunds','promotions'].includes(resource);
  return false;
}

export const statuses = {
  order: ['待支付','已支付','已履约','已取消'],
  refund: ['待验收','已验收','无需入库'],
  product: ['在售','已下架','草稿'],
  promo: ['进行中','未开始','已结束'],
  approval: ['待审批','已批准','已拒绝','已执行','已过期','待核对'],
} as const;

export function inventoryAvailable(record: BusinessRecord) {
  return Number(record.onHand) - Number(record.reserved);
}

export function inventoryRisk(record: BusinessRecord) {
  const daily = Number(record.dailySales);
  if (!daily) return '数据待补充';
  return inventoryAvailable(record) / daily < Number(record.leadDays) ? '缺货风险' : '正常';
}

export function money(value: Value) {
  return '¥' + Number(value).toLocaleString('zh-CN', { maximumFractionDigits: 2 });
}
