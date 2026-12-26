import { useLayoutEffect, useRef, type ReactNode } from 'react';

export function Modal({label,onClose,pending,className,children}:{
  label:string;onClose:()=>void;pending?:boolean;className?:string;children:ReactNode;
}) {
  const ref=useRef<HTMLDialogElement>(null);
  useLayoutEffect(()=>{
    const dialog=ref.current;
    dialog?.showModal();
    return ()=>dialog?.close();
  },[]);
  return <dialog ref={ref} aria-label={label} className={className ? `ui-modal ${className}` : 'ui-modal'}
    onCancel={event=>{event.preventDefault();if(!pending)onClose();}}
    onClick={event=>{
      if(pending||event.target!==event.currentTarget)return;
      const bounds=event.currentTarget.getBoundingClientRect();
      if(event.clientX<bounds.left||event.clientX>bounds.right||event.clientY<bounds.top||event.clientY>bounds.bottom) onClose();
    }}>{children}</dialog>;
}
