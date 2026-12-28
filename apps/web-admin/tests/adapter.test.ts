import { describe, expect, it } from 'vitest';
import {
  adaptLivePage,
  adaptLiveRecord,
  adaptLiveSales,
  labelToStatus,
  normalizeErrorCode,
  normalizeShop,
  statusToLabel,
} from '../src/api/live-adapter';

describe('live backend adapter', () => {
  it('maps error codes, statuses, and shop delegation flags', () => {
    expect(normalizeErrorCode('SHOP_CODE_INVALID')).toBe('INVALID_SHOP_CODE');
    expect(statusToLabel('PENDING_PAYMENT')).toBe('待支付');
    expect(labelToStatus('已履约')).toBe('FULFILLED');
    expect(normalizeShop({ id: 's1', name: '门店', role: 'ads', canApprove: true })).toMatchObject({
      id: 's1',
      memberRole: 'ads',
      canApprove: true,
    });
  });

  it('converts flat Java sales response into Crystal SalesOverview', () => {
    const adapted = adaptLiveSales({
      timezone: 'Asia/Shanghai',
      asOf: '2026-12-05',
      integrity: 'COMPLETE',
      operations: { pending: 3 },
      previous: { gmv: '100', revenue: '90', cost: '50', spend: '10', expense: '5', profit: '25', margin: '0.2778' },
      current: { gmv: '140', revenue: '120', cost: '60', spend: '15', expense: '5', profit: '40', margin: '0.3333' },
      daily: [
        { date: '2026-11-28', gmv: '50', revenue: '45', cost: '25', spend: '5', expense: '2', profit: '13', margin: '0.28' },
        { date: '2026-11-29', gmv: '50', revenue: '45', cost: '25', spend: '5', expense: '3', profit: '12', margin: '0.26' },
        { date: '2026-12-04', gmv: '70', revenue: '60', cost: '30', spend: '7', expense: '2', profit: '21', margin: '0.35' },
        { date: '2026-12-05', gmv: '70', revenue: '60', cost: '30', spend: '8', expense: '3', profit: '19', margin: '0.31' },
      ],
    });
    expect(adapted.currentLabel).toBe('12/04–12/05');
    expect(adapted.comparisonLabel).toBe('11/28–11/29');
    expect(adapted.daily.current).toHaveLength(2);
    expect(adapted.daily.previous).toHaveLength(2);
    expect(adapted.metrics.find((m) => m.id === 'gross')?.current).toBe('60');
    expect(adapted.metrics.find((m) => m.id === 'rate')?.current).toBe('33.33');
    expect(adapted.operations?.pendingOrders).toBe(3);
  });

  it('normalizes business records and unpaginated array responses', () => {
    const order = adaptLiveRecord('orders', { id: 'O1', status: 'PAID', payableAmount: '99.50', unitPrice: '49.75' }, 's1');
    expect(order).toMatchObject({ status: '已支付', amount: '99.50', price: '49.75' });

    const page = adaptLivePage('notices', [{ id: 'N1', readAt: '2026-12-05T00:00:00Z' }, { id: 'N2', readAt: null }], 's1');
    expect(page.total).toBe(2);
    expect(page.items.map((i) => i.status)).toEqual(['已读', '未读']);
  });
});
