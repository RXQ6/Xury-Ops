import { Check, ChevronsUpDown, Search } from 'lucide-react';
import { useId, useState } from 'react';
import { FieldPopover } from './popover';
import { FormValue, type Choice } from './select';

export function Lookup({label,options,name,required,defaultValue='',disabled,placeholder}:{
  label:string;options:Choice[];name:string;required:boolean;defaultValue?:string;disabled?:boolean;placeholder:string;
}) {
  const id=useId();
  const [open,setOpen]=useState(false);
  const [value,setValue]=useState(defaultValue);
  const [error,setError]=useState(false);
  const [text,setText]=useState('');
  const [index,setIndex]=useState(0);
  const [trigger,setTrigger]=useState<HTMLButtonElement|null>(null);
  const selected=options.find(item=>item.value===value);
  const matches=options.filter(item=>item.label.toLowerCase().includes(text.trim().toLowerCase()));
  const active=Math.min(index,matches.length-1);
  function choose(item:Choice) {
    setValue(item.value);
    setError(false);
    setOpen(false);
  }
  return <>
    <FieldPopover open={open} label={'选择'+label} className="ui-lookup" onOpenChange={next=>{
      setOpen(next);
      setText('');
      setIndex(0);
    }} trigger={<button ref={setTrigger} type="button" role="combobox" aria-label={label} aria-required={required}
      data-value={selected?.value??''} disabled={disabled} aria-invalid={error||undefined} aria-describedby={error?id+'-error':undefined}
      className="ui-picker" data-variant="field" data-placeholder={!selected?'':undefined}>
      <span className="ui-caption">{selected?.label??placeholder}</span><ChevronsUpDown size={15}/>
    </button>}>
      <div className="ui-find"><Search size={15}/><input role="combobox" aria-label={'搜索'+label} placeholder="搜索名称或编号"
        aria-controls={id} aria-expanded aria-activedescendant={active>=0?id+active:undefined} autoComplete="off"
        value={text} onChange={e=>{setText(e.target.value);setIndex(0);}}
        onKeyDown={event=>{
          if(event.nativeEvent.isComposing) return;
          if(event.key==='Enter') {
            event.preventDefault();
            if(matches[active]) choose(matches[active]);
          }
          if(event.key==='ArrowDown'||event.key==='ArrowUp') {
            event.preventDefault();
            if(!matches.length)return;
            const next=(active+(event.key==='ArrowDown'?1:-1)+matches.length)%matches.length;
            setIndex(next);
            document.getElementById(id+next)?.scrollIntoView({block:'nearest'});
          }
        }}/></div>
      <div role="listbox" aria-label={label} id={id} className="ui-scroll">
        {matches.map((item,i)=><div role="option" id={id+i} data-value={item.value} key={item.value}
          aria-selected={item.value===value} data-highlighted={i===active?'':undefined}
          data-state={item.value===value?'checked':'unchecked'} className="ui-option"
          onPointerMove={()=>setIndex(i)} onClick={()=>choose(item)}>
          <span>{item.label}</span>{item.value===value&&<Check className="ui-check" size={15}/>}
        </div>)}
        {!matches.length&&<p className="p-4 text-center text-xs text-muted-foreground">没有匹配的{label}</p>}
      </div>
    </FieldPopover>
    <FormValue name={name} required={required} value={selected?.value??''} trigger={trigger} onInvalid={()=>setError(true)}/>
    {error&&<small id={id+'-error'} role="alert" className="text-negative">请选择{label}</small>}
  </>;
}
