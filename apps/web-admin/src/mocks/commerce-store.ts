import { inventoryAvailable, inventoryRisk, resources, type BusinessRecord, type Resource, type Value } from '../api/commerce';
import { createdShops } from './platform-store';

type Data = Record<Resource, BusinessRecord[]>;
const storageKey = 'commerce-demo-data-v1';

function initialData(): Data {
  const data = Object.fromEntries(resources.map(resource => [resource, []])) as unknown as Data;
  const add = (resource: Resource, shopId: string, id: string, fields: Record<string,Value>) => {
    data[resource].push({ ...fields, shopId, id });
  };
  const samples = ['冷萃咖啡','燕麦拿铁','手冲滤杯','山茶冷泡','桂花乌龙','珐琅杯','咖啡原液','深烘咖啡豆','旅行滤纸','手工咖啡勺','白桃乌龙','玻璃分享壶'];
  for (const shop of ['flagship','studio']) {
    const suffix = shop === 'flagship' ? '' : '-S';
    add('categories', shop, 'coffee'+suffix, { name:'食品饮料', status:'启用', description:'咖啡与茶饮' });
    add('categories', shop, 'gear'+suffix, { name:'咖啡器具', status:'启用', description:'用具与配件' });
    samples.slice(0, shop === 'flagship' ? 12 : 4).forEach((name, i) => {
      const sku = (i === 0 ? 'CF-006' : 'SKU-'+String(i+100)) + suffix;
      const productId = 'P-'+String(i+101)+suffix;
      add('products',shop,productId,{ name, category:i%3===2?'gear'+suffix:'coffee'+suffix, price:69+i*10, status:i===2?'草稿':'在售', description:name+' · 青禾自营' });
      add('skus',shop,sku,{ name:name+' · 标准规格', productId, code:i===0?'CF-006':sku, price:69+i*10, status:'启用' });
      add('inventory',shop,'INV-'+sku,{ name, skuId:sku, warehouse:i%2?'华东仓':'华南仓', onHand:i===0?28:40+i*8, reserved:i===0?8:0, dailySales:i===2?0:i===0?5:4, leadDays:7 });
    });
    add('customers',shop,'C-301'+suffix,{ name:'张**', contact:'138****2048', status:'活跃', joinedAt:'2026-11-18' });
    add('customers',shop,'C-302'+suffix,{ name:'林**', contact:'159****6821', status:'活跃', joinedAt:'2026-11-24' });
    add('orders',shop,'SO-10482'+suffix,{ name:'冷萃咖啡', customerId:'C-301'+suffix, skuId:'CF-006'+suffix, quantity:8, amount:552, status:'待支付', createdAt:'2026-12-05', refunded:0 });
    add('orders',shop,'SO-10476'+suffix,{ name:'燕麦拿铁', customerId:'C-302'+suffix, skuId:'SKU-101'+suffix, quantity:2, amount:158, status:'已履约', createdAt:'2026-12-03', refunded:0 });
    add('ledger',shop,'L-100'+suffix,{ name:'订单预占', inventoryId:'INV-CF-006'+suffix, orderId:'SO-10482'+suffix, delta:8, createdAt:'2026-12-05', status:'预占' });
    add('promotions',shop,'PM-01'+suffix,{ name:'周末咖啡满减', funding:'商家', discount:3600, start:'2026-12-01', end:'2026-12-06', status:'进行中' });
    add('promotions',shop,'PM-02'+suffix,{ name:'双杯组合优惠', funding:'平台', discount:1200, start:'2026-11-24', end:'2026-11-29', status:'已结束' });
    add('ads',shop,'AD-01'+suffix,{ name:'搜索推广 A', budget:1500, status:'投放中' });
    add('ads',shop,'AD-02'+suffix,{ name:'商品推广 B', budget:2000, status:'投放中' });
    for (let i=1;i<=5;i++) {
      add('ad-days',shop,'AD-01-'+i+suffix,{ name:'搜索推广 A', campaignId:'AD-01'+suffix, date:'2026-12-0'+i, spend:200, revenue:300, clicks:64, conversions:i<=3?4:3, status:'已归档' });
      add('ad-days',shop,'AD-02-'+i+suffix,{ name:'商品推广 B', campaignId:'AD-02'+suffix, date:'2026-12-0'+i, spend:200, revenue:700, clicks:82, conversions:i===5?5:6, status:'已归档' });
    }
    add('members',shop,'M-01'+suffix,{ name:'林晓', contact:'lin@example.test', role:'admin', status:'已启用' });
    add('members',shop,'M-02'+suffix,{ name:'陈晨', contact:'chen@example.test', role:'operator', status:'已启用' });
    if (shop === 'flagship') {
      add('members',shop,'M-03',{ name:'周悦', contact:'zhou@example.test', role:'inventory', status:'已启用' });
      add('members',shop,'M-04',{ name:'沈妍', contact:'shen@example.test', role:'finance', status:'已启用' });
      add('members',shop,'M-05',{ name:'陆川', contact:'lu@example.test', role:'ads', status:'已启用' });
    }
    [['admin','店铺管理员','管理权限、审批和治理'],['operator','运营人员','商品、订单和只读调查'],['inventory','库存人员','库存、流水和补货调查'],['finance','财务人员','销售指标、订单和退款'],['ads','广告运营','投放详情与预算提案']].forEach(([id,name,description]) => add('roles',shop,id,{ name, description, status:'系统角色' }));
    add('evaluations',shop,'EV-01'+suffix,{ name:'利润证据一致性', status:'已通过', description:'两期净收入与报告引用一致', createdAt:'2026-12-05' });
    add('inspections',shop,'INSP-01'+suffix,{ name:'库存风险巡检', status:'已启用', threshold:7, description:'检查当前店铺 SKU 的覆盖天数' });
    add('approvals',shop,'AP-014'+suffix,{ name:'冷萃咖啡补货', status:'待审批', kind:'restock', targetId:'INV-CF-006'+suffix, before:0, after:15, proposerRole:'inventory', risk:'人工核对数量后执行', description:'覆盖 4 天，短于采购提前期 7 天。', createdAt:'2026-12-06', expiresAt:'2026-12-07' });
    add('approvals',shop,'AP-013'+suffix,{ name:'过期的预算调整', status:'已过期', kind:'budget', targetId:'AD-01'+suffix, before:1500, after:1800, description:'提案已超过有效期，请从计划详情重新提交。', createdAt:'2026-12-01', expiresAt:'2026-12-05' });
    add('approvals',shop,'AP-015'+suffix,{ name:'预算执行待核对', status:'待核对', kind:'budget', targetId:'AD-02'+suffix, before:2000, after:2300, description:'演示执行响应超时。核对计划当前值，再决定是否重试。', createdAt:'2026-12-06', expiresAt:'2026-12-07' });
  }
  return data;
}

export function loadData(): Data {
  const saved = localStorage.getItem(storageKey);
  let data:Data|undefined;
  if (saved) {
    try { data=JSON.parse(saved) as Data; } catch { localStorage.removeItem(storageKey); }
  }
  data ??= initialData();
  const presets=data.roles.filter(role=>role.shopId==='flagship');
  for (const shop of createdShops()) {
    if (!data.roles.some(role=>role.shopId===shop.id)) data.roles.push(...presets.map(role=>({...role,shopId:shop.id})));
    const id='INITIAL-'+shop.id;
    if (!data.members.some(member=>member.id===id)) data.members.push({id,shopId:shop.id,name:shop.initialAdminName,contact:shop.initialAdminUserId,role:'admin',status:'已启用'});
    if (!data.audit.some(event=>event.id===id)) data.audit.push({id,shopId:shop.id,name:'开通店铺',actor:'平台管理员',targetId:shop.id,status:'成功',createdAt:shop.createdAt});
  }
  return data;
}

export function saveData(data: Data) {
  localStorage.setItem(storageKey, JSON.stringify(data));
}

export function records(data: Data, resource: Resource, shopId: string): BusinessRecord[] {
  const values = data[resource].filter(item => item.shopId === shopId);
  if (resource === 'products') return values.map(item=>({ ...item, categoryName:String(data.categories.find(category=>category.shopId===shopId&&category.id===item.category)?.name ?? '未分类') }));
  if (resource === 'inventory') return values.map(item => ({ ...item, available:inventoryAvailable(item), status:inventoryRisk(item) }));
  if (resource === 'ads') return values.map(item => {
    const days = data['ad-days'].filter(day => day.shopId === shopId && day.campaignId === item.id);
    const spend = days.reduce((sum, day) => sum + Number(day.spend), 0);
    const revenue = days.reduce((sum, day) => sum + Number(day.revenue), 0);
    return { ...item, spend, revenue, roas:spend ? (revenue/spend).toFixed(2) : '—' };
  });
  if (resource === 'customers') return values.map(item => {
    const orders = data.orders.filter(order => order.shopId === shopId && order.customerId === item.id && ['已支付','已履约'].includes(String(order.status)));
    return { ...item, orders:orders.length, amount:orders.reduce((sum, order) => sum + Number(order.amount) - Number(order.refunded), 0) };
  });
  return values;
}

export class BusinessError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export function locate(data: Data, resource: Resource, shopId: string, id: string) {
  const record = data[resource].find(item => item.id === id && item.shopId === shopId);
  if (!record) throw new BusinessError(404, '该记录不存在或不属于当前店铺。');
  return record;
}

const createFields: Partial<Record<Resource, string[]>> = {
  products:['name','category','price','status','description'], skus:['name','productId','code','price','status'],
  categories:['name','status','description'], promotions:['name','funding','discount','start','end','status'],
  members:['name','contact','role','status'], inspections:['name','threshold','status','description'],
  ads:['name','status'],
};
const prefixes: Partial<Record<Resource,string>> = { products:'P',skus:'SKU',categories:'CAT',promotions:'PM',members:'M',inspections:'INSP' };

export function saveRecord(data: Data, resource: Resource, shopId: string, values: Record<string,Value>, id?: string): BusinessRecord {
  const fields = createFields[resource];
  if (!fields) throw new BusinessError(405,'该资源需通过专用业务操作修改。');
  if (resource === 'skus' && id) values.productId = locate(data, resource, shopId, id).productId;
  const entry = Object.fromEntries(fields.map(key => [key, values[key] ?? '']));
  for (const [key,value] of Object.entries(entry)) {
    if (['price','discount','threshold'].includes(key) && (value === '' || !Number.isFinite(Number(value)) || Number(value) < 0)) throw new BusinessError(422,'请填写有效的金额或阈值。');
    if (['name','category','code','funding','start','end','contact','role','status'].includes(key) && !String(value).trim()) throw new BusinessError(422,'请填写所有必填项。');
  }
  if (resource === 'products') locate(data,'categories',shopId,String(entry.category));
  if (resource === 'skus') {
    locate(data,'products',shopId,String(entry.productId));
    if (data.skus.some(item => item.shopId === shopId && item.code === entry.code && item.id !== id)) throw new BusinessError(409,'该店铺已存在此 SKU 编码。');
  }
  if (resource === 'members') locate(data,'roles',shopId,String(entry.role));
  if (resource === 'promotions' && String(entry.end) < String(entry.start)) throw new BusinessError(422,'活动结束日期不能早于开始日期。');
  const record: BusinessRecord = id ? locate(data,resource,shopId,id) : { id:newId(prefixes[resource] ?? 'REC'), shopId };
  Object.assign(record,entry);
  if (!id) {
    if (resource==='ads') record.budget=0;
    data[resource].unshift(record);
    if (resource==='skus') addRecord(data,'inventory',shopId,'INV',{name:record.name,skuId:record.id,warehouse:'华南仓',onHand:0,reserved:0,dailySales:0,leadDays:7});
  }
  return record;
}

export function newId(prefix: string) { return prefix+'-'+crypto.randomUUID().slice(0,8).toUpperCase(); }
export const today = '2026-12-06';

export function addRecord(data: Data, resource: Resource, shopId: string, prefix: string, fields: Record<string,Value>): BusinessRecord {
  const record = { ...fields, id:newId(prefix), shopId };
  data[resource].unshift(record);
  return record;
}
