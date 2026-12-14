import * as Popover from '@radix-ui/react-popover';
import { useState, type ReactNode, type ReactElement } from 'react';

export function FieldPopover({label,trigger,children,open,onOpenChange,className=''}:{
  label:string;trigger:ReactElement;children:ReactNode;open:boolean;onOpenChange:(open:boolean)=>void;className?:string;
}) {
  const [button,setButton]=useState<HTMLButtonElement|null>(null);
  return <Popover.Root open={open} onOpenChange={onOpenChange}>
    <Popover.Trigger asChild ref={setButton}>{trigger}</Popover.Trigger>
    <Popover.Portal container={button?.closest('dialog')}>
      <Popover.Content aria-label={label} className={'ui-surface '+className}
        align="start" sideOffset={6} collisionPadding={10}
        onEscapeKeyDown={event=>event.stopPropagation()}>{children}</Popover.Content>
    </Popover.Portal>
  </Popover.Root>;
}
