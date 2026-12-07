import { statuses, type Resource } from '../api/commerce';

export type Column = readonly [key: string, label: string, format?: 'money' | 'status'];
export type Field = { key:string; label:string; type?:'number'|'date'|'textarea'; options?:readonly string[]; lookup?:Resource; optional?:boolean };
export type BusinessModule = {
  title:string; singular:string; path:string; columns:readonly Column[]; filters?:readonly string[];
  fields?:readonly Field[]; create?:boolean; edit?:boolean; detail?:boolean;
};
const status: Column = ['status','状态','status'];
const name: Column = ['name','名称'];
const date: Column = ['createdAt','日期'];
const option = (key:string,label:string,options:readonly string[]): Field => ({ key,label,options });
const field = (key:string,label:string,type?:Field['type']): Field => ({ key,label,type });
const lookup = (key:string,label:string,source:Resource): Field => ({ key,label,lookup:source });

export const modules: Record<Resource,BusinessModule> = {
  products:{ title:'商品管理',singular:'商品',path:'products',columns:[name,['categoryName','分类'],['price','参考售价','money'],status],filters:statuses.product,create:true,edit:true,detail:true,
    fields:[field('name','商品名称'),lookup('category','分类','categories'),field('price','参考售价','number'),option('status','商品状态',statuses.product),{ ...field('description','商品说明','textarea'),optional:true }] },
  skus:{ title:'SKU 规格',singular:'SKU',path:'catalog/skus',columns:[['code','SKU 编码'],name,['price','售价','money'],status],create:true,edit:true,detail:true,
    fields:[field('name','规格名称'),lookup('productId','所属商品','products'),field('code','SKU 编码'),field('price','售价','number'),option('status','状态',['启用','停用'])] },
  categories:{ title:'商品分类',singular:'分类',path:'catalog/categories',columns:[name,['description','说明'],status],create:true,edit:true,detail:true,
    fields:[field('name','分类名称'),option('status','状态',['启用','停用']),{ ...field('description','说明','textarea'),optional:true }] },
  orders:{ title:'订单管理',singular:'订单',path:'orders',columns:[['id','订单号'],name,['quantity','数量'],['amount','应付金额','money'],date,status],filters:statuses.order,create:true,detail:true,
    fields:[lookup('skuId','商品 SKU','skus'),lookup('customerId','客户','customers'),field('quantity','购买数量','number')] },
  refunds:{ title:'退款记录',singular:'退款',path:'refunds',columns:[['id','退款号'],['orderId','订单号'],name,['quantity','退款数量'],['amount','退款金额','money'],status],filters:statuses.refund,detail:true },
  inventory:{ title:'库存管理',singular:'库存记录',path:'inventory',columns:[name,['skuId','SKU'],['warehouse','仓库'],['onHand','现货'],['reserved','预占'],['available','可售'],status],filters:['缺货风险','正常','数据待补充'],detail:true },
  ledger:{ title:'库存流水',singular:'流水',path:'inventory/ledger',columns:[date,name,['inventoryId','库存记录'],['orderId','关联订单'],['delta','数量变化']],detail:true },
  'purchase-tasks':{ title:'补货任务',singular:'补货任务',path:'inventory/purchase-tasks',columns:[['id','任务编号'],name,['skuId','SKU'],['quantity','数量'],date,status],filters:['待入库','已入库'],detail:true },
  promotions:{ title:'促销活动',singular:'促销活动',path:'marketing/promotions',columns:[name,['funding','折扣承担方'],['discount','费用快照','money'],['start','开始'],['end','结束'],status],filters:statuses.promo,create:true,edit:true,detail:true,
    fields:[field('name','活动名称'),option('funding','折扣承担方',['商家','平台']),field('discount','费用快照','number'),field('start','开始日期','date'),field('end','结束日期','date'),option('status','状态',statuses.promo)] },
  ads:{ title:'广告计划',singular:'广告计划',path:'marketing/ads',columns:[name,['budget','模拟预算','money'],['spend','消耗','money'],['revenue','归因收入','money'],['roas','ROAS'],status],filters:['投放中','暂停'],detail:true,create:true,edit:true,
    fields:[field('name','计划名称'),option('status','投放状态',['投放中','暂停'])] },
  'ad-days':{ title:'广告日统计',singular:'广告日统计',path:'marketing/ad-days',columns:[['date','日期'],name,['spend','消耗','money'],['revenue','归因收入','money'],['clicks','点击'],['conversions','转化']],detail:true },
  customers:{ title:'客户管理',singular:'客户',path:'customers',columns:[name,['contact','联系信息'],['orders','有效订单'],['amount','消费金额','money'],status],detail:true },
  imports:{ title:'数据导入',singular:'导入批次',path:'analytics/imports',columns:[['id','批次号'],name,['rows','记录数'],date,status],create:true,detail:true },
  members:{ title:'成员管理',singular:'成员',path:'settings/members',columns:[name,['contact','账号'],['role','角色'],status],filters:['已启用','已停用'],create:true,edit:true,detail:true,
    fields:[field('name','成员名称'),field('contact','账号'),lookup('role','角色','roles'),option('status','状态',['已启用','已停用'])] },
  roles:{ title:'角色与权限',singular:'角色',path:'settings/roles',columns:[name,['description','权限范围'],status],detail:true },
  audit:{ title:'操作审计',singular:'审计记录',path:'governance/audit',columns:[date,name,['actor','操作者'],['targetId','业务对象'],status],detail:true },
  evaluations:{ title:'评测摘要',singular:'评测记录',path:'governance/evaluations',columns:[name,['description','校验项'],date,status],detail:true },
  inspections:{ title:'定时巡检',singular:'巡检规则',path:'governance/inspections',columns:[name,['threshold','阈值·天'],['lastRun','最近执行'],['lastResult','执行结果'],status],filters:['已启用','已停用'],create:true,edit:true,detail:true,
    fields:[field('name','规则名称'),field('threshold','风险阈值（天）','number'),option('status','状态',['已启用','已停用']),{ ...field('description','规则说明','textarea'),optional:true }] },
  notices:{ title:'站内通知',singular:'通知',path:'governance/notices',columns:[name,date,['description','内容'],status],filters:['未读','已读'],detail:true },
  approvals:{ title:'审批中心',singular:'提案',path:'approvals',columns:[['id','提案号'],name,['before','原值'],['after','提议值'],['expiresAt','有效期至'],status],filters:statuses.approval,detail:true },
  receipts:{ title:'执行回执',singular:'回执',path:'receipts',columns:[['id','操作编号'],name,['targetId','业务对象'],date,status],detail:true },
};
