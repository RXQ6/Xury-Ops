import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, BarChart3, Bell, Boxes, ChevronRight, CircleHelp, ClipboardCheck, Gauge, Megaphone, Menu, Moon, Package, Settings, ShoppingBag, Store, Sun, Users } from 'lucide-react';
import { useState } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { getJson, requestJson, type Shop } from '../api/client';
import { canRead, roleNames, type Resource, type Session } from '../api/commerce';
import { Button } from '../design/ui/button';
import { Overview } from '../features/overview';
import { Investigation } from '../features/investigation';
import { AgentHome, ReportPage, RunPage, RunTable } from '../features/agent-pages';
import { AnalyticsFocus } from '../features/analytics';
import { PlatformShops } from '../features/platform-shops';
import { modules } from '../features/business-config';
import { BusinessDetail, BusinessForm, BusinessList, type Scope } from '../features/business-pages';
import { inputClass, PageHeading, PageState, panelClass } from '../design/module-ui';

const groups = [
  {label:'经营',links:[['overview','经营概览',BarChart3],['analytics/sales','经营分析',Gauge],['agent','经营助手',Activity]]},
  {label:'业务',links:[['products','商品',Package,'products'],['orders','订单',ShoppingBag,'orders'],['inventory','库存',Boxes,'inventory'],['marketing/promotions','营销',Megaphone,'promotions'],['customers','客户',Users,'customers']]},
  {label:'管理',links:[['approvals','审批',ClipboardCheck,'approvals'],['governance/runs','治理',Gauge,'audit'],['governance/notices','通知',Bell,'notices'],['settings/shop','设置',Settings]]},
] as const;

export function App() {
  const client = useQueryClient();
  const session = useQuery({queryKey:['session'],queryFn:({signal})=>getJson<Session|null>('/api/v1/auth/session',signal)});
  const shops = useQuery({ queryKey: ['shops',session.data?.role], enabled:!!session.data, queryFn: ({ signal }) => getJson<Shop[]>('/api/v1/shops', signal) });
  const signOut=useMutation({mutationFn:()=>requestJson('/api/v1/auth/logout',{method:'POST'}),onSuccess:async()=>{
    await client.cancelQueries();
    client.setQueryData(['session'],null);
    client.removeQueries({predicate:query=>query.queryKey[0]!=='session'});
  }});
  if (session.isPending) return <PageState kind="loading" message="正在读取演示会话…"/>;
  if (session.isError) return <PageState kind="error" message={session.error.message} retry={()=>void session.refetch()}/>;
  if (!session.data) return <Routes><Route path="/login" element={<Login/>}/><Route path="*" element={<Navigate to="/login" replace/>}/></Routes>;
  if (shops.isPending) return <main className="p-8" role="status">正在加载店铺…</main>;
  if (shops.isError) return <main className="p-8"><p role="alert">无法加载店铺。</p><Button onClick={() => void shops.refetch()}>重试</Button></main>;
  const platform=session.data.role==='platform';
  const entry = shops.data.length?'/shops/'+shops.data[0].id+'/overview':platform?'/platform/shops':'/shops';
  return (
    <Routes>
      <Route path="/" element={<Navigate to={entry} replace />} />
      <Route path="/login" element={<Login/>}/>
      <Route path="/shops" element={<ShopPicker shops={shops.data} platform={platform}/>}/>
      <Route path="/platform/shops" element={platform?<PlatformShops authorizedShops={shops.data}/>:<PageState kind="error" message="当前账号无权管理平台店铺。"/>}/>
      <Route path="/platform/shops/new" element={platform?<PlatformShops key="new-shop" creating authorizedShops={shops.data}/>:<PageState kind="error" message="当前账号无权管理平台店铺。"/>}/>
      <Route path="/shops/:shopId/*" element={<Workspace shops={shops.data} entry={entry} profile={session.data} signOut={()=>signOut.mutate()} />} />
      <Route path="*" element={<Missing entry={entry} title="找不到该页面" />} />
    </Routes>
  );
}

function Login() {
  const client=useQueryClient();
  const navigate=useNavigate();
  const [role,setRole]=useState<Session['role']>('admin');
  const mutation=useMutation({mutationFn:()=>requestJson<Session>('/api/v1/auth/login',{method:'POST',body:JSON.stringify({role})}),onSuccess:async profile=>{
    await client.cancelQueries();
    client.setQueryData(['session'],profile);
    client.removeQueries({predicate:query=>query.queryKey[0]!=='session'&&!(query.queryKey[0]==='shops'&&query.queryKey[1]===profile.role)});
    navigate('/shops',{replace:true});
  }});
  return <main className="mx-auto max-w-md px-4 py-14">
    <PageHeading title="青禾经营" description="使用演示身份体验对应岗位的菜单与操作权限。"/>
    <form className={panelClass+' grid gap-4 p-5'} onSubmit={event=>{event.preventDefault();mutation.mutate();}}>
      <label className="grid gap-2 text-sm">演示角色<select className={inputClass} value={role} onChange={event=>setRole(event.target.value as Session['role'])}>{Object.entries(roleNames).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
      {mutation.isError&&<p role="alert" className="text-negative text-sm">{mutation.error.message}</p>}
      <Button type="submit" variant="primary" disabled={mutation.isPending}>进入演示工作区</Button>
    </form>
  </main>;
}

function ShopPicker({shops,platform}:{shops:Shop[];platform:boolean}) {
  return <main className="mx-auto max-w-xl px-4 py-14">
    <PageHeading title="选择店铺"><Button asChild><Link to="/login">切换角色</Link></Button>{platform&&<Button asChild variant="primary"><Link to="/platform/shops">平台店铺管理</Link></Button>}</PageHeading>
    {!shops.length&&<PageState kind="empty" message="当前账号没有可进入的经营店铺。"/>}
    <div className={panelClass+' divide-y divide-border'}>{shops.map(shop=><Link key={shop.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-muted" to={'/shops/'+shop.id+'/overview'}>{shop.name}<ChevronRight size={15}/></Link>)}</div>
  </main>;
}

function Missing({ entry, title }: { entry: string; title: string }) {
  return <main className="mx-auto max-w-xl space-y-4 p-8"><CircleHelp /><h1 className="text-xl font-semibold">{title}</h1><Button asChild><Link to={entry}>返回经营概览</Link></Button></main>;
}

function Workspace({ shops, entry, profile, signOut }: { shops: Shop[]; entry: string; profile:Session; signOut:()=>void }) {
  const { shopId } = useParams();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  const [mobileNavigation, setMobileNavigation] = useState(false);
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
  const switchTabs = section.startsWith('marketing') ? [['marketing/promotions','促销活动'],['marketing/ads','广告计划'],['marketing/ad-days','广告日统计']] :
    section.startsWith('analytics') ? [['analytics/sales','销售'],['analytics/profit','利润'],['analytics/inventory','库存'],['analytics/ads','广告'],...(profile.role==='admin'?[['analytics/imports','数据导入']]:[])] :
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

  return (
    <div className={'min-h-dvh md:grid '+(isAgentConversation?'md:grid-cols-[56px_minmax(0,1fr)]':'md:grid-cols-[188px_minmax(0,1fr)]')}>
      <aside className="border-b border-border bg-muted md:border-r md:border-b-0">
        <div className="flex items-center justify-between border-b border-border">
        <Link to={base + '/overview'} aria-label="青禾经营" className={'flex min-h-13 flex-1 items-center gap-2.5 px-4 '+(isAgentConversation?'md:justify-center md:px-2':'')}>
          <svg className="h-7 w-10 shrink-0 text-foreground" viewBox="0 0 40 28" fill="currentColor" aria-hidden="true">
            <path d="M1 4h5.8l16.5 20h-5.8L1 4Zm14.1 4.4L18.9 4h5.8l-6.8 7.8-2.8-3.4ZM8.5 15.8l2.8 3.4L7.2 24H1.4l7.1-8.2Z"/>
            <path d="M23.3 8H28l4.4 8.8-2.5 4.3L23.3 8Zm12.1 0H40l-9 18h-4.6l9-18Z"/>
          </svg>
          <strong className={'text-sm tracking-tight '+(isAgentConversation?'md:sr-only':'')}>青禾经营</strong>
        </Link>
          {isAgentConversation && <Button variant="ghost" aria-label="工作区菜单" aria-controls="workspace-navigation" aria-expanded={mobileNavigation}
            className="mr-2 size-9 p-0 md:hidden" onClick={() => setMobileNavigation(open => !open)}><Menu size={19} aria-hidden /></Button>}
        </div>
        <nav id="workspace-navigation" aria-label="工作区导航" className={(isAgentConversation && !mobileNavigation ? 'hidden' : 'flex') + ' flex-wrap gap-x-3 gap-y-1 px-2.5 py-2 md:block'}>
          {groups.map(group=><div className="flex flex-wrap gap-1 md:mb-3 md:block" key={group.label}>
            <p className={'hidden px-2 pt-1 pb-1 text-[11px] font-medium text-muted-foreground '+(isAgentConversation?'':'md:block')}>{group.label}</p>
            {group.links.map(([to,label,Icon,permission])=>(!permission||canRead(profile.role,permission))&&<Link className={navClass(activeSection(to))+(isAgentConversation?' md:justify-center md:px-0':'')} title={isAgentConversation?label:undefined} aria-current={activeSection(to)?'true':undefined} key={to} to={base+'/'+to} onClick={()=>setMobileNavigation(false)}><Icon size={16} className="shrink-0" aria-hidden/><span className={isAgentConversation?'md:sr-only':undefined}>{label}</span></Link>)}
          </div>)}
        </nav>
      </aside>
      <div className="min-w-0">
        <header className="flex min-h-13 flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-4 py-1 md:px-6">
          <div className="flex items-center gap-2 text-[13px]">
            <Store size={16} aria-hidden className="text-muted-foreground" />
            <label className="sr-only" htmlFor="shop">当前店铺</label>
            <select id="shop" value={shop.id} className="rounded-md bg-card px-1 py-1.5 font-semibold" onChange={event => navigate('/shops/' + event.target.value + '/overview')}>
              {shops.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
            <ChevronRight size={13} className="hidden text-muted-foreground sm:block" aria-hidden /><span className="hidden text-muted-foreground sm:inline">{pageLabel}</span>
          </div>
          <div className="flex items-center gap-3">
            <Link to="/login" className="rounded-md bg-muted px-2 py-1 text-xs font-medium text-muted-foreground" aria-label="切换演示角色">{roleNames[profile.role]} · 演示</Link>
            <Button variant="ghost" aria-label={dark ? '切换到浅色主题' : '切换到深色主题'} onClick={toggleTheme} className="px-2">
              {dark ? <Sun size={17} aria-hidden /> : <Moon size={17} aria-hidden />}
            </Button>
          </div>
        </header>
        <main className={isAgentConversation?'min-w-0':'mx-auto max-w-[1320px] min-w-0 px-3 py-5 sm:px-5 lg:px-7'}>
          {!!switchTabs.length&&<nav aria-label="模块视图" className="mb-4 flex flex-wrap gap-x-4 gap-y-1 border-b border-border">{switchTabs.map(([to,label])=><NavLink key={to} end to={base+'/'+to} className={({isActive})=>'border-b-2 pb-2 text-[13px] '+(isActive?'border-emphasis font-semibold text-emphasis':'border-transparent text-muted-foreground hover:text-foreground')}>{label}</NavLink>)}</nav>}
          <Routes>
            <Route index element={<Navigate to="overview" replace />} />
            <Route path="overview" element={<Overview key={shop.id} shop={shop} dark={dark} />} />
            <Route path="investigation" element={<Investigation key={shop.id} shop={shop} />} />
            <Route path="analytics/sales" element={<Overview key={shop.id+'sales'} shop={shop} dark={dark} initialMetric="revenue" title="销售分析"/>}/>
            <Route path="analytics/profit" element={<Overview key={shop.id+'profit'} shop={shop} dark={dark} title="利润分析"/>}/>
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

function navClass(isActive:boolean) {
  return 'mb-1 flex min-h-8 items-center gap-2 rounded-md px-2.5 py-1.5 text-[13px] ' +
    (isActive ? 'bg-accent font-semibold text-emphasis' : 'text-muted-foreground hover:bg-card hover:text-foreground');
}

