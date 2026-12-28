import { lazy, Suspense, useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Brand } from '../design/brand';
import { Button } from '../design/ui/button';
import { roleNames, type DemoRole } from '../api/commerce';
import { api, authenticate, session, id, yuan, type Session, type Row, type Page } from './api';
import { readSessionStorage, writeSessionStorage } from '../lib/storage';
import { Editor, ErrorText, input } from './Editor';
import {
  actions,
  columns,
  create,
  display,
  groups,
  labels,
  title,
  visible,
  type Action,
} from './resources';

const panel = 'rounded-xl border border-border bg-card p-5 shadow-xs';
export function Live() {
  const cache = useQueryClient();
  const auth = useQuery({ queryKey: ['auth'], queryFn: session, staleTime: Infinity });
  const login = useMutation({
    mutationFn: (form: FormData | undefined) => authenticate(form),
    onSuccess: (token) => {
      cache.clear();
      cache.setQueryData(['auth'], token);
    },
  });
  useEffect(() => {
    function expire() {
      cache.clear();
      cache.setQueryData(['auth'], { user: '', csrf: '' });
    }
    window.addEventListener('xury:expired', expire);
    return () => window.removeEventListener('xury:expired', expire);
  }, [cache]);
  if (auth.isPending) return <main className="p-8">正在连接服务…</main>;
  if (!auth.data?.user)
    return (
      <main className="mx-auto max-w-md px-5 py-[12vh]">
        <Brand />
        <form
          className={panel + ' mt-8 grid gap-5 text-sm'}
          onSubmit={(e) => {
            e.preventDefault();
            login.mutate(new FormData(e.currentTarget));
          }}
        >
          <h1 className="text-xl font-semibold">登录运营工作台</h1>
          <label>
            账号
            <input className={input} name="username" autoComplete="username" required />
          </label>
          <label>
            密码
            <input
              className={input}
              name="password"
              autoComplete="current-password"
              type="password"
              required
            />
          </label>
          <ErrorText error={auth.error ?? login.error} />
          <Button variant="primary" disabled={login.isPending}>
            登录
          </Button>
        </form>
      </main>
    );
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="flex flex-wrap items-center gap-4 border-b border-border bg-card px-6 py-3 text-sm">
        <Brand />
        <span className="ml-auto text-muted-foreground">联调环境 · {auth.data.user}</span>
        <Button disabled={login.isPending} onClick={() => login.mutate(undefined)}>
          退出
        </Button>
      </header>
      <ErrorText error={login.error} />
      <Directory key={auth.data.user} token={auth.data} />
    </div>
  );
}
function Directory({ token }: { token: Session }) {
  const data = useQuery({
    queryKey: ['directory', token.user],
    queryFn: async ({ signal }) => {
      const [shops, tenants] = await Promise.all(
        ['shops', 'platform/tenants'].map((p) => api<Row[]>(p, { signal })),
      );
      return [...shops, ...tenants.map<Row>((t) => ({ ...t, role: 'platform' }))];
    },
  });
  const storage = 'xury.shop.' + token.user;
  const [selected, set] = useState(() => readSessionStorage(storage));
  if (data.isPending) return <p className="p-8">读取店铺中…</p>;
  if (data.isError) return <ErrorText error={data.error} />;
  const shop = data.data.find((r) => r.id === selected) ?? data.data[0];
  if (!shop) return <p className="p-8">暂无授权店铺，请联系店长。</p>;
  const platform = shop.role === 'platform';
  return (
    <div className="mx-auto max-w-[1600px] p-4 lg:p-7">
      <div className="mb-5 flex items-center gap-3 text-sm">
        <select
          aria-label={platform ? '当前租户' : '当前店铺'}
          className={input + ' max-w-xs'}
          value={shop.id}
          onChange={(e) => {
            set(e.target.value);
            writeSessionStorage(storage, e.target.value);
          }}
        >
          {data.data.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
        <span>{roleNames[shop.role as DemoRole]}</span>
      </div>
      {platform ? (
        <Platform key={shop.id} tenant={shop} token={token} />
      ) : (
        <Workspace key={shop.id} token={token} shop={shop} />
      )}
    </div>
  );
}
function Platform({ tenant, token }: { tenant: Row; token: Session }) {
  const base = 'platform/tenants/' + id(tenant.id) + '/';
  const list = useQuery({ queryKey: [base, 'shops'], queryFn: () => api<Row[]>(base + 'shops') });
  const [open, set] = useState(false);
  return (
    <section className={panel}>
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">平台店铺</h1>
        <Button variant="primary" onClick={() => set(true)}>
          开设店铺
        </Button>
      </div>
      <ErrorText error={list.error} />
      {list.data?.map((r) => (
        <div className="mt-4 flex flex-wrap gap-6 border-t border-border pt-4 text-sm" key={r.id}>
          <strong>{r.name}</strong>
          <span>{r.code}</span>
          <span>{r.timezone}</span>
          <span>{r.currency}</span>
        </div>
      ))}
      {open && (
        <Editor
          base={base}
          csrf={token.csrf}
          close={() => set(false)}
          action={{
            label: '开设店铺',
            path: 'shops',
            fields: [
              ['name', '店铺名称'],
              ['code', '店铺编码'],
              ['initialAdminUserId', '首任店长', '@members'],
            ],
          }}
        />
      )}
    </section>
  );
}
function Workspace({ token, shop }: { token: Session; shop: Row }) {
  const base = 'shops/' + id(shop.id) + '/';
  const menus = groups
    .map(([label, ...items]) => ({ label, items: items.filter((k) => visible(shop.role, k)) }))
    .filter((g) => g.items.length);
  const [key, set] = useState(menus[0].items[0]);
  const current = visible(shop.role, key) ? key : menus[0].items[0];
  return (
    <div className="grid gap-6 md:grid-cols-[180px_minmax(0,1fr)]">
      <nav aria-label="店铺功能" className="flex gap-1 overflow-auto md:block">
        {menus.map((g) => (
          <div className="flex md:mb-4 md:block" key={g.label}>
            <h2 className="hidden px-3 py-1 text-xs text-muted-foreground md:block">{g.label}</h2>
            {g.items.map((k) => (
              <Button
                key={k}
                aria-current={k === current ? 'page' : undefined}
                variant={k === current ? 'primary' : 'ghost'}
                className="w-full justify-start whitespace-nowrap"
                onClick={() => set(k)}
              >
                {title(k)}
              </Button>
            ))}
          </div>
        ))}
      </nav>
      <main className="min-w-0">
        <Resource key={current} name={current} shop={shop} token={token} base={base} />
      </main>
    </div>
  );
}
function Resource({
  base,
  shop,
  token,
  name,
}: {
  base: string;
  shop: Row;
  token: Session;
  name: string;
}) {
  const [page, move] = useState(1),
    [action, edit] = useState<Action>(),
    [detail, show] = useState<string>();
  const [period, range] = useState('week'),
    [day, date] = useState('');
  const sales = name === 'overview',
    ads = name === 'metrics/ads',
    risk = name === 'metrics/inventory-risk';
  const url =
    sales || ads
      ? (sales ? 'metrics/sales' : name) + '?window=' + period + (day ? '&asOf=' + day : '')
      : risk
        ? name + '?leadDays=7&safetyDays=2'
        : name + '?page=' + page;
  const q = useQuery({
    queryKey: [base, url],
    queryFn: ({ signal }) => api<Page | Row[] | Row>(base + url, { signal }),
    staleTime: 0,
  });
  const add = create(name, shop.role);
  const list = q.data as Page | undefined;
  const rows = Array.isArray(q.data) ? q.data : (list?.items ?? []);
  const keys = (columns[name] ?? 'id').split(' ').filter((k) => rows.some((r) => k in r));
  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-xl font-semibold">{title(name)}</h1>
        {(sales || ads) && (
          <>
            <select
              aria-label="统计区间"
              className={input + ' max-w-28'}
              value={period}
              onChange={(e) => range(e.target.value)}
            >
              <option value="week">近 7 天</option>
              <option value="fortnight">近 14 天</option>
            </select>
            <input
              aria-label="截至日期"
              type="date"
              className={input + ' max-w-40'}
              value={day}
              onChange={(e) => date(e.target.value)}
            />
          </>
        )}
        <Button onClick={() => q.refetch()}>刷新</Button>
        {name === 'imports' && add && (
          <Button
            onClick={() =>
              edit({ label: '批量导入', path: 'imports', fields: [['csv', 'CSV 内容', 'csv']] })
            }
          >
            批量导入
          </Button>
        )}
        {add && (
          <Button variant="primary" onClick={() => edit(add)}>
            新增
          </Button>
        )}
      </div>
      {q.isPending ? (
        <p>加载中…</p>
      ) : q.isError ? (
        <ErrorText error={q.error} />
      ) : sales ? (
        <Overview data={q.data as Row} />
      ) : ads ? (
        <Facts record={q.data as Row} />
      ) : (
        <>
          {risk && <p className="mb-3 text-sm">按 7 天提前期和 2 天安全期估算</p>}
          <div className={panel + ' overflow-x-auto'}>
            {!rows.length ? (
              <p className="py-12 text-center text-sm text-muted-foreground">暂无记录</p>
            ) : (
              <table className="w-full whitespace-nowrap text-left text-sm">
                <thead>
                  <tr>
                    {keys.map((k) => (
                      <th className="p-2 text-muted-foreground" key={k}>
                        {labels[k]}
                      </th>
                    ))}
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id ?? r.skuId} className="border-t border-border">
                      {keys.map((k) => (
                        <td key={k} title={display(k, r[k])} className="max-w-48 truncate p-2">
                          {display(k, r[k])}
                        </td>
                      ))}
                      <td className="flex gap-1 py-2">
                        <Button variant="ghost" onClick={() => show(risk ? r.skuId : r.id)}>
                          详情
                        </Button>
                        {actions(name, r, shop, token.user).map((a) => (
                          <Button key={a.label} onClick={() => edit(a)}>
                            {a.label}
                          </Button>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          {!risk && (
            <div className="mt-4 flex items-center justify-end gap-3 text-sm">
              共 {list?.total} 条 · 第 {page} 页
              <Button disabled={page === 1} onClick={() => move(page - 1)}>
                上一页
              </Button>
              <Button disabled={page * 20 >= (list?.total ?? 0)} onClick={() => move(page + 1)}>
                下一页
              </Button>
            </div>
          )}
        </>
      )}
      {action && <Editor action={action} base={base} csrf={token.csrf} close={() => edit(undefined)} />}
      {detail && (
        <Detail
          path={base + name + '/' + id(detail)}
          inline={risk ? rows.find((r) => r.skuId === detail) : undefined}
          prices={name === 'skus'}
          close={() => show(undefined)}
        />
      )}
    </>
  );
}
function Detail({
  path,
  inline,
  prices,
  close,
}: {
  path: string;
  inline?: Row;
  prices: boolean;
  close: () => void;
}) {
  const q = useQuery({
    queryKey: ['detail', path],
    queryFn: async () => {
      const record = inline ?? (await api<Row>(path));
      return prices ? { ...record, 价格历史: (await api<Page>(path + '/prices')).items } : record;
    },
    gcTime: 0,
  });
  return (
    <dialog
      ref={(node) => {
        if (node && !node.open) node.showModal();
      }}
      onCancel={close}
      className={
        panel +
        ' fixed inset-0 z-40 m-auto max-h-[80vh] w-[min(94vw,680px)] overflow-auto text-foreground [box-shadow:0_0_0_100vmax_#11182755]'
      }
    >
      <Button onClick={close}>关闭</Button>
      <ErrorText error={q.error} />
      {q.data && <Facts record={q.data} />}
    </dialog>
  );
}
function Facts({ record }: { record: Row }) {
  return (
    <dl className={panel + ' grid grid-cols-[auto_1fr] gap-3 text-sm'}>
      {Object.entries(record).map(([k, v]) => (
        <div className="contents" key={k}>
          <dt className="text-muted-foreground">{labels[k] ?? k}</dt>
          <dd className="min-w-0 break-all">
            {Array.isArray(v) ? v.map((r, i) => <Facts record={r} key={i} />) : display(k, v)}
          </dd>
        </div>
      ))}
    </dl>
  );
}
const Trend = lazy(() => import('../features/sales-trend'));

function Overview({ data }: { data: Row }) {
  const [selected, select] = useState<'revenue' | 'gmv' | 'profit'>('revenue');
  const metric = selected === 'profit' && data.integrity !== 'COMPLETE' ? 'revenue' : selected;
  const half = Math.floor(data.daily.length / 2);
  function focusDay(date: string) {
    document.getElementById('sales-' + date)?.focus();
  }
  return (
    <>
      <p className="mb-4 text-sm text-muted-foreground">
        {data.timezone} · 截至 {data.asOf} · 待支付 {data.operations.pending} 单{' '}
        {data.integrity === 'MISSING_COST'
          ? ' · 缺少成本，部分利润不可计算'
          : data.integrity === 'RESTRICTED'
            ? ' · 财务数据受限'
            : ''}
      </p>
      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {['gmv', 'revenue', 'spend', 'profit'].map((k) => (
          <section className={panel} key={k}>
            <h2 className="text-sm text-muted-foreground">{labels[k]}</h2>
            <strong className="my-2 block text-2xl tabular-nums">{yuan(data.current[k])}</strong>
            <small>上期 {yuan(data.previous[k])}</small>
          </section>
        ))}
      </div>
      <section aria-label="销售趋势" className={panel + ' mb-5'}>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-auto font-semibold">销售趋势</h2>
          {(['revenue', 'gmv', 'profit'] as const).map((key) => (
            <Button
              key={key}
              aria-pressed={metric === key}
              variant={metric === key ? 'primary' : 'ghost'}
              disabled={key === 'profit' && data.integrity !== 'COMPLETE'}
              onClick={() => select(key)}
            >
              {labels[key]}
            </Button>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">实线为本期，虚线为上期 · 点击数据点查看明细</p>
        <div className="relative h-64">
          <Suspense fallback={<p>加载趋势图…</p>}>
            <Trend
              current={data.daily.slice(half)}
              previous={data.daily.slice(0, half)}
              metric={{
                id: metric,
                label: labels[metric],
                unit: 'CNY',
                current: data.current[metric],
                previous: data.previous[metric],
              }}
              dark={document.documentElement.classList.contains('dark')}
              onDay={focusDay}
            />
          </Suspense>
        </div>
      </section>
      <div className={panel + ' overflow-auto'}>
        <table className="w-full whitespace-nowrap text-right text-sm tabular-nums">
          <thead>
            <tr>
              {['date', 'gmv', 'revenue', 'cost', 'expense', 'spend', 'profit'].map((k) => (
                <th className="p-2" key={k}>
                  {labels[k]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...data.daily].reverse().map((r) => (
              <tr
                id={'sales-' + r.date}
                tabIndex={-1}
                className="border-t border-border focus:bg-muted"
                key={r.date}
              >
                <td className="p-2">{r.date}</td>
                {['gmv', 'revenue', 'cost', 'expense', 'spend', 'profit'].map((k) => (
                  <td key={k} className="p-2">
                    {r[k] ?? '—'}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
