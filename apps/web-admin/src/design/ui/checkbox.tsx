import { Check, Minus } from 'lucide-react';
import type { ComponentProps } from 'react';

export function Checkbox({mixed,...props}:Omit<ComponentProps<'input'>,'type'> & {mixed?:boolean}) {
  const Mark=mixed?Minus:Check;
  return <span className="ui-box">
    <input type="checkbox" {...props} ref={node=>{if(node)node.indeterminate=!!mixed}}/>
    <Mark size={12} strokeWidth={2.6} aria-hidden/>
  </span>;
}
