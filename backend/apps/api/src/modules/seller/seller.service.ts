import { Injectable, NotFoundException } from '@nestjs/common';
import { AppException } from '../../common/errors/app.exception';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RegisterSellerDto } from './dto/register-seller.dto';
import { UpdateShopDto } from './dto/update-shop.dto';

@Injectable()
export class SellerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** A customer applies to open a shop. It stays 'pending' (and the user stays a customer) until an admin approves. */
  async register(userId: string, dto: RegisterSellerDto) {
    const existing = await this.prisma.sellerProfile.findUnique({ where: { userId }, select: { id: true } });
    if (existing) throw new AppException(409, 'SELLER_PROFILE_EXISTS', 'You already have a shop application');

    return this.prisma.$transaction(async (tx) => {
      const profile = await tx.sellerProfile.create({
        data: {
          userId,
          shopName: dto.shopName,
          description: dto.description ?? null,
          province: dto.province,
          status: 'pending',
        },
      });
      await this.audit.log(
        { actorId: userId, actorType: 'user', action: 'seller.registered', entity: 'seller_profile', entityId: profile.id, detail: { shopName: dto.shopName, province: dto.province } },
        tx,
      );
      return profile;
    });
  }

  async getProfile(userId: string) {
    const profile = await this.prisma.sellerProfile.findUnique({ where: { userId } });
    if (!profile) throw new NotFoundException('You do not have a shop yet');
    return profile;
  }

  async updateProfile(userId: string, dto: UpdateShopDto) {
    const current = await this.getProfile(userId);
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.sellerProfile.update({
        where: { id: current.id },
        data: { shopName: dto.shopName, description: dto.description, province: dto.province },
      });
      await this.audit.log(
        { actorId: userId, actorType: 'user', action: 'seller.profile_updated', entity: 'seller_profile', entityId: current.id, detail: { fields: Object.keys(dto) } },
        tx,
      );
      return updated;
    });
  }
}
