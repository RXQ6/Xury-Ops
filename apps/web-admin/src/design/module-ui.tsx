import { CircleAlert, Inbox, LoaderCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from './ui/button';

export const panelClass = 'crystal-panel';

export function PageHeading({ title, description, icon, children }: { title:string; description?:string; icon?:ReactNode; children?:ReactNode }) {
  return <div className="crystal-page-head">
    <div className="crystal-heading-main">
      {icon && <span className="crystal-heading-badge" aria-hidden>{icon}</span>}
      <div className="crystal-heading-copy">
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
    </div>
    {children && <div className="crystal-heading-actions">{children}</div>}
  </div>;
}

export function PageState({ kind, message, retry, bare = false }: { kind:'loading'|'empty'|'error'; message:string; retry?:()=>void; bare?:boolean }) {
  const Icon = kind === 'loading' ? LoaderCircle : kind === 'empty' ? Inbox : CircleAlert;
  return <div className={(bare ? '' : panelClass+' ')+'grid min-h-40 place-items-center px-4 py-8 text-center'} role={kind === 'error' ? 'alert' : 'status'}>
    <div className="grid justify-items-center gap-2.5">
      <span className="crystal-tile" data-tone={kind === 'error' ? 'rose' : kind === 'loading' ? 'indigo' : 'slate'} aria-hidden>
        <Icon size={17} className={kind === 'loading' ? 'animate-spin' : ''} aria-hidden />
      </span>
      <p className="text-sm text-muted-foreground">{message}</p>
      {retry && <Button onClick={retry}>重试</Button>}
    </div>
  </div>;
}

export function statusTone(value:string): 'negative' | 'warning' | 'positive' | 'neutral' {
  if (/失败|拒绝|风险|过期/.test(value)) return 'negative';
  if (/^待|进行中|运行中/.test(value)) return 'warning';
  if (/成功|完成|正常|启用|在售|已支付|已履约|已入库|已批准|已通过|投放中|已读/.test(value)) return 'positive';
  return 'neutral';
}

export function Status({ value }: { value:string }) {
  return <span className="crystal-status" data-tone={statusTone(value)}><i aria-hidden />{value}</span>;
}
