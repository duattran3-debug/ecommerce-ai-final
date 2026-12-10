import type { SellerOrderStatus } from '@/types/api';

const NEXT: Record<SellerOrderStatus, SellerOrderStatus[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['packing', 'cancelled'],
  packing: ['shipping'],
  shipping: ['delivered'],
  delivered: [],
  cancelled: [],
};
export const CANCELLABLE: SellerOrderStatus[] = ['pending', 'confirmed'];

/** Statuses a seller may move to next (BR-06: no skipping). */
export const nextStatuses = (from: SellerOrderStatus): SellerOrderStatus[] => NEXT[from];
export const isCancellable = (s: SellerOrderStatus): boolean => CANCELLABLE.includes(s);
