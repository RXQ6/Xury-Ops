import { roleNames, type Resource } from '../api/commerce';
import { modules } from '../features/business-config';
import { id, type Row } from './api';

export const groups = [
  ['经营', 'overview', 'orders', 'refunds', 'customers', 'promotions', 'ads', 'ad-days', 'metrics/ads'],
  [
    '商品与库存',
    'categories',
    'products',
    'skus',
    'imports',
    'inventory',
    'ledger',
    'metrics/inventory-risk',
    'purchase-tasks',
  ],
  [
    '协作',
    'approvals',
    'receipts',
    'notices',
    'inspections',
    'members',
    'roles',
    'audit',
    'delivery-failures',
  ],
];
const extra: Record<string, string> = {
  overview: '经营概览',
  imports: '库存导入',
  'metrics/ads': '广告表现',
  'metrics/inventory-risk': '库存风险',
  'delivery-failures': '投递异常',
};
export const title = (key: string) => extra[key] ?? modules[key as Resource]?.title ?? key;
const permissions: Record<string, string[]> = {
  operator: [
    'overview',
    'orders',
    'refunds',
    'customers',
    'promotions',
    'categories',
    'products',
    'skus',
  ],
  inventory: [
    'inventory',
    'ledger',
    'imports',
    'metrics/inventory-risk',
    'purchase-tasks',
    'refunds',
    'categories',
    'products',
    'skus',
    'approvals',
    'receipts',
  ],
  finance: [
    'overview',
    'orders',
    'refunds',
    'categories',
    'products',
    'skus',
    'ads',
    'ad-days',
    'metrics/ads',
  ],
  ads: ['ads', 'ad-days', 'metrics/ads', 'approvals', 'receipts'],
};
export const visible = (role: string, key: string) =>
  role === 'admin' || key === 'notices' || permissions[role]?.includes(key);
export type Field = [
  key: string,
  label: string,
  type?: string | Record<string, string>,
  optional?: boolean,
];
export type Action = {
  label: string;
  path: string;
  fields?: Field[];
  fixed?: object;
  patch?: boolean;
  initial?: Row;
};
const status = { ACTIVE: '启用', INACTIVE: '停用' };
const role = {
  operator: roleNames.operator,
  inventory: roleNames.inventory,
  ads: roleNames.ads,
  finance: roleNames.finance,
  admin: roleNames.admin,
};
const fields: Record<string, Field[]> = {
  categories: [
    ['name', '分类名称'],
    ['description', '说明', 'text', true],
  ],
  products: [
    ['name', '商品名称'],
    ['category', '分类', '@categories'],
    ['price', '参考售价', 'money', true],
  ],
  skus: [
    ['name', '规格名称'],
    ['productId', '所属商品', '@products'],
    ['code', 'SKU 编码'],
    ['price', '售价', 'money'],
    ['cost', '成本', 'money', true],
  ],
  customers: [
    ['name', '客户名称'],
    ['contact', '联系方式', 'text', true],
  ],
  imports: [
    ['skuId', '商品规格', '@skus'],
    ['onHand', '期初库存', 'count'],
  ],
  orders: [
    ['customerId', '客户', '@customers'],
    ['skuId', '商品规格', '@skus'],
    ['quantity', '购买数量', 'count'],
    ['promotionId', '促销活动', '@promotions', true],
  ],
  promotions: [
    ['name', '活动名称'],
    ['funding', '优惠承担方', { MERCHANT: '商家', PLATFORM: '平台' }],
    ['discount', '优惠金额', 'money'],
    ['start', '开始日期', 'date'],
    ['end', '结束日期', 'date'],
  ],
  ads: [['name', '计划名称']],
  members: [
    ['userId', '用户 ID'],
    ['role', '岗位', role],
    ['canApprove', '授予审批权', { false: '否', true: '是' }],
  ],
  inspections: [
    ['name', '规则名称'],
    ['threshold', '风险阈值', 'count'],
  ],
};
export function create(key: string, job: string): Action | undefined {
  if (
    !fields[key] ||
    !(
      job === 'admin' ||
      (job === 'inventory' && key === 'imports') ||
      (job === 'operator' &&
        ['categories', 'products', 'skus', 'orders', 'promotions', 'customers'].includes(key))
    )
  )
    return;
  return {
    label: '新增',
    path: key,
    fields: fields[key].filter(([k]) => job === 'admin' || k !== 'cost'),
  };
}
export function payload(a: Action, form: FormData) {
  const data: Record<string, unknown> = { ...a.fixed };
  for (const [k, , type] of a.fields ?? []) {
    const v = String(form.get(k) ?? '').trim();
    if (v)
      data[k] = type === 'count' ? Number(v) : ['canApprove', 'active'].includes(k) ? v === 'true' : v;
  }
  if (a.path === 'orders')
    return {
      customerId: data.customerId,
      items: form
        .getAll('skuId')
        .map((skuId, i) => ({ skuId, quantity: Number(form.getAll('quantity')[i]) })),
      promotionId: data.promotionId,
    };
  if (a.path === 'imports')
    return { csv: data.csv ?? 'skuId,onHand\n' + data.skuId + ',' + data.onHand };
  return data;
}
export function actions(key: string, r: Row, shop: Row, user: string) {
  const job = shop.role,
    admin = job === 'admin',
    order = admin || job === 'operator',
    stock = admin || job === 'inventory';
  const result: Action[] = [];
  const path = key + '/' + id(r.id),
    fixed = { version: r.version };
  const add = (label: string, op: string, fields?: Field[], body: object = fixed) =>
    result.push({ label, path: path + '/actions/' + op, fields, fixed: body });
  const edit = create(key, job);
  if (edit && !['imports', 'orders'].includes(key)) {
    const inputs: Field[] = edit.fields!.filter(([k]) => k !== 'userId');
    if (key === 'members') inputs.push(['active', '成员状态', { true: '启用', false: '停用' }]);
    else inputs.push(['status', '状态', key === 'ads' ? { ACTIVE: '投放中', PAUSED: '暂停' } : status]);
    result.push({
      label: '编辑',
      path,
      patch: true,
      fields: inputs,
      fixed,
      initial: { ...r, start: r.starts, end: r.ends, contact: '' },
    });
  }
  if (key === 'orders' && order) {
    if (r.status === 'PENDING_PAYMENT') {
      add('模拟支付', 'pay');
      add('取消订单', 'cancel');
    }
    if (r.status === 'PAID') add('履约', 'fulfill');
    if (['PAID', 'FULFILLED'].includes(r.status))
      add('退款', 'refund', [
        ['quantity', '退款数量', 'count'],
        ['description', '退款原因', 'reason'],
        ['itemId', '退款明细', '@orders/' + id(r.id)],
      ]);
  }
  if (key === 'refunds' && stock && r.status !== 'RECEIVED')
    add('验收', 'receive', [
      ['condition', '退货状态', { SALEABLE: '可售', DAMAGED: '不可售', MIXED: '部分可售' }],
      ['saleable', '部分可售数量', 'count', true],
    ]);
  if (key === 'inventory' && stock)
    result.push({
      label: '申请补货',
      path: 'approvals',
      fixed: { kind: 'restock', targetId: r.id },
      fields: [['after', '补货数量', 'count']],
    });
  if (key === 'ads' && (admin || job === 'ads'))
    result.push({
      label: '调整预算',
      path: 'approvals',
      fixed: { kind: 'budget', targetId: r.id },
      fields: [['after', '新预算', 'money']],
    });
  if (key === 'approvals') {
    if ((admin || shop.canApprove) && r.proposer !== user && r.status === 'PENDING') {
      add('通过', 'approve');
      add('拒绝', 'reject');
    }
    if (admin && r.status === 'APPROVED') add('执行', 'execute');
    if (admin && r.status === 'EXECUTED') add('核对回执', 'reconcile', [], {});
  }
  if (key === 'purchase-tasks' && stock && r.status === 'PENDING') {
    add('确认入库', 'receive');
    result.push({
      label: '到货计划',
      path,
      patch: true,
      fixed,
      fields: [['expectedDate', '预计到货', 'date']],
    });
  }
  if (key === 'notices' && !r.readAt) add('标记已读', 'read', [], {});
  if (key === 'inspections' && admin && r.status === 'ACTIVE') add('巡检', 'run');
  if (key === 'delivery-failures' && admin) add('重试投递', 'retry', [['reason', '重试说明']]);
  return result;
}
export const columns: Record<string, string> = {
  categories: 'name description status',
  products: 'name category price status',
  skus: 'code name price cost status',
  orders: 'id payableAmount createdAt status',
  refunds: 'orderId quantity amount status',
  customers: 'name contact orders amount status',
  inventory: 'skuId onHand reserved available',
  ledger: 'kind onHandDelta reservedDelta createdAt',
  members: 'id role active canApprove',
  approvals: 'kind proposer previous proposed status',
  receipts: 'id kind targetId createdAt',
  'purchase-tasks': 'id quantity expectedDate status',
  imports: 'id createdAt',
  ads: 'name budget status',
  'ad-days': 'businessDate spend revenue clicks',
  promotions: 'name discount starts ends status',
  inspections: 'name threshold status',
  audit: 'actor action targetId createdAt',
  notices: 'name createdAt readAt',
  'delivery-failures': 'orderId attempts readyAt',
  'metrics/inventory-risk': 'skuId available units coverage suggested risk',
};
export const labels: Record<string, string> = {
  id: '编号',
  name: '名称',
  description: '说明',
  category: '分类',
  price: '售价',
  cost: '成本',
  code: '编码',
  status: '状态',
  payableAmount: '应付金额',
  createdAt: '创建时间',
  orderId: '订单号',
  quantity: '数量',
  amount: '金额',
  contact: '联系方式',
  orders: '订单数',
  skuId: '规格 ID',
  onHand: '现货',
  reserved: '预占',
  available: '可售',
  kind: '类型',
  onHandDelta: '现货变化',
  reservedDelta: '预占变化',
  role: '角色',
  active: '启用',
  canApprove: '审批权',
  proposer: '申请人',
  previous: '原值',
  proposed: '建议值',
  targetId: '业务对象',
  expectedDate: '预计到货',
  budget: '预算',
  businessDate: '营业日',
  spend: '消耗',
  revenue: '收入',
  clicks: '点击',
  discount: '优惠',
  starts: '开始',
  ends: '结束',
  threshold: '阈值',
  actor: '操作人',
  action: '操作',
  readAt: '已读时间',
  attempts: '尝试次数',
  readyAt: '就绪时间',
  units: '销量',
  suggested: '建议补货',
  risk: '库存状态',
  timely: '及时在途',
  late: '迟到在途',
  uncertain: '未确定在途',
  coverage: '覆盖天数',
  profit: '贡献利润',
  gmv: '成交总额',
  expense: '直接费用',
  date: '日期',
  margin: '利润率',
  items: '明细',
  refunds: '退款记录',
  version: '版本',
  attributedRevenue: '归因收入',
  samples: '样本数',
};
const names: Record<string, string> = {
  ...role,
  ...status,
  PENDING: '待处理',
  PAID: '已支付',
  PENDING_PAYMENT: '待支付',
  FULFILLED: '已履约',
  CANCELLED: '已取消',
  CLOSED: '已关闭',
  RECEIVED: '已验收',
  WAREHOUSE_CHECK: '待仓内验收',
  AWAITING_RETURN: '待退货',
  APPROVED: '已批准',
  EXECUTED: '已执行',
  REJECTED: '已拒绝',
  restock: '补货',
  budget: '预算',
  true: '是',
  false: '否',
};
export function display(k: string, v: unknown) {
  if (v == null) return '—';
  return ['status', 'kind', 'role', 'active', 'canApprove'].includes(k)
    ? (names[String(v)] ?? String(v))
    : String(v);
}
