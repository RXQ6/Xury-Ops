import { useQuery } from '@tanstack/react-query';
import {
  ArrowUpRight, Clock, Coins, Database, Globe, Keyboard, LogOut,
  Moon, PanelLeft, PanelRight, RotateCcw, Settings, ShieldCheck,
  Store, Sun, UserCog, Users,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { getJson, type Shop } from '../api/client';
import { roleNames, type ListPage, type Session } from '../api/commerce';
import { Button } from '../design/ui/button';
import { PageHeading, panelClass, Status } from '../design/module-ui';
import { businessQuery } from './commerce/records';
import { isXuryQuipsEnabled, setXuryQuipsEnabled } from '../design/xury-quips';

const roleSummaries: Record<Session['role'], string> = {
  admin: '拥有店铺全部业务读写、审批决策、成员角色与运行治理权限。',
  operator: '可管理商品与订单、执行日常履约操作，并发起只读经营调查。',
  inventory: '聚焦分仓库存、流水追踪、补货提案提交与库存风险调查。',
  finance: '可查看销售与利润指标、订单与退款记录，核对经营口径。',
  ads: '可查看广告投放明细、分析 ROAS，并提交预算调整提案。',
  platform: '负责跨租户店铺目录与开店授权，默认不直接进入经营店铺。',
};

type ShopSettingsProps = {
  shop: Shop;
  profile: Session;
  effectiveRole: Session['role'];
  dark: boolean;
  onToggleTheme: () => void;
  collapsed: boolean;
  onSetCollapsed: (next: boolean) => void;
  assistantOpen: boolean;
  onSetAssistantOpen: (next: boolean) => void;
  onSignOut: () => void;
};

export function ShopSettings({
  shop,
  profile,
  effectiveRole,
  dark,
  onToggleTheme,
  collapsed,
  onSetCollapsed,
  assistantOpen,
  onSetAssistantOpen,
  onSignOut,
}: ShopSettingsProps) {
  const { pathname, search } = useLocation();
  const [launcherReset, setLauncherReset] = useState(false);
  const [quipsOn, setQuipsOn] = useState(() => isXuryQuipsEnabled());
  const resetTimer = useRef<number | null>(null);
  useEffect(() => () => {
    if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
  }, []);
  const base = '/shops/' + shop.id;
  const isAdmin = effectiveRole === 'admin';

  const membersQuery = useQuery({
    queryKey: [...businessQuery(shop.id, 'members'), 'summary'],
    enabled: isAdmin,
    queryFn: ({ signal }) => getJson<ListPage>('/api/v1/shops/' + shop.id + '/members?page=1&pageSize=1', signal),
  });
  const rolesQuery = useQuery({
    queryKey: [...businessQuery(shop.id, 'roles'), 'summary'],
    enabled: isAdmin,
    queryFn: ({ signal }) => getJson<ListPage>('/api/v1/shops/' + shop.id + '/roles?page=1&pageSize=1', signal),
  });

  function resetLauncher() {
    try { localStorage.removeItem('xury-launcher-pos'); } catch { /* ignore */ }
    window.dispatchEvent(new Event('xury:reset-launcher'));
    setLauncherReset(true);
    if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
    resetTimer.current = window.setTimeout(() => setLauncherReset(false), 1800);
  }

  const timezone = shop.timezone ?? 'Asia/Shanghai';
  const currency = shop.currency ?? 'CNY';

  return <>
    <PageHeading
      title="店铺设置"
      icon={<Settings size={18} />}
      description="管理店铺基础档案、外观与工作台偏好、快捷键及当前演示会话"
    >
      <Button asChild><Link to="/shops">选择其他店铺</Link></Button>
      <Button onClick={onSignOut}><LogOut size={14} aria-hidden />退出演示会话</Button>
    </PageHeading>

    <div className="trace-layout">
      <div className="grid min-w-0 gap-3">
        {/* Store Identity & Specs */}
        <section className={panelClass + ' overflow-hidden'}>
          <div className="crystal-card-title">
            <span className="inline-flex items-center gap-2"><Store size={15} className="text-emphasis" aria-hidden />店铺档案</span>
            <Status value="正常" />
          </div>
          <div className="settings-hero">
            <span className="settings-shop-avatar" aria-hidden>{shop.name.slice(0, 1)}</span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold tracking-tight text-foreground">{shop.name}</h2>
                <span className="crystal-code">{shop.id}</span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">多店铺工作台 · 当前业务数据与变更在浏览器本地模拟隔离保存</p>
            </div>
          </div>
          <dl className="settings-spec-row">
            <div className="crystal-spec-tile">
              <dt className="flex items-center gap-1.5"><Globe size={12} aria-hidden />店铺标识</dt>
              <dd><span className="crystal-code">{shop.id}</span></dd>
            </div>
            <div className="crystal-spec-tile">
              <dt className="flex items-center gap-1.5"><Clock size={12} aria-hidden />业务时区</dt>
              <dd>{timezone}</dd>
            </div>
            <div className="crystal-spec-tile">
              <dt className="flex items-center gap-1.5"><Coins size={12} aria-hidden />结算币种</dt>
              <dd>{currency}</dd>
            </div>
            <div className="crystal-spec-tile">
              <dt className="flex items-center gap-1.5"><Database size={12} aria-hidden />数据来源</dt>
              <dd>MSW 演示数据</dd>
            </div>
          </dl>
        </section>

        {/* Live Workspace Preferences */}
        <section className={panelClass + ' overflow-hidden'}>
          <div className="crystal-card-title">
            <span className="inline-flex items-center gap-2"><Sun size={15} className="text-emphasis" aria-hidden />工作台与外观偏好</span>
            <span className="text-[11px] font-normal text-muted-foreground">即时生效并自动保存</span>
          </div>
          <div className="settings-list">
            <div className="settings-row">
              <div>
                <strong>外观主题</strong>
                <p>在「冰川珠光」浅色与「曜石琉璃」深色玻璃主题间切换</p>
              </div>
              <div className="resource-states shrink-0" role="group" aria-label="外观主题">
                <button type="button" aria-pressed={!dark} onClick={() => { if (dark) onToggleTheme(); }}>
                  <Sun size={13} aria-hidden />浅色
                </button>
                <button type="button" aria-pressed={dark} onClick={() => { if (!dark) onToggleTheme(); }}>
                  <Moon size={13} aria-hidden />深色
                </button>
              </div>
            </div>

            <div className="settings-row">
              <div>
                <strong>左侧导航栏</strong>
                <p>展开完整文字导航，或收起为紧凑图标列释放更多画布空间</p>
              </div>
              <div className="resource-states shrink-0" role="group" aria-label="左侧导航栏">
                <button type="button" aria-pressed={!collapsed} onClick={() => onSetCollapsed(false)}>
                  <PanelLeft size={13} aria-hidden />展开
                </button>
                <button type="button" aria-pressed={collapsed} onClick={() => onSetCollapsed(true)}>
                  紧凑
                </button>
              </div>
            </div>

            <div className="settings-row">
              <div>
                <strong>右侧经营助手</strong>
                <p>桌面端常驻停靠或收起为右下角可拖动 Xury 浮标（Ctrl + J）</p>
              </div>
              <div className="resource-states shrink-0" role="group" aria-label="右侧经营助手">
                <button type="button" aria-pressed={assistantOpen} onClick={() => onSetAssistantOpen(true)}>
                  <PanelRight size={13} aria-hidden />常驻
                </button>
                <button type="button" aria-pressed={!assistantOpen} onClick={() => onSetAssistantOpen(false)}>
                  收起
                </button>
              </div>
            </div>

            <div className="settings-row">
              <div>
                <strong>Xury 互动台词彩蛋</strong>
                <p>点击或拖动 Xury 时弹出随机飘浮气泡（正式汇报时可一键关闭）</p>
              </div>
              <div className="resource-states shrink-0" role="group" aria-label="Xury 互动台词彩蛋">
                <button
                  type="button"
                  aria-pressed={quipsOn}
                  onClick={() => {
                    setQuipsOn(true);
                    setXuryQuipsEnabled(true);
                  }}
                >
                  开启
                </button>
                <button
                  type="button"
                  aria-pressed={!quipsOn}
                  onClick={() => {
                    setQuipsOn(false);
                    setXuryQuipsEnabled(false);
                  }}
                >
                  关闭
                </button>
              </div>
            </div>

            <div className="settings-row">
              <div>
                <strong>重置 Xury 浮标位置</strong>
                <p>如果你曾拖动浮标到角落，可一键恢复到右下角默认位置</p>
              </div>
              <Button type="button" className="shrink-0" onClick={resetLauncher}>
                <RotateCcw size={13} aria-hidden />{launcherReset ? '已复位' : '恢复默认'}
              </Button>
            </div>
          </div>
        </section>

        {/* Admin Quick Links */}
        {isAdmin && <section className={panelClass + ' overflow-hidden'}>
          <div className="crystal-card-title">
            <span className="inline-flex items-center gap-2"><ShieldCheck size={15} className="text-positive" aria-hidden />团队与治理入口</span>
          </div>
          <div className="settings-links-grid">
            <Link className="settings-link-card" to={base + '/settings/members'}>
              <span className="crystal-tile" data-tone="indigo" aria-hidden><Users size={15} /></span>
              <div className="min-w-0 flex-1">
                <strong>成员管理</strong>
                <small>{membersQuery.data ? `${membersQuery.data.total} 位店铺成员` : '管理账号与启停状态'}</small>
              </div>
              <ArrowUpRight size={15} className="shrink-0 text-muted-foreground" aria-hidden />
            </Link>
            <Link className="settings-link-card" to={base + '/settings/roles'}>
              <span className="crystal-tile" data-tone="emerald" aria-hidden><ShieldCheck size={15} /></span>
              <div className="min-w-0 flex-1">
                <strong>角色与权限</strong>
                <small>{rolesQuery.data ? `${rolesQuery.data.total} 套权限模板` : '查看职责与审批隔离'}</small>
              </div>
              <ArrowUpRight size={15} className="shrink-0 text-muted-foreground" aria-hidden />
            </Link>
          </div>
        </section>}
      </div>

      {/* Right Context Column */}
      <aside className="trace-aside" aria-label="会话与快捷键">
        <section className={panelClass + ' overflow-hidden'}>
          <div className="crystal-card-title">
            <span className="inline-flex items-center gap-2"><UserCog size={15} className="text-emphasis" aria-hidden />当前演示身份</span>
          </div>
          <div className="grid gap-3.5 p-4">
            <div className="flex items-center gap-3">
              <span className="settings-user-avatar" aria-hidden>{profile.name.slice(0, 1)}</span>
              <div className="min-w-0">
                <strong className="block truncate text-sm font-semibold text-foreground">{profile.name}</strong>
                <span className="crystal-tag mt-1" data-tone="indigo">{roleNames[effectiveRole]}</span>
              </div>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">{roleSummaries[effectiveRole]}</p>
            <div className="grid gap-2 pt-1">
              <Button variant="accent" className="w-full" asChild>
                <Link to="/login" state={{ from: pathname + search }}>切换演示角色</Link>
              </Button>
              <Button className="w-full" onClick={onSignOut}>
                <LogOut size={14} aria-hidden />退出当前会话
              </Button>
            </div>
          </div>
        </section>

        <section className={panelClass + ' overflow-hidden'}>
          <div className="crystal-card-title">
            <span className="inline-flex items-center gap-2"><Keyboard size={15} className="text-emphasis" aria-hidden />快捷操作</span>
          </div>
          <dl className="grid gap-2.5 p-4 text-xs">
            <div className="settings-shortcut">
              <dt>全局搜索页面与记录</dt>
              <dd><kbd>Ctrl</kbd><span>+</span><kbd>K</kbd></dd>
            </div>
            <div className="settings-shortcut">
              <dt>展开 / 收起经营助手</dt>
              <dd><kbd>Ctrl</kbd><span>+</span><kbd>J</kbd></dd>
            </div>
            <div className="settings-shortcut">
              <dt>关闭弹窗或下拉浮层</dt>
              <dd><kbd>Esc</kbd></dd>
            </div>
          </dl>
        </section>
      </aside>
    </div>
  </>;
}
