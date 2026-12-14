import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from './button';

export function Pagination({total,page,pageSize,onChange}:{
  total:number;page:number;pageSize:number;onChange:(page:number)=>void;
}) {
  const last=Math.max(1,Math.ceil(total/pageSize));
  const count=Math.min(last,3);
  const start=Math.max(1,Math.min(page-1,last-count+1));
  return <footer className="ui-pages">
    <span>共 {total} 条 · 第 {page} 页</span>
    <nav aria-label="分页">
      <Button type="button" variant="ghost" aria-label="上一页" disabled={page<=1} onClick={()=>onChange(page-1)}><ChevronLeft size={15}/></Button>
      {last>1&&Array.from({length:count},(_,i)=>start+i).map(n=>
        <Button key={n} type="button" variant="ghost" aria-label={'第 '+n+' 页'} aria-current={n===page?'page':undefined}
          disabled={n===page} onClick={()=>onChange(n)}>{n}</Button>)}
      <Button type="button" variant="ghost" aria-label="下一页" disabled={page>=last} onClick={()=>onChange(page+1)}><ChevronRight size={15}/></Button>
    </nav>
  </footer>;
}
