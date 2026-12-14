import * as Tooltip from '@radix-ui/react-tooltip';
import type { ReactElement } from 'react';

export function Hint({text,children}:{text:string;children:ReactElement}) {
  return <Tooltip.Provider delayDuration={450}><Tooltip.Root>
    <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
    <Tooltip.Portal>
      <Tooltip.Content sideOffset={6} collisionPadding={8} className="ui-hint">{text}</Tooltip.Content>
    </Tooltip.Portal>
  </Tooltip.Root></Tooltip.Provider>;
}
