import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from '../utils';

const button = cva(
  'ui-button inline-flex min-h-[34px] items-center justify-center gap-2 rounded-md px-3 text-[13px] font-medium transition-colors disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        primary: 'shadow-xs bg-primary text-primary-foreground hover:bg-primary/85',
        outline: 'border border-border bg-card hover:bg-muted',
        ghost: 'hover:bg-muted',
      },
    },
    defaultVariants: { variant: 'outline' },
  },
);

export function Button({ asChild, className, variant, ...props }: ComponentProps<'button'> & VariantProps<typeof button> & { asChild?: boolean }) {
  const Component = asChild ? Slot : 'button';
  return <Component data-kind={variant??'outline'} className={cn(button({ variant }), className)} {...props} />;
}
