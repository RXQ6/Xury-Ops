import { Hint } from '../design/ui/tooltip';
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, X } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { getJson } from '../api/client';
import type { ListPage } from '../api/commerce';
import { Button } from '../design/ui/button';

export function Notices({shopId}:{shopId:string}) {
  const ref=useRef<HTMLDialogElement>(null);
  const [open,setOpen]=useState(false);
  const path='/shops/'+shopId+'/notices';
  const list='/shops/'+shopId+'/governance/notices';
  const query=useQuery({
    queryKey:['business',shopId,'notices','drawer'],enabled:open,
    queryFn:({signal})=>getJson<ListPage>('/api/v1'+path+'?pageSize=10',signal)
  });
  const close=()=>ref.current?.close();
  return <>
    <Hint text="查看通知"><Button variant="ghost" className="size-8 p-0" aria-label="查看通知"
      onClick={()=>{setOpen(true);ref.current?.showModal()}}><Bell size={17}/></Button></Hint>
    <dialog ref={ref} aria-label="通知中心" onClose={()=>setOpen(false)}
      className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-96 max-w-full bg-card text-foreground shadow-xl"
      onClick={e=>{if(e.target===ref.current)close()}}>
      <section className="min-h-full p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold">通知中心</h2>
          <Button variant="ghost" aria-label="关闭通知" onClick={close}><X size={17}/></Button>
        </div>
        {query.isPending&&<p role="status">正在加载通知…</p>}
        {query.isError&&<Button onClick={()=>void query.refetch()}>加载失败，重试</Button>}
        {query.data?.total===0&&<p className="py-12 text-center text-muted-foreground">暂无通知</p>}
        {query.data?.items.map(item=><Link key={item.id} to={list+'/'+item.id} onClick={close}
          className="block border-t border-border py-4">
          <strong>{item.name}</strong>　{item.status}
          <p className="mt-1 text-muted-foreground">{item.description}</p>
        </Link>)}
        <Link to={list} onClick={close} className="block border-t border-border pt-4 text-emphasis">查看全部通知</Link>
      </section>
    </dialog>
  </>;
}
