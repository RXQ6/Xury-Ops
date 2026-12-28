import { useQuery } from '@tanstack/react-query';
import { getJson } from '../api/client';
import type { ListPage } from '../api/commerce';
import { CornerDownLeft, Search, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

export function QuickSearch({pages,base}:{pages:Map<string,string>;base:string}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const navigate=useNavigate();
  const [isOpen,setIsOpen]=useState(false);
  const [query,setQuery]=useState('');
  const [active,setActive]=useState(0);
  const term=query.trim();
  const [keyword,setKeyword]=useState('');
  useEffect(()=>{
    const timer=setTimeout(()=>setKeyword(term),180);
    return ()=>clearTimeout(timer);
  },[term]);
  const shopId=base.split('/')[2]??'';
  const lookup=useQuery({
    queryKey:['business',shopId,'search',keyword],
    enabled:isOpen && term.length>=2 && term===keyword,
    queryFn:async ({signal})=>{
      const sources=['products','orders','inventory'].filter(path=>pages.has(path));
      return (await Promise.all(sources.map(async path=>{
        const data=await getJson<ListPage>('/api/v1'+base+'/'+path+'?pageSize=4&q='+encodeURIComponent(keyword),signal);
        return data.items.map(item=>[path+'/'+item.id,pages.get(path)+'　'+item.name+' · '+item.id] as const);
      }))).flat();
    }
  });
  const menu=[...pages].filter(([path,name])=>(name+' '+path).toLowerCase().includes(query.trim().toLowerCase()));
  const matches=[...menu,...(keyword===term&&term.length>=2?lookup.data??[]:[])];
  const current=active<matches.length?active:0;
  function open() {
    setActive(0);
    setQuery('');
    setIsOpen(true);
    dialog.current?.showModal();
    dialog.current?.querySelector('input')?.focus();
  }
  useEffect(()=>{
    function key(event:KeyboardEvent) {
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'&&!document.querySelector('dialog[open]')) {
        event.preventDefault();
        open();
      }
    }
    window.addEventListener('keydown',key);
    return ()=>window.removeEventListener('keydown',key);
  },[]);
  function choose(path:string) {
    dialog.current?.close();
    navigate(base+'/'+path);
  }
  return <>
    <button className="quick-trigger" aria-label="搜索页面" onClick={open}>
      <Search size={15}/><span>搜索页面</span><kbd>Ctrl K</kbd>
    </button>
    <dialog className="quick-dialog" aria-label="页面导航" ref={dialog} onClose={()=>{setIsOpen(false);setQuery('');}}
      onClick={e=>{if(e.target===dialog.current) dialog.current?.close()}}>
      <div className="flex items-center gap-3 border-b border-border p-4">
        <Search size={18}/>
        <input aria-label="查找页面" type="search" className="min-w-0 flex-1 outline-none" placeholder="搜索页面、商品、订单或库存"
          value={query} onChange={e=>{setQuery(e.target.value);setActive(0)}}
          onKeyDown={event=>{
            if(event.key==='Escape'){event.preventDefault();dialog.current?.close();return;}
            if (!matches.length) return;
            if(event.key==='Enter') choose(matches[current][0]);
            if(['ArrowDown','ArrowUp'].includes(event.key)){
              event.preventDefault();
              const next=(active+(event.key==='ArrowDown'?1:-1)+matches.length)%matches.length;
              setActive(next);
              dialog.current?.querySelectorAll('li')[next]?.scrollIntoView({block:'nearest'});
            }
          }}/>
        <button aria-label="关闭搜索" onClick={()=>dialog.current?.close()}><X size={18}/></button>
      </div>
      <ul className="max-h-[52dvh] overflow-auto p-2">
        {matches.map(([path,name],index)=><li key={path}>
          <button className={'flex w-full items-center justify-between rounded-md px-3 py-2 text-left '+(index===current?'bg-accent text-emphasis':'')}
            onPointerMove={()=>setActive(index)} onClick={()=>choose(path)}>{name}{index===current&&<CornerDownLeft size={14}/>}</button>
        </li>)}
        {!matches.length&&<li className="p-5 text-center text-muted-foreground">{lookup.isError?'业务搜索暂不可用':lookup.isFetching?'正在搜索…':'未找到可访问的页面'}</li>}
      </ul>
    </dialog>
  </>;
}
