import type { Shop } from '../api/client';
import type { DemoRole, Session } from '../api/commerce';
import { AdsWorkbench } from './role-overviews/ads';
import { FinanceWorkbench } from './role-overviews/finance';
import { InventoryWorkbench } from './role-overviews/inventory';
import { OperatorWorkbench } from './role-overviews/operator';

export function RoleOverview({
  shop,
  profile,
  role,
  dark,
  onInvestigate,
}: {
  shop: Shop;
  profile: Session;
  role: Exclude<DemoRole, 'platform' | 'admin'>;
  dark: boolean;
  onInvestigate?: (prompt: string) => void;
}) {
  if (role === 'operator') {
    return <OperatorWorkbench shop={shop} profile={profile} dark={dark} onInvestigate={onInvestigate} />;
  }
  if (role === 'inventory') {
    return <InventoryWorkbench shop={shop} profile={profile} dark={dark} onInvestigate={onInvestigate} />;
  }
  if (role === 'finance') {
    return <FinanceWorkbench shop={shop} profile={profile} dark={dark} onInvestigate={onInvestigate} />;
  }
  return <AdsWorkbench shop={shop} profile={profile} dark={dark} onInvestigate={onInvestigate} />;
}
