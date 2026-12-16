import { useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '../design/ui/button';
import { api, command, type Page, type Row } from './api';
import { payload, type Action, type Field } from './resources';

export const input = 'w-full rounded-md border border-border bg-card px-3 py-2 text-sm';
export function ErrorText({ error }: { error: Error | null }) {
  return error ? (
    <p role="alert" className="my-3 text-sm text-negative">
      {error.message}
    </p>
  ) : null;
}
function Lookup({ base, field, initial }: { base: string; field: Field; initial?: string }) {
  const [name, label, type, optional] = field;
  const key = String(type).slice(1);
  const [page, setPage] = useState(1);
  const results = useQuery({
    queryKey: [base, key, page],
    queryFn: ({ signal }) => api<Page | Row[]>(base + key + '?pageSize=100&page=' + page, { signal }),
  });
  const data = results.data;
  const rows = Array.isArray(data) ? data : (data?.items ?? []);
  const missing = initial && !rows.some((r) => r.id === initial);
  return (
    <div>
      <label>
        {label}
        {results.isSuccess ? (
          <select
            aria-label={label}
            key={page}
            className={input}
            name={name}
            defaultValue={initial}
            required={!optional}
          >
            {missing && <option value={initial}>保留当前关联 · {initial}</option>}
            {optional && <option value="">不使用</option>}
            {rows.map((r) => (
              <option key={r.id ?? r.userId} value={r.id ?? r.userId}>
                {[
                  r.code,
                  r.name ?? r.userId ?? r.id,
                  r.quantity != null ? '剩余 ' + (r.quantity - r.refunded) : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </option>
            ))}
          </select>
        ) : (
          <select aria-label={label} required className={input}>
            <option value="">正在读取选项</option>
          </select>
        )}
      </label>
      {results.isSuccess && !rows.length && !optional && <p>暂无可选记录，请先创建{label}。</p>}
      <ErrorText error={results.error} />
      {data && !Array.isArray(data) && data.total > 100 && (
        <div>
          <Button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>
            上一页
          </Button>
          <Button type="button" disabled={page * 100 >= data.total} onClick={() => setPage(page + 1)}>
            下一页
          </Button>
        </div>
      )}
    </div>
  );
}
export function Editor({
  action,
  base,
  csrf,
  close,
}: {
  action: Action;
  base: string;
  csrf: string;
  close: () => void;
}) {
  const cache = useQueryClient();
  const [lines, changeLines] = useState<number[]>([]);
  const next = useRef(1);
  const last = useRef({ body: '', key: '' });
  const submit = useMutation({
    mutationFn: (form: FormData) => {
      const body = payload(action, form);
      const signature = JSON.stringify(body);
      if (last.current.body !== signature) last.current = { body: signature, key: crypto.randomUUID() };
      return command(base + action.path, action.patch ? 'PATCH' : 'POST', body, csrf, last.current.key);
    },
    onSuccess: async () => {
      await cache.invalidateQueries({ predicate: (q) => q.queryKey[0] === base });
      close();
    },
  });
  function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!submit.isPending) submit.mutate(new FormData(e.currentTarget));
  }
  return (
    <dialog
      ref={(node) => {
        if (node && !node.open) node.showModal();
      }}
      onCancel={(e) => {
        e.preventDefault();
        if (!submit.isPending) close();
      }}
      aria-label={action.label}
      className="fixed inset-0 z-40 m-auto max-h-[90dvh] w-[min(92vw,440px)] overflow-auto rounded-xl bg-card p-6 text-foreground shadow-2xl [box-shadow:0_0_0_100vmax_#11182755]"
    >
      <h2 className="mb-5 text-lg font-semibold">{action.label}</h2>
      <form onSubmit={send} className="grid gap-4 text-sm">
        {!action.fields?.length && <p>确认对该记录执行「{action.label}」？</p>}
        {action.fields?.map((field) => {
          const [name, label, type = 'text', optional] = field;
          const initial = action.initial?.[name];
          if (typeof type === 'string' && type.startsWith('@'))
            return <Lookup key={name} base={base} field={field} initial={initial} />;
          const numeric = type === 'count' || type === 'money';
          return (
            <label key={name}>
              {label}
              {typeof type === 'object' ? (
                <select
                  aria-label={label}
                  className={input}
                  name={name}
                  defaultValue={String(initial ?? Object.keys(type)[0])}
                >
                  {Object.entries(type).map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              ) : type === 'csv' ? (
                <textarea name={name} className={input} required rows={6} placeholder="skuId,onHand" />
              ) : (
                <input
                  className={input}
                  name={name}
                  required={!optional}
                  type={numeric ? 'number' : type === 'date' ? 'date' : 'text'}
                  min={numeric ? (type === 'count' && name !== 'onHand' ? 1 : 0) : undefined}
                  step={type === 'money' ? '0.01' : undefined}
                  defaultValue={initial ?? (type === 'reason' ? '客户申请退货' : '')}
                />
              )}
            </label>
          );
        })}
        {action.path === 'orders' && (
          <>
            {lines.map((line, index) => (
              <fieldset key={line} className="grid gap-3 rounded-md border border-border p-3">
                <Lookup base={base} field={['skuId', '商品规格 ' + (index + 2), '@skus']} />
                <label>
                  购买数量 {index + 2}
                  <input className={input} required type="number" name="quantity" min={1} />
                </label>
                <Button type="button" onClick={() => changeLines(lines.filter((n) => n !== line))}>
                  移除明细
                </Button>
              </fieldset>
            ))}
            <Button
              type="button"
              disabled={lines.length >= 99}
              onClick={() => changeLines([...lines, next.current++])}
            >
              添加商品
            </Button>
          </>
        )}
        <ErrorText error={submit.error} />
        <div className="flex justify-end gap-2">
          <Button type="button" disabled={submit.isPending} onClick={close}>
            取消
          </Button>
          <Button variant="primary" disabled={submit.isPending}>
            提交
          </Button>
        </div>
      </form>
    </dialog>
  );
}
