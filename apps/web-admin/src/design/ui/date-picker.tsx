import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { FieldPopover } from './popover';
import { FormValue } from './select';
import { Button } from './button';

const iso=(date:Date)=>[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
const parse=(value:string)=>new Date(value+'T12:00:00');
const moveMonth=(date:Date,offset:number)=>{
  const first=new Date(date.getFullYear(),date.getMonth()+offset,1);
  const last=new Date(first.getFullYear(),first.getMonth()+1,0);
  first.setDate(Math.min(last.getDate(),date.getDate()));
  return first;
};

export function DatePicker({label,name,defaultValue,required}:{
  label:string;name:string;defaultValue:string;required:boolean;
}) {
  const id=useId();
  const [value,setValue]=useState(defaultValue);
  const [error,setError]=useState(false);
  const [open,setOpen]=useState(false);
  const [button,setButton]=useState<HTMLButtonElement|null>(null);
  const [cursor,setCursor]=useState(new Date());
  const dayRef=useRef<HTMLButtonElement>(null);
  const focusPending=useRef(false);
  const month=cursor.getMonth();
  const year=cursor.getFullYear();
  const offset=(new Date(year,month,1).getDay()+6)%7;
  const length=new Date(year,month+1,0).getDate();
  const today=iso(new Date());

  useEffect(()=>{
    if(focusPending.current && open) {
      focusPending.current=false;
      dayRef.current?.focus();
    }
  },[cursor,open]);

  function change(next:string) {
    setValue(next);
    setOpen(false);
    setError(false);
  }

  function navigate(event:KeyboardEvent,day:Date) {
    const distances:Record<string,number>={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7};
    if(event.key in distances) day.setDate(day.getDate()+distances[event.key]);
    else if(event.key==='PageUp'||event.key==='PageDown') day=moveMonth(day,event.key==='PageUp'?-1:1);
    else return;
    event.preventDefault();
    focusPending.current=true;
    setCursor(day);
  }
  return <div className="grid min-w-0 gap-1.5 text-[13px]">
    <span className="font-medium">{label}</span>
    <FieldPopover label={'选择'+label} open={open} onOpenChange={next=>{
      if(next) setCursor(value&&Number.isFinite(parse(value).getTime())?parse(value):new Date());
      setOpen(next);
    }} className="ui-calendar" trigger={<button type="button" className="ui-picker" ref={setButton}
      aria-label={label} aria-invalid={error||undefined} aria-describedby={error?id:undefined} data-placeholder={value?undefined:''}>
      <CalendarDays size={15}/><span className="ui-caption">{value||'选择日期'}</span>
    </button>}>
      <header>
        <Button type="button" variant="ghost" aria-label="上个月" onClick={()=>setCursor(moveMonth(cursor,-1))}><ChevronLeft size={15}/></Button>
        <strong aria-live="polite">{year} 年 {month+1} 月</strong>
        <Button type="button" variant="ghost" aria-label="下个月" onClick={()=>setCursor(moveMonth(cursor,1))}><ChevronRight size={15}/></Button>
      </header>
      <div className="ui-dates">
        {Array.from('一二三四五六日',day=><span key={day}>{day}</span>)}
        {Array.from({length},(_,index)=>{
          const day=new Date(year,month,index+1);
          const key=iso(day);
          const active=iso(cursor)===key;
          return <button type="button" key={key} aria-label={key} aria-pressed={key===value}
            aria-current={key===today?'date':undefined} ref={active?dayRef:undefined} tabIndex={active?0:-1}
            style={index===0?{gridColumnStart:offset+1}:undefined}
            onKeyDown={event=>navigate(event,day)} onClick={()=>change(key)}>{index+1}</button>;
        })}
      </div>
      <footer>
        <Button type="button" variant="ghost" disabled={!value} onClick={()=>change('')}>清空</Button>
        <Button type="button" variant="ghost" onClick={()=>change(today)}>今天</Button>
      </footer>
    </FieldPopover>
    <FormValue name={name} value={value} required={required} trigger={button} onInvalid={()=>setError(true)}/>
    {error&&<small id={id} role="alert" className="text-negative">请选择{label}</small>}
  </div>;
}
