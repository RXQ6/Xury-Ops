import type { ComponentProps } from 'react';
import { cn } from '../utils';

export function Textarea({className,...props}:ComponentProps<'textarea'>) {
  return <textarea {...props} className={cn('ui-field',className)}/>;
}
