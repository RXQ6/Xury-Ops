import { CircleAlert, Inbox, LoaderCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from './ui/button';

export const inputClass = 'min-h-8 min-w-0 rounded-md border border-border bg-card px-2.5 py-1.5 text-[13px] text-foreground';
export const panelClass = 'min-w-0 rounded-xl border border-border bg-card shadow-[0_1px_2px_#11182705]';

export function PageHeading({ title, description, children }: { title:string; description?:string; children?:ReactNode }) {
  return <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
    <div><h1 className="text-[23px] font-semibold tracking-tight">{title}</h1>{description && <p className="mt-1 text-[13px] text-muted-foreground">{description}</p>}</div>
    {children && <div className="flex flex-wrap gap-2">{children}</div>}
  </div>;
}

export function PageState({ kind, message, retry }: { kind:'loading'|'empty'|'error'; message:string; retry?:()=>void }) {
  const Icon = kind === 'loading' ? LoaderCircle : kind === 'empty' ? Inbox : CircleAlert;
  return <div className={panelClass+' grid min-h-36 place-items-center px-4 py-7 text-center'} role={kind === 'error' ? 'alert' : 'status'}>
    <div className="grid justify-items-center gap-2"><Icon size={22} aria-hidden className="text-muted-foreground" /><p className="text-sm">{message}</p>{retry && <Button onClick={retry}>重试</Button>}</div>
  </div>;
}

export function Status({ value }: { value:string }) {
  const color = /失败|拒绝|风险|过期/.test(value) ? 'text-negative bg-negative/8' :
    /^待|进行中|运行中/.test(value) ? 'text-amber-800 dark:text-amber-300 bg-amber-500/10' : /成功|完成|正常|启用|在售|已支付|已履约|已入库|已批准|已通过/.test(value) ? 'text-positive bg-positive/8' : 'text-muted-foreground bg-muted';
  return <span className={'inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs '+color}><i className="size-1.5 rounded-full bg-current" aria-hidden />{value}</span>;
}
