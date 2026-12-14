import { getJson } from './client';
import type { ListPage, Resource } from './commerce';

type Page<T> = { items:T[]; total:number; page:number; pageSize:number };

// MSW currently exposes paged records only. Never present a partial slice as a shop total.
export async function collectPages<T extends { id:string }>(read:(page:number)=>Promise<Page<T>>) {
  const rows:T[] = [];
  const ids = new Set<string>();
  let total:number | undefined;
  for (let index=1; ; index++) {
    const page = await read(index);
    total ??= page.total;
    if (page.page !== index || total !== page.total || (!page.items.length && rows.length < total))
      throw new Error('数据已变化，请重新加载。');
    for (const item of page.items) {
      if (ids.has(item.id) || rows.length >= total) throw new Error('数据已变化，请重新加载。');
      ids.add(item.id);
      rows.push(item);
    }
    if (rows.length === total) return rows;
  }
}

export function allRecords(shopId:string, resource:Resource, signal:AbortSignal) {
  const url = '/api/v1/shops/'+encodeURIComponent(shopId)+'/'+resource;
  return collectPages(page=>getJson<ListPage>(url+'?pageSize=100&page='+page, signal));
}
