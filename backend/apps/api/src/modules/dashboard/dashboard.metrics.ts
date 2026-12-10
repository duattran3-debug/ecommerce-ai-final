import { SELLER_ORDER_STATUSES } from '../orders/order-state';
import type { SellerOrderStatus } from '../orders/orders.types';

// Pure aggregation over seller_orders rows. ONE definition of every number, shared by the seller and the admin
// dashboards, so the two can never disagree.
//   revenue        = sum(subtotal) of DELIVERED seller orders          (money actually earned; shipping excluded)
//   pendingRevenue = sum(subtotal) of pending|confirmed|packing|shipping (still in progress)
//   gmv            = sum(subtotal) of every seller order that is NOT cancelled
// Rows are those CREATED inside the selected range.

export interface SellerOrderRow {
  sellerId: string;
  status: SellerOrderStatus;
  subtotal: number;
  createdAt: Date;
}

const IN_PROGRESS: readonly SellerOrderStatus[] = [
  'pending',
  'confirmed',
  'packing',
  'shipping',
];

const sum = (
  rows: SellerOrderRow[],
  pick: (r: SellerOrderRow) => boolean,
): number => rows.reduce((n, r) => (pick(r) ? n + r.subtotal : n), 0);

export const revenueOf = (rows: SellerOrderRow[]): number =>
  sum(rows, (r) => r.status === 'delivered');
export const pendingRevenueOf = (rows: SellerOrderRow[]): number =>
  sum(rows, (r) => IN_PROGRESS.includes(r.status));
export const gmvOf = (rows: SellerOrderRow[]): number =>
  sum(rows, (r) => r.status !== 'cancelled');

/** All six statuses, zero-filled. */
export function ordersByStatus(
  rows: SellerOrderRow[],
): Record<SellerOrderStatus, number> {
  const out = Object.fromEntries(
    SELLER_ORDER_STATUSES.map((s) => [s, 0]),
  ) as Record<SellerOrderStatus, number>;
  for (const r of rows) out[r.status] += 1;
  return out;
}

export interface ItemRow {
  productId: string;
  productNameSnapshot: string;
  quantity: number;
  lineTotal: number;
}
export interface TopProduct {
  productId: string;
  name: string;
  quantity: number;
  revenue: number;
}

/** Best sellers by units sold (ties: higher revenue, then id for a stable order). */
export function topProducts(items: ItemRow[], limit = 5): TopProduct[] {
  const acc = new Map<string, TopProduct>();
  for (const i of items) {
    const cur = acc.get(i.productId) ?? {
      productId: i.productId,
      name: i.productNameSnapshot,
      quantity: 0,
      revenue: 0,
    };
    cur.quantity += i.quantity;
    cur.revenue += i.lineTotal;
    acc.set(i.productId, cur);
  }
  return [...acc.values()]
    .sort(
      (a, b) =>
        b.quantity - a.quantity ||
        b.revenue - a.revenue ||
        a.productId.localeCompare(b.productId),
    )
    .slice(0, limit);
}
