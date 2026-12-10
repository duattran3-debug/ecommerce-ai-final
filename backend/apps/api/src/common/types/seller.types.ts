export type SellerStatus = 'pending' | 'active' | 'locked';

/** What @CurrentSeller() returns: the shop of the logged-in seller (loaded from the DB by SellerGuard). */
export interface SellerContext {
  id: string; // seller_profiles.id  -> use as products.seller_id / seller_orders.seller_id
  userId: string;
  shopName: string;
  province: string;
  status: SellerStatus;
}
