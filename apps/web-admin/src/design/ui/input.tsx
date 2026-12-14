import type { ComponentProps } from 'react';
import { cn } from '../utils';

export function Input({className,...props}:ComponentProps<'input'>) {
  return <input {...props} className={cn('ui-field',className)}/>;
}
