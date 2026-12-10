import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AppException } from '../errors/app.exception';
import { PrismaService } from '../../prisma/prisma.service';
import { ALLOW_INACTIVE_SHOP_KEY } from '../decorators/allow-inactive-shop.decorator';
import type { AuthUser } from '../types/auth.types';
import type { SellerContext, SellerStatus } from '../types/seller.types';

/**
 * Use AFTER JwtAuthGuard:  @UseGuards(JwtAuthGuard, SellerGuard)
 *  1. token role must be 'seller'
 *  2. loads the shop of this user and attaches it as req.seller (read it with @CurrentSeller())
 *  3. the shop must be ACTIVE (403 SHOP_NOT_ACTIVE) unless the handler/class has @AllowInactiveShop()
 * Secure by default: a new seller endpoint cannot be reached by a pending/locked shop by forgetting a decorator.
 */
@Injectable()
export class SellerGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<{ user?: AuthUser; seller?: SellerContext }>();
    if (req.user?.role !== 'seller') {
      throw new ForbiddenException('Seller role required (if your shop was just approved, call /auth/refresh)');
    }
    const shop = await this.prisma.sellerProfile.findUnique({ where: { userId: req.user.id } });
    if (!shop) throw new AppException(403, 'SHOP_NOT_FOUND', 'This account has no shop');

    const allowInactive = this.reflector.getAllAndOverride<boolean | undefined>(ALLOW_INACTIVE_SHOP_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (!allowInactive && shop.status !== 'active') {
      throw new AppException(403, 'SHOP_NOT_ACTIVE', 'Your shop is not active');
    }
    req.seller = {
      id: shop.id,
      userId: shop.userId,
      shopName: shop.shopName,
      province: shop.province,
      status: shop.status as SellerStatus,
    };
    return true;
  }
}
