import type { SellerOrderStatus } from './orders.types';

export const SELLER_ORDER_STATUSES: readonly SellerOrderStatus[] = [
  'pending',
  'confirmed',
  'packing',
  'shipping',
  'delivered',
  'cancelled',
];

// design 5.3: pending -> confirmed -> packing -> shipping -> delivered; pending|confirmed -> cancelled. No skipping (BR-06).
const ALLOWED: Record<SellerOrderStatus, readonly SellerOrderStatus[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['packing', 'cancelled'],
  packing: ['shipping'],
  shipping: ['delivered'],
  delivered: [],
  cancelled: [],
};

export const canTransition = (
  from: SellerOrderStatus,
  to: SellerOrderStatus,
): boolean => ALLOWED[from].includes(to);

/** Statuses a seller order can still be cancelled from (customer, seller and failed payment all use this). */
export const CANCELLABLE_STATUSES: readonly SellerOrderStatus[] = [
  'pending',
  'confirmed',
];
