import type { SellerStatus } from '../../common/types/seller.types';

export const SELLER_STATUSES: SellerStatus[] = ['pending', 'active', 'locked'];

// design 5.3:  pending -> active <-> locked   (everything else, including "to pending" and "same state", is invalid)
const ALLOWED: Record<SellerStatus, SellerStatus[]> = {
  pending: ['active'],
  active: ['locked'],
  locked: ['active'],
};

export const canTransition = (from: SellerStatus, to: SellerStatus): boolean => ALLOWED[from].includes(to);
