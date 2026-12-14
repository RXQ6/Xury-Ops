import { ChartNoAxesCombined, ChartPie, Bell, Boxes, ClipboardCheck, ShieldCheck, Megaphone, Package, Settings, ShoppingBag, Users, Sparkles, type LucideIcon } from 'lucide-react';
import { canRead, type DemoRole, type Resource } from '../api/commerce';
import { modules } from '../features/business-config';

type LinkSpec = [string,string,LucideIcon,Resource?];
type Group = {label:string; links:LinkSpec[]};
const groups:Group[] = [
  {label:'工作空间',links:[
    ['overview','经营概览',ChartNoAxesCombined],['analytics/sales','经营分析',ChartPie],['agent','经营助手',Sparkles]
  ]},
  {label:'店铺业务',links:[
    ['products','商品',Package,'products'],['orders','订单',ShoppingBag,'orders'],
    ['inventory','库存',Boxes,'inventory'],['customers','客户',Users,'customers'],['marketing/promotions','营销',Megaphone,'promotions']
  ]},
  {label:'管理',links:[
    ['approvals','审批',ClipboardCheck,'approvals'],['governance/runs','治理',ShieldCheck,'audit'],
    ['governance/notices','通知',Bell,'notices'],['settings/shop','设置',Settings]
  ]}
];

export function navigation(role:DemoRole) {
  const menu=groups.map(group=>({...group,links:group.links.filter(([, , ,resource])=>!resource||canRead(role,resource))}));
  const pages=new Map<string,string>(menu.flatMap(group=>group.links.map(([path,label])=>[path,label] as const)));
  for (const [resource,config] of Object.entries(modules)) {
    if (canRead(role,resource as Resource)) pages.set(config.path,config.title);
  }
  pages.set('analytics/sales','销售分析');
  pages.set('analytics/profit','利润分析');
  pages.set('analytics/inventory','库存风险分析');
  if(canRead(role,'ads')) pages.set('analytics/ads','广告经营分析');
  pages.set('inventory/risks','缺货风险');
  pages.set('agent/reports','调查报告');
  return {menu,pages};
}
