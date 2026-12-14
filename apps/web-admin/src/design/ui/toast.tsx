import { CircleCheck, X } from 'lucide-react';
import { useEffect, useState } from 'react';

export function Toast({message}:{message:string}) {
  const [visible,setVisible]=useState(true);
  useEffect(()=>{
    setVisible(true);
    const timer=setTimeout(()=>setVisible(false),6000);
    return ()=>clearTimeout(timer);
  },[message]);
  return visible?<div role="status" className="ui-surface ui-toast">
    <CircleCheck size={16} className="text-positive"/>{message}
    <button type="button" aria-label="关闭成功提示" onClick={()=>setVisible(false)}><X size={14}/></button>
  </div>:null;
}
