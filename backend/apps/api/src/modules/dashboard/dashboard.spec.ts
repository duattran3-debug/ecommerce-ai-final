import { buildRange, sumByDay, vnDay } from './dashboard.range';
import {
  gmvOf,
  ordersByStatus,
  pendingRevenueOf,
  revenueOf,
  SellerOrderRow,
  topProducts,
} from './dashboard.metrics';

const row = (
  status: SellerOrderRow['status'],
  subtotal: number,
  at = '2026-12-09T05:00:00Z',
  sellerId = 's1',
): SellerOrderRow => ({
  sellerId,
  status,
  subtotal,
  createdAt: new Date(at),
});

describe('date range (Vietnam days, UTC+7)', () => {
  it('vnDay rolls over at 17:00 UTC', () => {
    expect(vnDay(new Date('2026-12-08T16:59:59Z'))).toBe('2026-12-08');
    expect(vnDay(new Date('2026-12-08T17:00:00Z'))).toBe('2026-12-09');
  });
  it('7d = today + 6 previous days, starting at 00:00 VN of the first day', () => {
    const w = buildRange('7d', new Date('2026-12-08T20:00:00Z')); // 03:00 on 2026-12-09 in Vietnam
    expect(w.days).toEqual([
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
      '2026-12-07',
      '2026-12-08',
      '2026-12-09',
    ]);
    expect(w.from.toISOString()).toBe('2026-12-02T17:00:00.000Z');
  });
  it('has 30 and 90 days, crossing month/year ends', () => {
    expect(buildRange('30d').days).toHaveLength(30);
    const y = buildRange('90d', new Date('2027-01-05T03:00:00Z'));
    expect(y.days).toHaveLength(90);
    expect(y.days[y.days.length - 1]).toBe('2027-01-05');
    expect(y.days).toContain('2026-12-31');
  });
  it('sumByDay returns every day, zero-filled, ignores rows outside the window', () => {
    const days = ['2026-12-07', '2026-12-08', '2026-12-09'];
    const out = sumByDay(
      [
        row('delivered', 100, '2026-12-09T01:00:00Z'),
        row('delivered', 50, '2026-12-09T10:00:00Z'),
        row('delivered', 7, '2026-11-01T00:00:00Z'),
      ],
      days,
      (r) => r.createdAt,
      (r) => r.subtotal,
    );
    expect(out).toEqual([
      { date: '2026-12-07', revenue: 0 },
      { date: '2026-12-08', revenue: 0 },
      { date: '2026-12-09', revenue: 150 },
    ]);
  });
});

describe('metrics', () => {
  const rows = [
    row('delivered', 1000),
    row('delivered', 500),
    row('pending', 200),
    row('shipping', 300),
    row('cancelled', 9999),
    row('confirmed', 100),
  ];
  it('revenue = delivered only; pendingRevenue = in-progress; gmv = everything not cancelled', () => {
    expect(revenueOf(rows)).toBe(1500);
    expect(pendingRevenueOf(rows)).toBe(600);
    expect(gmvOf(rows)).toBe(2100);
  });
  it('ordersByStatus lists all six statuses', () => {
    expect(ordersByStatus(rows)).toEqual({
      pending: 1,
      confirmed: 1,
      packing: 0,
      shipping: 1,
      delivered: 2,
      cancelled: 1,
    });
    expect(ordersByStatus([])).toEqual({
      pending: 0,
      confirmed: 0,
      packing: 0,
      shipping: 0,
      delivered: 0,
      cancelled: 0,
    });
  });
  it('topProducts: by quantity, ties by revenue, max 5', () => {
    const it = (productId: string, quantity: number, lineTotal: number) => ({
      productId,
      productNameSnapshot: productId,
      quantity,
      lineTotal,
    });
    const top = topProducts([
      it('a', 2, 200),
      it('a', 3, 300),
      it('b', 5, 900),
      it('c', 1, 1),
      it('d', 1, 2),
      it('e', 1, 3),
      it('f', 1, 4),
    ]);
    expect(top.map((t) => t.productId)).toEqual(['b', 'a', 'f', 'e', 'd']);
    expect(top[0]).toEqual({
      productId: 'b',
      name: 'b',
      quantity: 5,
      revenue: 900,
    });
    expect(top[1]).toEqual({
      productId: 'a',
      name: 'a',
      quantity: 5,
      revenue: 500,
    });
  });
});
