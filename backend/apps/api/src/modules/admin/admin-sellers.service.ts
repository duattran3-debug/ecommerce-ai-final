import { Injectable, NotFoundException } from '@nestjs/common';
import { AppException } from '../../common/errors/app.exception';
import { paginate } from '../../common/dto/pagination.dto';
import type { SellerStatus } from '../../common/types/seller.types';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { PUBLIC_USER_SELECT } from '../users/user.select';
import { ListSellersQuery } from './dto/admin-queries.dto';
import { canTransition } from './seller-status';

@Injectable()
export class AdminSellersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(q: ListSellersQuery) {
    const where = { status: q.status };
    const [data, total] = await Promise.all([
      this.prisma.sellerProfile.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: q.skip,
        take: q.limit,
        select: {
          id: true, shopName: true, description: true, province: true, status: true, approvedAt: true, createdAt: true,
          user: { select: PUBLIC_USER_SELECT },
        },
      }),
      this.prisma.sellerProfile.count({ where }),
    ]);
    return paginate(data, total, q);
  }

  async changeStatus(adminId: string, sellerId: string, to: SellerStatus) {
    const shop = await this.prisma.sellerProfile.findUnique({ where: { id: sellerId } });
    if (!shop) throw new NotFoundException('Shop not found');
    const from = shop.status as SellerStatus;
    if (!canTransition(from, to)) {
      throw new AppException(409, 'INVALID_STATUS_TRANSITION', `Cannot change shop status from ${from} to ${to}`, { from, to });
    }

    return this.prisma.$transaction(async (tx) => {
      // Conditional update: if two admins act at once, only one wins and the other gets 409.
      const { count } = await tx.sellerProfile.updateMany({
        where: { id: sellerId, status: from },
        data: { status: to, ...(from === 'pending' ? { approvedAt: new Date() } : {}) },
      });
      if (count === 0) throw new AppException(409, 'INVALID_STATUS_TRANSITION', 'Shop status changed meanwhile, reload and retry');

      // First approval promotes the owner. The user must call /auth/refresh to receive a token with the new role.
      const firstApproval = from === 'pending' && to === 'active';
      if (firstApproval) await tx.user.updateMany({ where: { id: shop.userId, role: 'customer' }, data: { role: 'seller' } });

      await this.audit.log(
        { actorId: adminId, actorType: 'user', action: 'seller.status_changed', entity: 'seller_profile', entityId: sellerId, detail: { from, to, roleGranted: firstApproval } },
        tx,
      );
      return tx.sellerProfile.findUnique({ where: { id: sellerId } });
    });
  }
}
