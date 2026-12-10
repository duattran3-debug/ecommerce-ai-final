import { Injectable } from '@nestjs/common';
import type { Prisma, Voucher } from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { CartService } from '../cart/cart.service';
import { PrismaService } from '../../prisma/prisma.service';
import type { CreateVoucherDto } from './dto/create-voucher.dto';

type Tx = Prisma.TransactionClient;

@Injectable()
export class VouchersService {
  constructor(private readonly prisma: PrismaService, private readonly cart: CartService) {}

  async list() {
    const now = new Date();
    return this.prisma.voucher.findMany({
      where: { isActive: true, validFrom: { lte: now }, OR: [{ validUntil: null }, { validUntil: { gte: now } }] },
      select: { code: true, name: true, type: true, value: true, minSubtotal: true, maxDiscount: true, validUntil: true },
      orderBy: { validUntil: 'asc' },
    });
  }

  async create(dto: CreateVoucherDto) {
    if (dto.type === 'percent' && dto.value > 100) throw new AppException(400, 'INVALID_VOUCHER', 'Percentage must be from 1 to 100');
    const validUntil = dto.validUntil ? new Date(dto.validUntil) : null;
    if (validUntil && (!Number.isFinite(validUntil.getTime()) || validUntil <= new Date())) throw new AppException(400, 'INVALID_VOUCHER', 'Expiry date must be in the future');
    try {
      return await this.prisma.voucher.create({
        data: { code: dto.code, name: dto.name, type: dto.type, value: dto.value, minSubtotal: dto.minSubtotal ?? 0, maxDiscount: dto.maxDiscount ?? null, usageLimit: dto.usageLimit ?? null, validUntil },
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') throw new AppException(409, 'VOUCHER_EXISTS', 'That voucher code already exists');
      throw error;
    }
  }

  async quote(userId: string, code: string) {
    const cart = await this.cart.getCart(userId);
    const voucher = await this.findValid(this.prisma, code, userId, cart.subtotal);
    return { code: voucher.code, name: voucher.name, subtotal: cart.subtotal, discountTotal: this.discount(voucher, cart.subtotal) };
  }

  /** Called inside order creation transaction; atomically claims limited uses and records one redemption per buyer. */
  async redeem(tx: Tx, userId: string, code: string, subtotal: number, orderId: string) {
    const voucher = await this.findValid(tx, code, userId, subtotal);
    const now = new Date();
    const update = await tx.voucher.updateMany({
      where: {
        id: voucher.id,
        isActive: true,
        validFrom: { lte: now },
        ...(voucher.usageLimit === null ? {} : { usedCount: { lt: voucher.usageLimit } }),
        OR: [{ validUntil: null }, { validUntil: { gte: now } }],
      },
      data: { usedCount: { increment: 1 } },
    });
    if (update.count !== 1) throw new AppException(409, 'VOUCHER_UNAVAILABLE', 'This voucher has just expired or reached its usage limit');
    const amount = this.discount(voucher, subtotal);
    await tx.voucherRedemption.create({ data: { voucherId: voucher.id, userId, orderId, amount } });
    return amount;
  }

  private async findValid(client: Pick<PrismaService, 'voucher' | 'voucherRedemption'> | Tx, code: string, userId: string, subtotal: number): Promise<Voucher> {
    const now = new Date();
    const voucher = await client.voucher.findUnique({ where: { code } });
    if (!voucher || !voucher.isActive || voucher.validFrom > now || (voucher.validUntil && voucher.validUntil < now) || (voucher.usageLimit !== null && voucher.usedCount >= voucher.usageLimit)) {
      throw new AppException(400, 'VOUCHER_UNAVAILABLE', 'Voucher is invalid, expired or fully redeemed');
    }
    if (subtotal < voucher.minSubtotal) throw new AppException(400, 'VOUCHER_MINIMUM_NOT_MET', `Order subtotal must be at least ${voucher.minSubtotal}`);
    const used = await client.voucherRedemption.findUnique({ where: { voucherId_userId: { voucherId: voucher.id, userId } }, select: { id: true } });
    if (used) throw new AppException(409, 'VOUCHER_ALREADY_USED', 'You have already used this voucher');
    return voucher;
  }

  private discount(voucher: Voucher, subtotal: number) {
    const raw = voucher.type === 'percent' ? Math.floor(subtotal * voucher.value / 100) : voucher.value;
    return Math.max(0, Math.min(subtotal, voucher.maxDiscount === null ? raw : Math.min(raw, voucher.maxDiscount)));
  }
}
