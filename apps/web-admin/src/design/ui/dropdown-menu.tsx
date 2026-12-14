import * as Menu from '@radix-ui/react-dropdown-menu';
import { Ellipsis, type LucideIcon } from 'lucide-react';
import { Button } from './button';

type Action = {label:string;icon:LucideIcon;disabled?:boolean;run:()=>void};
export function ActionMenu({label,items}:{label:string;items:Action[]}) {
  return <Menu.Root modal={false}>
    <Menu.Trigger asChild>
      <Button variant="ghost" type="button" className="size-8 min-h-0 shrink-0 p-0" aria-label={label}><Ellipsis size={17}/></Button>
    </Menu.Trigger>
    <Menu.Portal>
      <Menu.Content className="ui-surface ui-action-list" align="end" sideOffset={6} collisionPadding={10}>
        {items.map(({label,icon:Icon,disabled,run})=><Menu.Item className="ui-option" key={label}
          disabled={disabled} onSelect={run}><Icon size={15}/>{label}</Menu.Item>)}
      </Menu.Content>
    </Menu.Portal>
  </Menu.Root>;
}
