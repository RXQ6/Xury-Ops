export type Row = Record<string, any> & { id: string };
export type Page = { items: Row[]; total: number };
export type Session = { user: string; csrf: string };
const errors: Record<string, string> = {
  STALE_VERSION: '记录已变化，请关闭窗口并刷新后重试',
  LAST_ADMIN: '请保留至少一名店长',
  REFUND_LIMIT: '退款数量超过可退数量',
  INSUFFICIENT_STOCK: '可售库存不足',
  SHOP_CODE_INVALID: '店铺编码仅允许 1 至 32 个字母、数字、下划线和短横线',
};
export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch('/api/v1/' + path, {
    ...options,
    credentials: 'same-origin',
    cache: 'no-store',
  });
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if ((response.status === 401 && path !== 'auth/login' && path !== 'auth/session') || data?.code === 'CSRF_INVALID')
      window.dispatchEvent(new Event('xury:expired'));
    const message =
      errors[data?.code] ??
      (
        {
          401: '账号或密码错误',
          403: '权限不足或会话已失效，请重新登录',
          429: '请求频繁，请稍后再试',
        } as Record<number, string>
      )[response.status];
    const trace = data?.requestId ?? response.headers.get('X-Request-Id');
    throw new Error(
      (message ?? '操作失败 · ' + (data?.code ?? response.status)) +
        (trace ? ' · 请求编号 ' + trace : ''),
    );
  }
  if (data === null) throw new Error('服务未返回有效数据，请检查 API 代理。');
  return data as T;
}
export const session = () => api<Session>('auth/session');
export async function authenticate(fields?: FormData) {
  const token = await session();
  const body = fields
    ? new URLSearchParams({
        username: String(fields.get('username')),
        password: String(fields.get('password')),
      })
    : undefined;
  await api(fields ? 'auth/login' : 'auth/logout', {
    method: 'POST',
    headers: { 'X-CSRF-TOKEN': token.csrf },
    body,
  });
  return session();
}
export function command(path: string, method: string, body: object, csrf: string, key: string) {
  return api<Row>(path, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': csrf, 'Idempotency-Key': key },
    body: JSON.stringify(body),
  });
}
export const id = encodeURIComponent;
export function yuan(value: unknown) {
  return value == null
    ? '—'
    : '¥' +
        Number(value).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
