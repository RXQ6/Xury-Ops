import { expect, it } from 'vitest';
import { actions, create, payload, visible } from '../src/live/resources';
import { yuan } from '../src/live/api';

it('preserves every order line and separates customer and promotion', () => {
  const form = new FormData();
  form.set('customerId', 'buyer');
  for (const [sku, qty] of [
    ['A', '2'],
    ['B', '4'],
    ['A', '1'],
  ]) {
    form.append('skuId', sku);
    form.append('quantity', qty);
  }
  expect(payload(create('orders', 'operator')!, form)).toEqual({
    customerId: 'buyer',
    items: [
      { skuId: 'A', quantity: 2 },
      { skuId: 'B', quantity: 4 },
      { skuId: 'A', quantity: 1 },
    ],
  });
});
it('hides finance-only costs and does not grant approval to the proposer', () => {
  expect(create('skus', 'operator')!.fields!.some(([key]) => key === 'cost')).toBe(false);
  expect(visible('ads', 'customers')).toBe(false);
  const row = { id: 'a', status: 'PENDING', proposer: 'me' };
  for (const role of ['admin', 'ads', 'inventory']) {
    expect(actions('approvals', row, { id: 's', role, canApprove: true }, 'me')).toEqual([]);
  }
  expect(actions('approvals', row, { id: 's', role: 'ads', canApprove: false }, 'other')).toEqual([]);
  expect(actions('approvals', row, { id: 's', role: 'ads', canApprove: true }, 'other')).toHaveLength(2);
  expect(yuan(null)).toBe('—');
  expect(yuan('0')).toBe('¥0.00');
});
it('never silently grants admin when adding a member', () => {
  const roles = create('members', 'admin')!.fields!.find(([key]) => key === 'role')![2]!;
  expect(Object.keys(roles)[0]).not.toBe('admin');
});
