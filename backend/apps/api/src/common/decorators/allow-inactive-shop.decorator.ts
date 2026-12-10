import { SetMetadata } from '@nestjs/common';

export const ALLOW_INACTIVE_SHOP_KEY = 'allowInactiveShop';

/** SellerGuard requires an ACTIVE shop by default; use this only on endpoints a pending/locked shop may still call. */
export const AllowInactiveShop = () => SetMetadata(ALLOW_INACTIVE_SHOP_KEY, true);
