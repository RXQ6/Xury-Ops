import { Hint } from '../design/ui/tooltip';
import { Picker } from '../design/ui/select';
import { useQuery } from '@tanstack/react-query';
import { LogOut, Menu, Moon, PanelLeft, Plus, Settings, Sun } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useState, type CSSProperties } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { getJson, type SalesOverview, type Shop } from '../api/client';
import { canRead, roleNames, type Resource, type Session } from '../api/commerce';
import { Button } from '../design/ui/button';
import { Brand } from '../design/brand';
import { XuryBot } from '../design/xury-bot';
import { XuryQuipsHost } from '../design/xury-quips';
import { PageHeading, PageState, panelClass } from '../design/module-ui';
import { modules } from '../features/business-config';
import type { Scope } from '../features/business-pages';
import { AssistantDrawer, DEFAULT_ASSISTANT_WIDTH, type PendingPrompt } from './assistant-drawer';
import { XuryLauncher } from './xury-launcher';
import { ShopSettings } from '../features/shop-settings';
import { Notices } from './notices';
import { QuickSearch } from './quick-search';
import { navigation } from './navigation';
import { Missing } from './missing';
import { ErrorBoundary } from './error-boundary';
import { readLocalStorage, writeLocalStorage } from '../lib/storage';

const AgentHome = lazy(() => import('../features/agent-pages').then((m) => ({ default: m.AgentHome })));
const ReportPage = lazy(() => import('../features/agent/reports').then((m) => ({ default: m.ReportPage })));
const RunPage = lazy(() => import('../features/agent/reports').then((m) => ({ default: m.RunPage })));
const RunTable = lazy(() => import('../features/agent/reports').then((m) => ({ default: m.RunTable })));
const AnalyticsFocus = lazy(() => import('../features/analytics').then((m) => ({ default: m.AnalyticsFocus })));
const SalesAnalysis = lazy(() => import('../features/analytics-pages').then((m) => ({ default: m.SalesAnalysis })));
const ProfitAnalysis = lazy(() => import('../features/analytics-pages').then((m) => ({ default: m.ProfitAnalysis })));
const Overview = lazy(() => import('../features/overview').then((m) => ({ default: m.Overview })));
const Investigation = lazy(() => import('../features/investigation').then((m) => ({ default: m.Investigation })));
const BusinessList = lazy(() => import('../features/commerce/list').then((m) => ({ default: m.BusinessList })));
const BusinessForm = lazy(() => import('../features/commerce/form').then((m) => ({ default: m.BusinessForm })));
const BusinessDetail = lazy(() => import('../features/commerce/detail').then((m) => ({ default: m.BusinessDetail })));

const assistantStorageKey = 'xury-assistant';
const assistantWidthKey = 'xury-assistant-width';

function RightSidebarIcon({ active }: { active: boolean }) {
  return (
    <svg width="17" height="17" viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <rect x="2" y="3" width="14" height="12" rx="2.6" stroke="currentColor" strokeWidth="1.5" />
      {active ? (
        <rect x="11.2" y="3.8" width="4" height="10.4" rx="1.6" fill="currentColor" />
      ) : (
        <line x1="11.5" y1="3.5" x2="11.5" y2="14.5" stroke="currentColor" strokeWidth="1.5" />
      )}
    </svg>
  );
}

export function Workspace({
  shops,
  entry,
  profile,
  signOut,
}: {
  shops: Shop[];
  entry: string;
  profile: Session;
  signOut: () => void;
}) {
  const { shopId } = useParams();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  const [mobileNavigation, setMobileNavigation] = useState(false);
  const [collapsed, setCollapsed] = useState(() => readLocalStorage('xury-rail') === 'compact');
  const [assistantOpen, setAssistantOpen] = useState(() => {
    const saved = readLocalStorage(assistantStorageKey);
    if (saved === 'open') return true;
    if (saved === 'closed') return false;
    return typeof window !== 'undefined' && window.innerWidth >= 1360;
  });
  const [assistantWidth, setAssistantWidth] = useState(() => {
    const saved = Number(readLocalStorage(assistantWidthKey));
    return Number.isFinite(saved) && saved >= 280 && saved <= 520 ? saved : DEFAULT_ASSISTANT_WIDTH;
  });
  const [assistantResizing, setAssistantResizing] = useState(false);
  const [viewportWidth, setViewportWidth] = useState(() => (typeof window === 'undefined' ? 1440 : window.innerWidth));
  const [pendingPrompt, setPendingPrompt] = useState<PendingPrompt | null>(null);

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const handleAssistantWidth = useCallback((next: number) => {
    setAssistantWidth(next);
    writeLocalStorage(assistantWidthKey, String(next));
  }, []);

  const toggleAssistant = useCallback((next?: boolean) => {
    setAssistantOpen((prev) => {
      const value = typeof next === 'boolean' ? next : !prev;
      writeLocalStorage(assistantStorageKey, value ? 'open' : 'closed');
      return value;
    });
  }, []);

  const clearPendingPrompt = useCallback(() => setPendingPrompt(null), []);
  const handleInvestigate = useCallback(
    (text: string) => {
      setPendingPrompt({ id: Date.now(), text });
      toggleAssistant(true);
    },
    [toggleAssistant],
  );

  // Keyboard shortcut: Ctrl+J / Cmd+J toggles the right AI assistant drawer
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'j' && !document.querySelector('dialog[open]')) {
        event.preventDefault();
        toggleAssistant();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggleAssistant]);

  const shop = shops.find((item) => item.id === shopId);
  const effectiveRole = shop?.memberRole ?? profile.role;
  const scopedProfile = shop?.memberRole ? { ...profile, role: shop.memberRole } : profile;

  // Reuse cached weekly sales query solely to render subtle live counts in the left nav
  const navOps = useQuery({
    queryKey: ['sales', shop?.id, 'week', false, effectiveRole],
    enabled: !!shop && ['admin', 'operator', 'finance'].includes(effectiveRole),
    queryFn: ({ signal }) => getJson<SalesOverview>('/api/v1/shops/' + shop!.id + '/metrics/sales?window=week', signal),
  });

  if (!shop) return <Missing entry={entry} title="无法访问该店铺" />;
  const base = '/shops/' + shop.id;
  const section = pathname.slice(base.length + 1);
  const isAgentConversation = section === 'agent' || section.startsWith('agent/sessions/');
  const showAssistantDrawer = assistantOpen && !isAgentConversation;
  const overviewLabel: Record<string, string> = {
    operator: '运营工作台',
    inventory: '仓配库存工作台',
    finance: '财务损益与对账台',
    ads: '广告投放工作台',
  };
  const pageLabel =
    Object.values(modules)
      .filter((module) => section === module.path || section.startsWith(module.path + '/'))
      .sort((a, b) => b.path.length - a.path.length)[0]?.title ??
    (section.startsWith('agent')
      ? '经营助手'
      : section === 'investigation'
        ? '经营调查'
        : section.startsWith('analytics')
          ? '经营分析'
          : section.startsWith('governance/runs/')
            ? '运行诊断'
            : section.startsWith('governance/runs')
              ? '运行审计'
              : section.startsWith('governance')
                ? '治理'
                : section.startsWith('settings/shop')
                  ? '店铺设置'
                  : (overviewLabel[effectiveRole] ?? '经营概览'));
  const scope: Scope = { shopId: shop.id, profile: scopedProfile };
  const activeSection = (to: string) => {
    if (to === 'governance/notices') return section.startsWith(to);
    if (to === 'governance/runs') return section.startsWith('governance/') && !section.startsWith('governance/notices');
    if (to === 'products') return section.startsWith('products') || section.startsWith('catalog/');
    if (to === 'orders') return section.startsWith('orders') || section.startsWith('refunds');
    if (to === 'approvals') return section.startsWith('approvals') || section.startsWith('receipts');
    const prefix = to.split('/')[0];
    return section === prefix || section.startsWith(prefix + '/') || (to === 'agent' && section === 'investigation');
  };
  const switchTabs = section.startsWith('marketing')
    ? [['marketing/promotions', '促销活动'], ...(canRead(effectiveRole, 'ads') ? [['marketing/ads', '广告计划'], ['marketing/ad-days', '广告日统计']] : [])]
    : section.startsWith('analytics')
      ? [['analytics/sales', '销售'], ['analytics/profit', '利润'], ['analytics/inventory', '库存'], ...(canRead(effectiveRole, 'ads') ? [['analytics/ads', '广告']] : []), ...(effectiveRole === 'admin' ? [['analytics/imports', '数据导入']] : [])]
      : section.startsWith('inventory')
        ? [['inventory', '库存列表'], ['inventory/risks', '风险视图'], ['inventory/ledger', '库存流水'], ['inventory/purchase-tasks', '补货任务']]
        : section.startsWith('products') || section.startsWith('catalog')
          ? [['products', '商品列表'], ['catalog/skus', 'SKU 规格'], ['catalog/categories', '分类']]
          : section.startsWith('orders') || section.startsWith('refunds')
            ? [['orders', '订单列表'], ['refunds', '退款记录']]
            : section.startsWith('governance') && effectiveRole === 'admin'
              ? [['governance/runs', 'Run 状态'], ['governance/audit', '操作审计'], ['governance/evaluations', '评测摘要'], ['governance/inspections', '定时巡检'], ['governance/notices', '通知']]
              : section.startsWith('settings')
                ? [['settings/shop', '店铺'], ...(effectiveRole === 'admin' ? [['settings/members', '成员'], ['settings/roles', '角色']] : [])]
                : [];

  function toggleTheme() {
    const next = !dark;
    document.documentElement.classList.toggle('dark', next);
    writeLocalStorage('commerce-theme', next ? 'dark' : 'light');
    setDark(next);
  }

  const compact = collapsed || isAgentConversation || (showAssistantDrawer && viewportWidth >= 960 && viewportWidth < 1220);
  const { menu, pages } = navigation(effectiveRole);
  const closeMenu = () => setMobileNavigation(false);
  const canCreateOrder = effectiveRole === 'admin' || effectiveRole === 'operator';
  const ops = navOps.data?.operations;

  return (
    <div
      className={
        'shell' +
        (compact ? ' compact' : '') +
        (showAssistantDrawer ? ' with-assistant' : '') +
        (mobileNavigation ? ' menu-open' : '')
      }
      data-resizing={assistantResizing}
      style={{ '--assistant-custom-width': `${assistantWidth}px` } as CSSProperties}
      onKeyDown={(event) => {
        if (event.key === 'Escape') closeMenu();
      }}
    >
      <aside className="rail">
        <Link aria-label="Xury Ops 首页" className="brand-link" to={base + '/overview'} onClick={closeMenu}>
          <Brand />
        </Link>
        <nav id="workspace-navigation" aria-label="工作区导航">
          {menu.map((group) => (
            <div className="rail-group" key={group.label}>
              <p>{group.label}</p>
              {group.links.map(([to, label, Icon]) => {
                const pendingCount = to === 'orders' ? ops?.pendingOrders : to === 'inventory' ? ops?.stockRisks : null;
                return (
                  <Link
                    key={to}
                    title={label}
                    aria-current={activeSection(to) ? 'page' : undefined}
                    to={base + '/' + to}
                    onClick={closeMenu}
                  >
                    {to === 'agent' ? <XuryBot size={19} /> : <Icon size={16} aria-hidden />}
                    <span className={compact ? 'md:sr-only' : undefined}>{label}</span>
                    {!compact && typeof pendingCount === 'number' && pendingCount > 0 && (
                      <span className="rail-badge" data-tone={to === 'inventory' ? 'warning' : undefined}>
                        {pendingCount}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="identity-bar">
          <Link
            className="identity"
            aria-label="切换演示角色"
            to="/login"
            state={{ from: pathname + search }}
            title="切换演示角色"
            onClick={closeMenu}
          >
            <b>{scopedProfile.name.slice(0, 1)}</b>
            <span>
              {scopedProfile.name}
              <small>{roleNames[effectiveRole]}</small>
            </span>
          </Link>
          <div className="identity-actions">
            <Hint text="店铺设置">
              <Link
                className="identity-icon"
                aria-label="打开店铺设置"
                to={base + '/settings/shop'}
                onClick={closeMenu}
              >
                <Settings size={15} aria-hidden />
              </Link>
            </Hint>
            <Hint text="退出演示会话">
              <button
                type="button"
                className="identity-icon"
                aria-label="退出演示会话"
                onClick={() => {
                  closeMenu();
                  signOut();
                }}
              >
                <LogOut size={15} aria-hidden />
              </button>
            </Hint>
          </div>
        </div>
      </aside>
      {mobileNavigation && <button className="menu-shade" aria-label="关闭导航" onClick={closeMenu} />}

      <div className="workspace-column">
        <header className="workspace-top">
          <Button
            variant="ghost"
            aria-label="工作区菜单"
            aria-expanded={mobileNavigation}
            aria-controls="workspace-navigation"
            className="size-8 min-h-0 p-0 md:hidden"
            onClick={() => setMobileNavigation((open) => !open)}
          >
            <Menu size={18} />
          </Button>
          {!isAgentConversation && (
            <Button
              variant="ghost"
              className="hidden size-8 min-h-0 p-0 md:inline-flex"
              aria-label={collapsed ? '展开导航' : '收起导航'}
              onClick={() => {
                writeLocalStorage('xury-rail', collapsed ? 'full' : 'compact');
                setCollapsed(!collapsed);
              }}
            >
              <PanelLeft size={16} />
            </Button>
          )}
          <Picker
            label="当前店铺"
            variant="store"
            value={shop.id}
            onChange={(next) => navigate('/shops/' + next + '/overview')}
            options={shops.map((item) => ({ value: item.id, label: item.name }))}
          />
          <span className="topbar-crumb hidden truncate text-muted-foreground lg:inline">
            / <span className="ml-1 font-medium text-foreground">{pageLabel}</span>
          </span>
          <div className="flex-1" />
          <QuickSearch key={shop.id + effectiveRole} base={base} pages={pages} />
          <Notices key={shop.id} shopId={shop.id} />
          <Hint text={dark ? '切换到浅色主题' : '切换到深色主题'}>
            <Button
              variant="ghost"
              aria-label={dark ? '切换到浅色主题' : '切换到深色主题'}
              onClick={toggleTheme}
              className="size-8 min-h-0 p-0"
            >
              {dark ? <Sun size={16} /> : <Moon size={16} />}
            </Button>
          </Hint>
          {!isAgentConversation && (
            <Hint text={assistantOpen ? '隐藏经营助手 (Ctrl+J)' : '显示经营助手 (Ctrl+J)'}>
              <button
                type="button"
                className="assistant-toggle size-8 justify-center px-0"
                aria-label={assistantOpen ? '收起经营助手' : '打开经营助手'}
                aria-expanded={assistantOpen}
                onClick={() => toggleAssistant()}
              >
                <RightSidebarIcon active={assistantOpen} />
              </button>
            </Hint>
          )}
          {canCreateOrder && !isAgentConversation && (
            <Button asChild variant="primary" className="topbar-new-order hidden min-h-8 h-8 shrink-0 px-2.5 text-xs sm:inline-flex">
              <Link to={base + '/orders/new'}>
                <Plus size={14} aria-hidden />
                新建订单
              </Link>
            </Button>
          )}
        </header>
        <main className={isAgentConversation ? 'min-w-0' : 'page-content'}>
          {!!switchTabs.length && (
            <nav aria-label="模块视图" className="module-tabs">
              {switchTabs.map(([to, label]) => (
                <NavLink key={to} end to={base + '/' + to}>
                  {label}
                </NavLink>
              ))}
            </nav>
          )}
          <ErrorBoundary scope="route" resetKey={pathname}>
          <Suspense fallback={<PageState kind="loading" message="正在加载页面…" />}>
            <Routes>
              <Route index element={<Navigate to="overview" replace />} />
              <Route
                path="overview"
                element={
                  <Overview
                    key={shop.id + effectiveRole}
                    shop={shop}
                    dark={dark}
                    profile={scopedProfile}
                    role={effectiveRole}
                    onInvestigate={handleInvestigate}
                  />
                }
              />
              <Route path="investigation" element={<Investigation key={shop.id} shop={shop} />} />
              <Route
                path="analytics/sales"
                element={<SalesAnalysis key={shop.id + 'sales'} shop={shop} dark={dark} role={effectiveRole} onInvestigate={handleInvestigate} />}
              />
              <Route
                path="analytics/profit"
                element={<ProfitAnalysis key={shop.id + 'profit'} shop={shop} dark={dark} onInvestigate={handleInvestigate} />}
              />
              <Route path="analytics/inventory" element={<AnalyticsFocus scope={scope} kind="inventory" dark={dark} />} />
              <Route path="analytics/ads" element={<AnalyticsFocus scope={scope} kind="ads" dark={dark} />} />
              <Route
                path="inventory/risks"
                element={<BusinessList key={shop.id + 'risks'} {...scope} resource="inventory" fixed={{ status: '缺货风险' }} title="缺货风险" />}
              />
              <Route path="inventory/:id/ledger" element={<FilteredList {...scope} resource="ledger" field="inventoryId" />} />
              <Route path="products/:productId/skus/:id" element={<BusinessDetail {...scope} resource="skus" />} />
              <Route path="orders/:orderId/refunds/:id" element={<BusinessDetail {...scope} resource="refunds" />} />
              <Route path="approvals/:approvalId/receipt" element={<Receipt {...scope} />} />
              {(Object.entries(modules) as [Resource, (typeof modules)[Resource]][]).flatMap(([resource, config]) => [
                <Route key={resource} path={config.path} element={<BusinessList key={shop.id + resource} {...scope} resource={resource} />} />,
                ...(config.create
                  ? [<Route key={resource + '-new'} path={config.path + '/new'} element={<BusinessForm key={shop.id + resource + 'new'} {...scope} resource={resource} />} />]
                  : []),
                ...(config.detail
                  ? [<Route key={resource + '-detail'} path={config.path + '/:id'} element={<BusinessDetail key={shop.id + resource} {...scope} resource={resource} />} />]
                  : []),
                ...(config.edit
                  ? [<Route key={resource + '-edit'} path={config.path + '/:id/edit'} element={<BusinessForm key={shop.id + resource + 'edit'} {...scope} resource={resource} editing />} />]
                  : []),
              ])}
              <Route path="agent" element={<AgentHome key={shop.id} shopName={shop.name} {...scope} />} />
              <Route path="agent/sessions/:id" element={<AgentHome key={shop.id + 'session'} shopName={shop.name} {...scope} />} />
              <Route path="agent/runs/:id" element={<RunPage {...scope} />} />
              <Route path="agent/reports" element={<RunTable shopId={shop.id} mode="reports" />} />
              <Route path="agent/reports/:id" element={<ReportPage {...scope} />} />
              <Route path="agent/reports/:id/evidence/:evidenceId" element={<ReportPage {...scope} />} />
              <Route
                path="governance/runs"
                element={
                  effectiveRole === 'admin' ? (
                    <RunTable shopId={shop.id} mode="governance" />
                  ) : (
                    <PageState kind="error" message="当前角色无权查看运行审计。" />
                  )
                }
              />
              <Route
                path="governance/runs/:id"
                element={
                  effectiveRole === 'admin' ? (
                    <RunPage {...scope} governance />
                  ) : (
                    <PageState kind="error" message="当前角色无权查看运行诊断。" />
                  )
                }
              />
              <Route
                path="settings/shop"
                element={
                  <ShopSettings
                    shop={shop}
                    profile={scopedProfile}
                    effectiveRole={effectiveRole}
                    dark={dark}
                    onToggleTheme={toggleTheme}
                    collapsed={collapsed}
                    onSetCollapsed={(next) => {
                      writeLocalStorage('xury-rail', next ? 'compact' : 'full');
                      setCollapsed(next);
                    }}
                    assistantOpen={assistantOpen}
                    onSetAssistantOpen={toggleAssistant}
                    onSignOut={signOut}
                  />
                }
              />
              <Route path="*" element={<Missing entry={base + '/overview'} title="找不到该页面" />} />
            </Routes>
          </Suspense>
          </ErrorBoundary>
        </main>
      </div>

      {!assistantOpen && !isAgentConversation && (
        <XuryLauncher onOpen={() => toggleAssistant(true)} />
      )}
      <XuryQuipsHost />

      {showAssistantDrawer && (
        <AssistantDrawer
          key={shop.id}
          shopId={shop.id}
          shopName={shop.name}
          role={effectiveRole}
          width={assistantWidth}
          onWidthChange={handleAssistantWidth}
          onDraggingChange={setAssistantResizing}
          pendingPrompt={pendingPrompt}
          onPromptConsumed={clearPendingPrompt}
          onClose={() => toggleAssistant(false)}
        />
      )}
    </div>
  );
}

function FilteredList({ field, resource, ...scope }: Scope & { field: string; resource: Resource }) {
  const { id } = useParams();
  return <BusinessList {...scope} resource={resource} fixed={{ [field]: id! }} />;
}

function Receipt({ shopId }: Scope) {
  const { approvalId } = useParams();
  const query = useQuery({
    queryKey: ['business', shopId, 'approvals', approvalId],
    queryFn: ({ signal }) => getJson<{ receiptId?: string }>('/api/v1/shops/' + shopId + '/approvals/' + approvalId, signal),
  });
  if (query.isPending) return <PageState kind="loading" message="正在读取审批回执…" />;
  if (query.isError) return <PageState kind="error" message={query.error.message} />;
  return query.data.receiptId ? (
    <Navigate replace to={'/shops/' + shopId + '/receipts/' + query.data.receiptId} />
  ) : (
    <PageState kind="empty" message="该提案暂无执行回执。" />
  );
}
