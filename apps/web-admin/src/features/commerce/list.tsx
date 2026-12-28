import { Input } from '../../design/ui/input';
import { Pagination } from '../../design/ui/pagination';
import { Checkbox } from '../../design/ui/checkbox';
import { Picker, choices } from '../../design/ui/select';
import {ProductIcon, ProductPreview} from './product-preview';
import {useQuery} from '@tanstack/react-query';
import {
  Activity, ArrowLeftRight, Bell, Boxes, CheckSquare, ChevronRight, Database,
  Download, FolderTree, Layers, Megaphone, Package, Plus, ReceiptText, RotateCcw,
  Search, ShieldCheck, ShoppingBag, Sparkles, Tag, Users, Wrench,
} from 'lucide-react';
import {type ReactNode, useEffect, useState} from 'react';
import {Link, useLocation, useSearchParams} from 'react-router-dom';
import {getJson} from '../../api/client';
import {canRead, canWrite, money, type BusinessRecord, type ListPage, type Resource} from '../../api/commerce';
import {Button} from '../../design/ui/button';
import {PageHeading, PageState, panelClass, Status, statusTone} from '../../design/module-ui';
import {modules} from '../business-config';

import {apiPath, pagePath, itemPath, businessQuery, roleLabel, type Props} from './records';
import {exportCsv} from './csv';
import {readLocalStorage, writeLocalStorage} from '../../lib/storage';

type ModuleMeta = { icon: ReactNode; subtitle: string; tone: string };
export const moduleMeta: Record<Resource, ModuleMeta> = {
  products: { icon: <Package size={18}/>, subtitle: '管理在售商品目录、分类归属与参考定价', tone: 'indigo' },
  skus: { icon: <Layers size={18}/>, subtitle: '维护商品规格编码、单价与启停状态', tone: 'indigo' },
  categories: { icon: <FolderTree size={18}/>, subtitle: '组织商品层级结构与分类说明', tone: 'sky' },
  orders: { icon: <ShoppingBag size={18}/>, subtitle: '追踪订单支付、履约进度与售后退款状态', tone: 'indigo' },
  refunds: { icon: <RotateCcw size={18}/>, subtitle: '核验部分或全额退款记录及入库状态', tone: 'rose' },
  inventory: { icon: <Boxes size={18}/>, subtitle: '实时监控分仓现货、预占锁定与可售健康度', tone: 'sky' },
  ledger: { icon: <ArrowLeftRight size={18}/>, subtitle: '逐笔追溯销售扣减、取消释放与验收补录流水', tone: 'sky' },
  'purchase-tasks': { icon: <Boxes size={18}/>, subtitle: '跟进已批准补货提案的采购与入库进度', tone: 'amber' },
  promotions: { icon: <Tag size={18}/>, subtitle: '配置活动周期、折扣承担方与费用快照', tone: 'amber' },
  ads: { icon: <Megaphone size={18}/>, subtitle: '管理推广计划预算、消耗及归因 ROAS 表现', tone: 'indigo' },
  'ad-days': { icon: <Activity size={18}/>, subtitle: '按日核对广告消耗、点击、转化与归因收入', tone: 'sky' },
  customers: { icon: <Users size={18}/>, subtitle: '洞察活跃客户资产、复购订单与累计贡献', tone: 'emerald' },
  imports: { icon: <Database size={18}/>, subtitle: '批量校验并导入经营库存与基础数据批次', tone: 'sky' },
  members: { icon: <Users size={18}/>, subtitle: '配置店铺协作成员账号、角色与启用状态', tone: 'indigo' },
  roles: { icon: <ShieldCheck size={18}/>, subtitle: '查看各业务角色的读写范围与审批隔离规则', tone: 'emerald' },
  audit: { icon: <ShieldCheck size={18}/>, subtitle: '留痕记录关键操作者、变更对象与执行时间', tone: 'slate' },
  evaluations: { icon: <Sparkles size={18}/>, subtitle: '汇总经营分析与数据质量自动校验摘要', tone: 'indigo' },
  inspections: { icon: <Wrench size={18}/>, subtitle: '维护定时风险巡检规则、阈值与执行结果', tone: 'amber' },
  notices: { icon: <Bell size={18}/>, subtitle: '集中处理库存预警、巡检报告与系统通知', tone: 'amber' },
  approvals: { icon: <CheckSquare size={18}/>, subtitle: '审核预算与补货提案，遵循提审分离原则', tone: 'indigo' },
  receipts: { icon: <ReceiptText size={18}/>, subtitle: '查验已执行提案的操作编号与模拟回执', tone: 'emerald' },
};

const CODE_KEYS = new Set(['id', 'skuId', 'code', 'orderId', 'inventoryId', 'targetId', 'approvalId']);
const TAG_KEYS = new Set(['warehouse', 'categoryName', 'funding', 'role']);
const RIGHT_KEYS = new Set(['onHand', 'reserved', 'available', 'quantity', 'orders', 'rows', 'clicks', 'conversions', 'threshold', 'roas', 'delta']);

function isNumericCol(key: string, format?: 'money' | 'status') {
  return format === 'money' || RIGHT_KEYS.has(key);
}

function stockTone(record: BusinessRecord): 'positive' | 'warning' | 'negative' {
  const status = String(record.status ?? '');
  if (/风险/.test(status)) return 'negative';
  const onHand = Math.max(1, Number(record.onHand ?? 0));
  const avail = Number(record.available ?? 0);
  const ratio = avail / onHand;
  if (ratio < 0.45 || avail <= 10) return 'warning';
  return 'positive';
}

function EntityTile({ resource, name }: { resource: Resource; name: string }) {
  if (resource === 'products') return <ProductIcon name={name} />;
  if (resource === 'inventory' || resource === 'skus' || resource === 'categories' || resource === 'purchase-tasks') {
    return <ProductIcon name={name} />;
  }
  const initial = name.replace(/^[^\u4e00-\u9fa5A-Za-z0-9]+/, '').slice(0, 1).toUpperCase() || 'X';
  const tone = resource === 'customers' || resource === 'members' ? 'emerald'
    : resource === 'refunds' ? 'rose'
    : resource === 'ads' || resource === 'promotions' ? 'amber'
    : resource === 'notices' || resource === 'inspections' ? 'sky'
    : moduleMeta[resource]?.tone ?? 'indigo';
  return <span className="crystal-tile" data-tone={tone} aria-hidden>{initial}</span>;
}

export function valueCell(record:BusinessRecord, key:string, format?:'money'|'status', resource?:Resource) {
  const value = record[key];
  if (value === undefined || value === '') return <span className="crystal-num-muted">—</span>;
  if (format === 'money') return <strong className="crystal-num-strong">{money(value)}</strong>;
  if (format === 'status') return <Status value={String(value)} />;
  if (key === 'role') return <span className="crystal-tag" data-tone="indigo">{roleLabel(value)}</span>;
  if (CODE_KEYS.has(key)) return <span className="crystal-code">{String(value)}</span>;
  if (key === 'warehouse') {
    const label = String(value);
    return <span className="crystal-tag" data-tone={label.includes('南') ? 'sky' : 'indigo'}>{label}</span>;
  }
  if (TAG_KEYS.has(key)) return <span className="crystal-tag">{String(value)}</span>;
  if (resource === 'inventory' && key === 'available') {
    const onHand = Math.max(1, Number(record.onHand ?? value));
    const avail = Number(value);
    const pct = Math.max(4, Math.min(100, Math.round((avail / onHand) * 100)));
    const tone = stockTone(record);
    return <span className="crystal-stock" data-tone={tone}>
      <span className="crystal-stock-track" aria-hidden>
        <span className="crystal-stock-fill" style={{ width: `${pct}%` }} />
      </span>
      <strong>{avail}</strong>
    </span>;
  }
  if (resource === 'inventory' && key === 'reserved') {
    const num = Number(value);
    return num > 0 ? <span className="crystal-num-badge">{num}</span> : <span className="crystal-num-muted">{num}</span>;
  }
  if (resource === 'inventory' && key === 'onHand') {
    return <span className="crystal-num-muted">{String(value)}</span>;
  }
  if (key === 'delta') {
    const num = Number(value);
    if (!Number.isNaN(num) && num !== 0) {
      return <span className="crystal-delta" data-tone={num > 0 ? 'positive' : 'negative'}>{num > 0 ? `+${num}` : num}</span>;
    }
  }
  if (key === 'roas') {
    return <strong className="crystal-num-strong">{String(value)}</strong>;
  }
  return String(value);
}

type SummaryItem = { label: string; value: string; note: string; tone?: 'default' | 'positive' | 'negative' | 'warning' };
function buildSummary(resource: Resource, rows: BusinessRecord[], total: number): SummaryItem[] {
  const countRisk = rows.filter(r => /风险|失败|拒绝|过期/.test(String(r.status ?? ''))).length;
  const countPending = rows.filter(r => /^待|未读/.test(String(r.status ?? ''))).length;
  const countHealthy = rows.filter(r => /正常|在售|启用|已完成|已入库|已履约|已通过|投放中|已读/.test(String(r.status ?? ''))).length;
  const sum = (k: string) => rows.reduce((acc, r) => acc + (Number(r[k]) || 0), 0);

  if (resource === 'inventory') {
    const avail = sum('available');
    const reserved = sum('reserved');
    return [
      { label: '库存记录总数', value: String(total), note: `当前页 ${rows.length} 条记录` },
      { label: '本页缺货风险', value: `${countRisk} 项`, note: countRisk ? '建议尽快核查补货' : '本页暂无缺货风险', tone: countRisk ? 'negative' : 'positive' },
      { label: '本页可售合计', value: `${avail.toLocaleString()} 件`, note: `现货总计 ${sum('onHand').toLocaleString()} 件`, tone: 'positive' },
      { label: '本页预占锁定', value: `${reserved.toLocaleString()} 件`, note: reserved ? '待履约订单占用中' : '当前无预占库存', tone: reserved ? 'warning' : 'default' },
    ];
  }
  if (resource === 'orders') {
    return [
      { label: '订单总数', value: String(total), note: `当前页 ${rows.length} 笔订单` },
      { label: '本页应付金额', value: money(sum('amount')), note: '含本页全部状态订单' },
      { label: '本页待支付', value: `${rows.filter(r => r.status === '待支付').length} 笔`, note: '待客户确认支付', tone: rows.some(r => r.status === '待支付') ? 'warning' : 'default' },
      { label: '本页已履约', value: `${rows.filter(r => r.status === '已履约').length} 笔`, note: '已完成发货闭环', tone: 'positive' },
    ];
  }
  if (resource === 'products') {
    const avg = rows.length ? Math.round(sum('price') / rows.length) : 0;
    return [
      { label: '商品总数', value: String(total), note: `当前页 ${rows.length} 款商品` },
      { label: '本页在售商品', value: `${rows.filter(r => r.status === '在售').length} 款`, note: '可直接关联下单', tone: 'positive' },
      { label: '本页平均售价', value: money(avg), note: '按参考售价计算' },
      { label: '本页停售 / 草稿', value: `${rows.filter(r => r.status !== '在售').length} 款`, note: '需核对上架状态', tone: rows.some(r => r.status !== '在售') ? 'warning' : 'default' },
    ];
  }
  if (resource === 'customers') {
    return [
      { label: '客户总数', value: String(total), note: `当前页 ${rows.length} 位客户` },
      { label: '本页消费总额', value: money(sum('amount')), note: '累计有效消费快照' },
      { label: '本页有效订单', value: `${sum('orders')} 笔`, note: '当前页客户合计单量' },
      { label: '本页活跃占比', value: rows.length ? `${Math.round((countHealthy / rows.length) * 100)}%` : '—', note: `${countHealthy} 位状态正常`, tone: 'positive' },
    ];
  }
  if (resource === 'ads') {
    return [
      { label: '广告计划总数', value: String(total), note: `当前页 ${rows.length} 条计划` },
      { label: '本页消耗合计', value: money(sum('spend')), note: '计划累计模拟消耗' },
      { label: '本页归因收入', value: money(sum('revenue')), note: '计划累计归因口径', tone: 'positive' },
      { label: '本页投放中', value: `${countHealthy} 条`, note: '暂停项可在详情恢复', tone: countHealthy ? 'positive' : 'default' },
    ];
  }
  if (resource === 'approvals') {
    return [
      { label: '提案总数', value: String(total), note: `当前页 ${rows.length} 条提案` },
      { label: '本页待审批', value: `${rows.filter(r => r.status === '待审批').length} 条`, note: '提审角色须相互隔离', tone: rows.some(r => r.status === '待审批') ? 'warning' : 'default' },
      { label: '本页已批准', value: `${rows.filter(r => r.status === '已批准').length} 条`, note: '等待执行生成回执', tone: 'positive' },
      { label: '本页风险 / 过期', value: `${countRisk} 条`, note: '已过期保持只读状态', tone: countRisk ? 'negative' : 'default' },
    ];
  }
  if (resource === 'refunds') {
    return [
      { label: '退款总数', value: String(total), note: `当前页 ${rows.length} 条记录` },
      { label: '本页退款金额', value: money(sum('amount')), note: '按当前页记录汇总' },
      { label: '本页待验收', value: `${countPending} 条`, note: '验收后回滚可售库存', tone: countPending ? 'warning' : 'default' },
      { label: '本页已完成', value: `${countHealthy} 条`, note: '已入库并完成结算', tone: 'positive' },
    ];
  }
  return [
    { label: '记录总数', value: String(total), note: `当前页展示 ${rows.length} 条` },
    { label: '本页正常 / 完成', value: `${countHealthy} 条`, note: '状态处于健康区间', tone: countHealthy ? 'positive' : 'default' },
    ...(countPending > 0 ? [{ label: '本页待处理', value: `${countPending} 条`, note: '请进入详情推进流程', tone: 'warning' as const }] : []),
    ...(countRisk > 0 ? [{ label: '本页异常 / 风险', value: `${countRisk} 条`, note: '需优先关注核查', tone: 'negative' as const }] : []),
  ];
}

export function BusinessList({ shopId, profile, resource, fixed, embedded = false, title, accessory }: Props & { fixed?:Record<string,string>; embedded?:boolean; title?:string; accessory?:ReactNode }) {
  const config = modules[resource];
  const meta = moduleMeta[resource];
  const [params,setParams] = useSearchParams();
  const location=useLocation();
  const prefix = embedded ? resource+'-' : '';
  const rawPage=Number(params.get(prefix+'page'));
  const page=Number.isSafeInteger(rawPage)&&rawPage>0?rawPage:1;
  const q = params.get(prefix+'q') ?? '';
  const status = fixed?.status ?? params.get(prefix+'status') ?? '';
  const warehouse = params.get(prefix+'warehouse') ?? '';
  const [draft,setDraft] = useState(q);
  useEffect(() => setDraft(q),[q]);
  const queryString = new URLSearchParams({ ...fixed, page:String(page), pageSize:'8', q, status, warehouse }).toString();
  const allowed = canRead(profile.role,resource);
  const query = useQuery({ queryKey:[...businessQuery(shopId,resource),queryString],enabled:allowed,
    queryFn:({signal}) => getJson<ListPage>(apiPath(shopId,resource)+'?'+queryString,signal) });
  const base = pagePath(shopId,resource);
  function change(values:Record<string,string>) {
    const next = new URLSearchParams(params);
    for (const [key,value] of Object.entries(values)) value ? next.set(prefix+key,value) : next.delete(prefix+key);
    setParams(next);
  }
  const heading = title ?? config.title;
  const selectable=resource==='products'&&!embedded;
  const [selection,setSelection]=useState<string[]>([]);
  const [density,setDensity]=useState<'comfortable'|'compact'>(()=>readLocalStorage('xury-table-density')==='compact'?'compact':'comfortable');
  useEffect(()=>setSelection([]),[page,q,status,warehouse]);
  const rows=query.data?.items??[];
  const selected=selection.filter(id=>rows.some(row=>row.id===id));
  const exporting=selected.length?rows.filter(row=>selected.includes(row.id)):rows;
  const shortcut = !embedded && !fixed?.status && ['orders','inventory','approvals','products'].includes(resource);
  const summary = !embedded && query.data && rows.length > 0 ? buildSummary(resource, rows, query.data.total) : [];
  const hasFilters = Boolean(q || warehouse || (status && !fixed?.status));

  if (!allowed) return <><PageHeading title={heading} icon={meta?.icon} description={meta?.subtitle}/><PageState kind="error" message="当前角色无权访问此模块。"/></>;
  return <div className={embedded?'mt-4':''}>
    {!embedded && <PageHeading title={heading} icon={meta?.icon} description={meta?.subtitle}>
      {accessory}
      {config.create && canWrite(profile.role,resource) && <Button asChild variant="accent"><Link to={base+'/new'}><Plus size={15} aria-hidden/>新建{config.singular}</Link></Button>}
    </PageHeading>}
    {summary.length > 0 && <div className="crystal-summary-strip" aria-label="当前筛选概览">
      {summary.map(item => <div key={item.label} className="crystal-summary-card" data-tone={item.tone ?? 'default'}>
        <span className="crystal-summary-label"><i className="crystal-summary-dot" aria-hidden />{item.label}</span>
        <strong className="crystal-summary-value">{item.value}</strong>
        <small className="crystal-summary-note">{item.note}</small>
      </div>)}
    </div>}
    <section className={panelClass+' resource-panel'}>
      {embedded && <h2 className="crystal-card-title">{heading}</h2>}
      <div className="crystal-toolbar">
        {shortcut&&config.filters&&<div className="resource-states" role="group" aria-label="快捷筛选">
          {['',...config.filters].map(value=><button type="button" aria-pressed={status===value}
            key={value} onClick={()=>change({status:value,page:''})}>
            {value && <i className="state-dot" data-tone={statusTone(value)} aria-hidden />}
            {value||'全部'}
          </button>)}
        </div>}
        <form className="ui-filter flex flex-wrap items-center gap-2" onSubmit={event => {event.preventDefault();change({q:draft.trim(),page:''});}}>
          <label className="ui-search-wrap">
            <span className="sr-only">搜索{heading}</span><Search size={14} aria-hidden/>
            <Input type="search" className="w-56 max-w-full rounded-full" placeholder={resource==='orders'?'搜索订单号或商品':'搜索名称或编号'} value={draft} onChange={event=>setDraft(event.target.value)}/>
          </label>
          <Button type="submit">查询</Button>
          {!!config.filters && !shortcut && !fixed?.status && <Picker label="按状态筛选" variant="status"
            value={status} onChange={value=>change({status:value,page:''})}
            options={[{value:'',label:'全部状态'},...choices(config.filters)]}/>}
          {resource==='inventory' && <Picker label="按仓库筛选" variant="compact" value={warehouse}
            onChange={value=>change({warehouse:value,page:''})} options={[{value:'',label:'全部仓库'},...choices(['华南仓','华东仓'])]}/>}
          {hasFilters && <Button type="button" variant="ghost" onClick={()=>change({q:'',status:'',warehouse:'',page:''})}>清除筛选</Button>}
          {!!query.data?.items.length && <Button type="button" onClick={() => exportCsv(heading, [config.columns.map(column=>column[1]),...exporting.map(record=>config.columns.map(column=>record[column[0]] ?? ''))])}><Download size={14} aria-hidden/>{selected.length?'导出所选 '+selected.length+' 项':'导出当前页'}</Button>}
          {!embedded && !!query.data?.items.length && <div className="resource-states ml-auto" role="group" aria-label="表格密度">
            <button type="button" aria-pressed={density==='comfortable'} onClick={()=>{setDensity('comfortable');writeLocalStorage('xury-table-density','comfortable');}}>舒适</button>
            <button type="button" aria-pressed={density==='compact'} onClick={()=>{setDensity('compact');writeLocalStorage('xury-table-density','compact');}}>紧凑</button>
          </div>}
        </form>
      </div>
      {query.isPending && <PageState bare kind="loading" message="正在加载记录…"/>}
      {query.isError && <PageState bare kind="error" message={query.error.message} retry={()=>void query.refetch()}/>}
      {query.data?.items.length === 0 && <PageState bare kind="empty" message={q||warehouse||status?'当前筛选没有结果。':'暂无记录。'}/>}
      {!!query.data?.items.length && <div className="overflow-x-auto">
        <table className="crystal-table" data-density={density}>
          <thead><tr>
            {selectable&&<th className="w-10 pl-4"><Checkbox mixed={selected.length>0&&selected.length<rows.length} aria-label="全选当前页" checked={selected.length===rows.length}
              onChange={e=>setSelection(e.target.checked?rows.map(item=>item.id):[])}/></th>}
            {config.columns.map(([key,label,format])=><th key={key} scope="col" className={isNumericCol(key,format)?'text-right':''}>{label}</th>)}
            {selectable&&<th className="w-16 text-center">预览</th>}
          </tr></thead>
          <tbody>{query.data.items.map(record=><tr key={record.id}>
            {selectable&&<td className="pl-4"><Checkbox checked={selected.includes(record.id)} aria-label={'选择 '+record.name}
              onChange={e=>setSelection(e.target.checked?[...selected,record.id]:selected.filter(id=>id!==record.id))}/></td>}
            {config.columns.map(([key,,format],index)=><td key={key} className={isNumericCol(key,format)?'text-right':''}>
              {index===0 && config.detail ? (
                <Link className="crystal-entity-link" to={itemPath(shopId,resource,record.id)} state={{ from:location.pathname+location.search }}>
                  {!CODE_KEYS.has(key) && <EntityTile resource={resource} name={String(record[key] ?? '')} />}
                  <span>{valueCell(record,key,format,resource)}</span>
                  <ChevronRight size={14} className="crystal-row-arrow" aria-hidden />
                </Link>
              ) : valueCell(record,key,format,resource)}
            </td>)}
            {selectable&&<td className="text-center"><ProductPreview record={record} href={itemPath(shopId,resource,record.id)} from={location.pathname+location.search}/></td>}
          </tr>)}</tbody>
        </table>
      </div>}
      {query.data && <Pagination page={page} pageSize={query.data.pageSize} total={query.data.total}
        onChange={value=>change({page:String(value)})}/>}
    </section>
  </div>;
}
