import { beforeEach, expect, it, vi } from 'vitest';
import { command } from '../src/mocks/commerce-actions';
import { loadData, locate, records } from '../src/mocks/commerce-store';

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, removeItem: () => {} });
});

it('releases only the order reservation on cancellation', () => {
  const data = loadData();
  command(data,'flagship','orders','SO-10482','cancel',{});
  expect(locate(data,'orders','flagship','SO-10482').status).toBe('已取消');
  expect(records(data,'inventory','flagship')[0].available).toBe(28);
  expect(records(data,'inventory','studio')[0].available).toBe(20);
  expect(() => command(data,'flagship','orders','SO-10482','pay',{})).toThrow();
});

it('issues only one receipt for an executed approval', () => {
  const data = loadData();
  command(data,'flagship','approvals','AP-014','approve',{});
  expect(records(data,'purchase-tasks','flagship')).toHaveLength(0);
  command(data,'flagship','approvals','AP-014','execute',{});
  command(data,'flagship','approvals','AP-014','execute',{});
  expect(records(data,'purchase-tasks','flagship')).toHaveLength(1);
  expect(records(data,'receipts','flagship')).toHaveLength(1);
});
