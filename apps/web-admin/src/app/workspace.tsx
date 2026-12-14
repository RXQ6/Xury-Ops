import { useQuery } from '@tanstack/react-query';
import { ChevronDown, Menu, Moon, PanelLeft, Store, Sun } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { getJson, type Shop } from '../api/client';
import { canRead, roleNames, type Resource, type Session } from '../api/commerce';
import { Button } from '../design/ui/button';
import { Brand } from '../design/brand';
import { PageHeading, PageState, panelClass } from '../design/module-ui';
import { modules } from '../features/business-config';
import type { Scope } from '../features/business-pages';
import { Notices } from './notices';
import { QuickSearch } from './quick-search';
import { navigation } from './navigation';
import { Missing } from './missing';
const AgentHome = lazy(() => import('../features/agent-pages').then(m => ({default:m.AgentHome})));
const ReportPage = lazy(() => import('../features/agent/reports').then(m => ({default:m.ReportPage})));
const RunPage = lazy(() => import('../features/agent/reports').then(m => ({default:m.RunPage})));
const RunTable = lazy(() => import('../features/agent/reports').then(m => ({default:m.RunTable})));
const AnalyticsFocus = lazy(() => import('../features/analytics').then(m => ({default:m.AnalyticsFocus})));
const Overview = lazy(() => import('../features/overview').then(m => ({default:m.Overview})));
const Investigation = lazy(() => import('../features/investigation').then(m => ({default:m.Investigation})));
const BusinessList = lazy(() => import('../features/commerce/list').then(m => ({default:m.BusinessList})));
const BusinessForm = lazy(() => import('../features/commerce/form').then(m => ({default:m.BusinessForm})));
const BusinessDetail = lazy(() => import('../features/commerce/detail').then(m => ({default:m.BusinessDetail})));

export function Workspace({ shops, entry, profile, signOut }: { shops: Shop[]; entry: string; profile:Session; signOut:()=>void }) {
  const { shopId } = useParams();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  const [mobileNavigation, setMobileNavigation] = useState(false);
  const [collapsed, setCollapsed] = useState(()=>localStorage.getItem('xury-rail')==='compact');
  const shop = shops.find(item => item.id === shopId);
  if (!shop) return <Missing entry={entry} title="无法访问该店铺" />;
  if (shop.memberRole) profile={...profile,role:shop.memberRole};
  const base = '/shops/' + shop.id;
  const section = pathname.slice(base.length+1);
  const isAgentConversation = section === 'agent' || section.startsWith('agent/sessions/');
  const pageLabel = Object.values(modules).filter(module=>section===module.path||section.startsWith(module.path+'/')).sort((a,b)=>b.path.length-a.path.length)[0]?.title ??
    (section.startsWith('agent')?'经营助手':section==='investigation'?'经营调查':section.startsWith('analytics')?'经营分析':'经营概览');
  const scope:Scope = {shopId:shop.id,profile};
  const activeSection = (to:string) => {
    if (to==='governance/notices') return section.startsWith(to);
    if (to==='governance/runs') return section.startsWith('governance/')&&!section.startsWith('governance/notices');
    if (to==='products') return section.startsWith('products')||section.startsWith('catalog/');
    if (to==='orders') return section.startsWith('orders')||section.startsWith('refunds');
    if (to==='approvals') return section.startsWith('approvals')||section.startsWith('receipts');
    const prefix=to.split('/')[0];
    return section===prefix||section.startsWith(prefix+'/')||(to==='agent'&&section==='investigation');
  };
  const switchTabs = section.startsWith('marketing') ? [['marketing/promotions','促销活动'],...(canRead(profile.role,'ads')?[['marketing/ads','广告计划'],['marketing/ad-days','广告日统计']]:[])] :
    section.startsWith('analytics') ? [['analytics/sales','销售'],['analytics/profit','利润'],['analytics/inventory','库存'],...(canRead(profile.role,'ads')?[['analytics/ads','广告']]:[]),...(profile.role==='admin'?[['analytics/imports','数据导入']]:[])] :
    section.startsWith('inventory') ? [['inventory','库存列表'],['inventory/risks','风险视图'],['inventory/ledger','库存流水'],['inventory/purchase-tasks','补货任务']] :
    section.startsWith('products')||section.startsWith('catalog') ? [['products','商品列表'],['catalog/skus','SKU 规格'],['catalog/categories','分类']] :
    section.startsWith('orders')||section.startsWith('refunds') ? [['orders','订单列表'],['refunds','退款记录']] :
    section.startsWith('governance')&&profile.role==='admin' ? [['governance/runs','Run 状态'],['governance/audit','操作审计'],['governance/evaluations','评测摘要'],['governance/inspections','定时巡检'],['governance/notices','通知']] :
    section.startsWith('settings') ? [['settings/shop','店铺'],...(profile.role==='admin'?[['settings/members','成员'],['settings/roles','角色']]:[])] : [];

  function toggleTheme() {
    const next = !dark;
    document.documentElement.classList.toggle('dark', next);
    localStorage.setItem('commerce-theme', next ? 'dark' : 'light');
    setDark(next);
  }


  const compact = collapsed || isAgentConversation;
  const {menu,pages} = navigation(profile.role);
  const closeMenu = () => setMobileNavigation(false);
  return (
    <div className={'shell'+(compact?' compact':'')+(mobileNavigation?' menu-open':'')}
      onKeyDown={event=>{if(event.key==='Escape')closeMenu()}}>
      <aside className="rail">
        <Link aria-label="Xury Ops 首页" className="brand-link" to={base+'/overview'} onClick={closeMenu}><Brand/></Link>
        <nav id="workspace-navigation" aria-label="工作区导航">
          {menu.map(group=><div className="rail-group" key={group.label}>
            <p>{group.label}</p>
            {group.links.map(([to,label,Icon])=><Link key={to} title={label}
              aria-current={activeSection(to)?'page':undefined} to={base+'/'+to} onClick={closeMenu}>
              <Icon size={17} aria-hidden/><span className={compact?'md:sr-only':undefined}>{label}</span>
            </Link>)}
          </div>)}
        </nav>
        <Link className="identity" aria-label="切换演示角色" to="/login" title="切换演示角色" onClick={closeMenu}>
          <b>{profile.name.slice(0,1)}</b>
          <span>{profile.name}<small>{roleNames[profile.role]} · 演示</small></span>
          <ChevronDown size={14}/>
        </Link>
      </aside>
      {mobileNavigation&&<button className="menu-shade" aria-label="关闭导航" onClick={closeMenu}/>}
      <div className="min-w-0">
        <header className="workspace-top">
          <Button variant="ghost" aria-label="工作区菜单" aria-expanded={mobileNavigation} aria-controls="workspace-navigation"
            className="size-8 p-0 md:hidden" onClick={()=>setMobileNavigation(open=>!open)}><Menu size={18}/></Button>
          {!isAgentConversation&&<Button variant="ghost" className="hidden size-8 p-0 md:inline-flex"
            aria-label={collapsed?'展开导航':'收起导航'} onClick={()=>{
              localStorage.setItem('xury-rail',collapsed?'full':'compact');
              setCollapsed(!collapsed);
            }}><PanelLeft size={17}/></Button>}
          <label className="store-switch"><Store size={16}/><span className="sr-only">当前店铺</span>
            <select value={shop.id} onChange={e=>navigate('/shops/'+e.target.value+'/overview')}>
              {shops.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
            </select><ChevronDown size={13}/>
          </label>
          <span className="hidden truncate text-muted-foreground lg:inline"> /　{pageLabel}</span>
          <div className="flex-1"/>
          <QuickSearch key={shop.id+profile.role} base={base} pages={pages}/>
          <Notices key={shop.id} shopId={shop.id}/>
          <Button variant="ghost" aria-label={dark?'切换到浅色主题':'切换到深色主题'} onClick={toggleTheme} className="size-8 p-0">
            {dark?<Sun size={17}/>:<Moon size={17}/>}
          </Button>
        </header>
        <main className={isAgentConversation?'min-w-0':'page-content'}>
          {!!switchTabs.length&&<nav aria-label="模块视图" className="module-tabs">{switchTabs.map(([to,label])=>
            <NavLink key={to} end to={base+'/'+to}>{label}</NavLink>)}</nav>}
          <Suspense fallback={<PageState kind="loading" message="正在加载页面…"/>}>
          <Routes>
            <Route index element={<Navigate to="overview" replace />} />
            <Route path="overview" element={<Overview key={shop.id} shop={shop} dark={dark} />} />
            <Route path="investigation" element={<Investigation key={shop.id} shop={shop} />} />
            <Route path="analytics/sales" element={<Overview key={shop.id+'sales'} shop={shop} dark={dark} mode="sales"/>}/>
            <Route path="analytics/profit" element={<Overview key={shop.id+'profit'} shop={shop} dark={dark} mode="profit"/>}/>
            <Route path="analytics/inventory" element={<AnalyticsFocus scope={scope} kind="inventory"/>}/>
            <Route path="analytics/ads" element={<AnalyticsFocus scope={scope} kind="ads"/>}/>
            <Route path="inventory/risks" element={<BusinessList key={shop.id+'risks'} {...scope} resource="inventory" fixed={{status:'缺货风险'}} title="缺货风险"/>}/>
            <Route path="inventory/:id/ledger" element={<FilteredList {...scope} resource="ledger" field="inventoryId"/>}/>
            <Route path="products/:productId/skus/:id" element={<BusinessDetail {...scope} resource="skus"/>}/>
            <Route path="orders/:orderId/refunds/:id" element={<BusinessDetail {...scope} resource="refunds"/>}/>
            <Route path="approvals/:approvalId/receipt" element={<Receipt {...scope}/>}/>
            {(Object.entries(modules) as [Resource,(typeof modules)[Resource]][]).flatMap(([resource,config])=>[
              <Route key={resource} path={config.path} element={<BusinessList key={shop.id+resource} {...scope} resource={resource}/>}/>,
              ...(config.create?[<Route key={resource+'-new'} path={config.path+'/new'} element={<BusinessForm key={shop.id+resource+'new'} {...scope} resource={resource}/>}/>]:[]),
              ...(config.detail?[<Route key={resource+'-detail'} path={config.path+'/:id'} element={<BusinessDetail key={shop.id+resource} {...scope} resource={resource}/>}/>]:[]),
              ...(config.edit?[<Route key={resource+'-edit'} path={config.path+'/:id/edit'} element={<BusinessForm key={shop.id+resource+'edit'} {...scope} resource={resource} editing/>}/>]:[]),
            ])}
            <Route path="agent" element={<AgentHome key={shop.id} shopName={shop.name} {...scope}/>}/>
            <Route path="agent/sessions/:id" element={<AgentHome key={shop.id+'session'} shopName={shop.name} {...scope}/>}/>
            <Route path="agent/runs/:id" element={<RunPage {...scope}/>}/>
            <Route path="agent/reports" element={<RunTable shopId={shop.id} mode="reports"/>}/>
            <Route path="agent/reports/:id" element={<ReportPage {...scope}/>}/>
            <Route path="agent/reports/:id/evidence/:evidenceId" element={<ReportPage {...scope}/>}/>
            <Route path="governance/runs" element={profile.role==='admin'?<RunTable shopId={shop.id} mode="governance"/>:<PageState kind="error" message="当前角色无权查看运行审计。"/>}/>
            <Route path="governance/runs/:id" element={profile.role==='admin'?<RunPage {...scope} governance/>:<PageState kind="error" message="当前角色无权查看运行诊断。"/>}/>
            <Route path="settings/shop" element={<>
              <PageHeading title="店铺设置"><Button asChild><Link to="/shops">选择其他店铺</Link></Button><Button onClick={signOut}>退出演示会话</Button></PageHeading>
              <div className={panelClass+' p-4 text-sm'}><dl className="grid gap-4 sm:grid-cols-3"><div><dt className="text-muted-foreground">店铺</dt><dd>{shop.name}</dd></div><div><dt className="text-muted-foreground">当前演示角色</dt><dd>{roleNames[profile.role]}</dd></div><div><dt className="text-muted-foreground">业务时区</dt><dd>{shop.timezone ?? 'Asia/Shanghai'} · {shop.currency ?? 'CNY'}</dd></div></dl></div>
            </>}/>
            <Route path="*" element={<Missing entry={base + '/overview'} title="找不到该页面" />} />
          </Routes>

          </Suspense>
        </main>
      </div>
    </div>
  );
}
function FilteredList({field,resource,...scope}:Scope & {field:string;resource:Resource}) {
  const {id}=useParams();
  return <BusinessList {...scope} resource={resource} fixed={{[field]:id!}}/>;
}

function Receipt({shopId}:Scope) {
  const {approvalId}=useParams();
  const query=useQuery({queryKey:['business',shopId,'approvals',approvalId],queryFn:({signal})=>getJson<{receiptId?:string}>('/api/v1/shops/'+shopId+'/approvals/'+approvalId,signal)});
  if (query.isPending) return <PageState kind="loading" message="正在读取审批回执…"/>;
  if (query.isError) return <PageState kind="error" message={query.error.message}/>;
  return query.data.receiptId?<Navigate replace to={'/shops/'+shopId+'/receipts/'+query.data.receiptId}/>:<PageState kind="empty" message="该提案暂无执行回执。"/>;
}
