import type { OverallOrderStatus, SellerOrderStatus } from './orders.types';

/** Overall order status is derived: all delivered -> completed; all cancelled -> cancelled; otherwise processing. */
export function deriveOrderStatus(
  statuses: readonly SellerOrderStatus[],
): OverallOrderStatus {
  if (statuses.length === 0) return 'processing';
  if (statuses.every((s) => s === 'delivered')) return 'completed';
  if (statuses.every((s) => s === 'cancelled')) return 'cancelled';
  return 'processing';
}
