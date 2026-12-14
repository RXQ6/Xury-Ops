import * as Select from '@radix-ui/react-select';
import { Check, ChevronDown, CalendarDays, Store, ShieldCheck, Users, Megaphone, Boxes, Wallet, UserRoundCog, type LucideIcon } from 'lucide-react';
import { useId, useState, useCallback, type Ref } from 'react';

export type Choice = { value:string; label:string };
export const periods = [{value:'week',label:'最近 7 天'}, {value:'fortnight',label:'最近 14 天'}];
export const choices = (items:readonly string[]): Choice[] => items.map(value=>({value,label:value}));
type Variant = 'field'|'store'|'role'|'status'|'period'|'compact'|'inline';
type SelectProps = {
  label:string; options:Choice[]; value?:string; defaultValue?:string; onChange?:(value:string)=>void;
  placeholder?:string; variant?:Variant; disabled?:boolean; name?:string; required?:boolean;
  ref?:Ref<HTMLButtonElement>; id?:string;
};
const roles: Record<string,LucideIcon> = {
  admin:UserRoundCog, platform:ShieldCheck, inventory:Boxes, operator:Users, finance:Wallet, ads:Megaphone,
};

function Leading({variant,value}:{variant:Variant;value:string}) {
  const Icon = variant==='store' ? Store : variant==='role' ? roles[value]
    : variant==='period'||variant==='inline' ? CalendarDays : null;
  if (Icon) return <Icon size={16} strokeWidth={1.7} aria-hidden/>;
  if (variant!=='status'||!value) return null;
  const tone = /失败|拒绝|风险/.test(value) ? 'negative' : /已启用|已完成|成功|在售|已批准|进行中/.test(value)
    ? 'positive' : /^待|运行中/.test(value) ? 'pending' : 'neutral';
  return <i className="ui-dot" data-tone={tone} aria-hidden/>;
}

// Retain native constraint validation and FormData for accessible, button-based fields.
export function FormValue({name,value,required,trigger,onInvalid}:{
  name?:string;value:string;required?:boolean;trigger:HTMLButtonElement|null;onInvalid:()=>void;
}) {
  if(!required) return name ? <input type="hidden" name={name} value={value}/> : null;
  return <input className="sr-only pointer-events-none" aria-hidden="true" name={name} tabIndex={-1} autoComplete="off"
    value={value} onChange={()=>{}} required onInvalid={event=>{
      event.preventDefault();
      onInvalid();
      if (event.currentTarget.form?.querySelector(':invalid')===event.currentTarget) trigger?.focus();
    }}/>;
}

export function Picker({label,options,variant='field',value,defaultValue='',onChange,required,
  placeholder,disabled,ref,name,id}:SelectProps) {
  const [local,setLocal]=useState(defaultValue);
  const [invalid,setInvalid]=useState(false);
  const [trigger,setTrigger]=useState<HTMLButtonElement|null>(null);
  const bind=useCallback((node:HTMLButtonElement|null)=>{
    setTrigger(node);
    if(typeof ref==='function') ref(node);
    else if(ref) ref.current=node;
  },[ref]);
  const errorId=useId();
  const current=value??local;
  const selected=options.find(option=>option.value===current);
  const actual=selected?.value??'';
  // Prefix real options so that clearing a filter is distinct from an unselected field.
  return <>
    <Select.Root disabled={disabled} value={selected?'v'+actual:''} onValueChange={key=>{
      const next=key.slice(1);
      setInvalid(false);
      setLocal(next);
      onChange?.(next);
    }}>
      <Select.Trigger ref={bind} id={id} className="ui-picker" data-variant={variant} aria-label={label}
        data-value={actual} aria-required={required} aria-invalid={invalid||undefined}
        aria-describedby={invalid?errorId:undefined}>
        <Leading variant={variant} value={actual}/>
        <span className="ui-caption">{selected?.label??placeholder??'请选择'}</span>
        <Select.Icon asChild><ChevronDown size={14} className="ui-chevron" aria-hidden/></Select.Icon>
      </Select.Trigger>
      <Select.Portal container={trigger?.closest('dialog')}>
        <Select.Content position="popper" sideOffset={6} align="start"
          collisionPadding={10} className="ui-surface ui-options" data-variant={variant} aria-label={label}>
          <Select.Viewport className="ui-scroll">
            {variant==='store'&&<div className="ui-kicker">切换店铺</div>}
            {options.map(item=><Select.Item key={item.value} value={'v'+item.value} data-value={item.value}
              textValue={item.label} className="ui-option">
              <Leading variant={variant} value={item.value}/>
              <Select.ItemText>{item.label}</Select.ItemText>
              <Select.ItemIndicator className="ui-check"><Check size={15} strokeWidth={2.3}/></Select.ItemIndicator>
            </Select.Item>)}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
    <FormValue {...{name,value:actual,required,trigger}} onInvalid={()=>setInvalid(true)}/>
    {invalid&&<small role="alert" id={errorId} className="text-negative">请选择{label}</small>}
  </>;
}
