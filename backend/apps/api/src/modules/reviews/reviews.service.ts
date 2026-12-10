import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { PrismaService } from '../../prisma/prisma.service';
import { CatalogService } from '../catalog/catalog.service';
import { CreateReviewDto } from './dto/create-review.dto';

const MAX_PAGE_SIZE = 50;

@Injectable()
export class ReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogService,
  ) {}

  async list(productId: string, page = 1, limit = 20) {
    await this.catalog.findOnePublic(productId);
    const safePage = Math.max(1, Math.floor(page) || 1);
    const safeLimit = Math.min(
      MAX_PAGE_SIZE,
      Math.max(1, Math.floor(limit) || 20),
    );
    const where = { productId };
    const [total, rows] = await Promise.all([
      this.prisma.review.count({ where }),
      this.prisma.review.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
        select: {
          id: true,
          rating: true,
          comment: true,
          createdAt: true,
          user: { select: { fullName: true } },
        },
      }),
    ]);
    return {
      data: rows,
      meta: { page: safePage, limit: safeLimit, total },
    };
  }

  async eligible(userId: string, productId: string) {
    const sellerOrders = await this.prisma.sellerOrder.findMany({
      where: { status: 'delivered', order: { userId } },
      select: { id: true },
    });
    if (!sellerOrders.length) return { orderItems: [] };
    const rows = await this.prisma.orderItem.findMany({
      where: {
        productId,
        sellerOrderId: { in: sellerOrders.map((row) => row.id) },
      },
      select: { id: true, review: { select: { id: true } } },
      orderBy: { createdAt: 'desc' },
    });
    return {
      orderItems: rows.filter((row) => !row.review).map((row) => row.id),
    };
  }

  async create(userId: string, dto: CreateReviewDto) {
    const sellerOrders = await this.prisma.sellerOrder.findMany({
      where: { status: 'delivered', order: { userId } },
      select: { id: true },
    });
    const item = sellerOrders.length
      ? await this.prisma.orderItem.findFirst({
          where: {
            id: dto.orderItemId,
            sellerOrderId: { in: sellerOrders.map((row) => row.id) },
          },
          select: { id: true, productId: true },
        })
      : null;
    if (!item) {
      throw new AppException(
        403,
        'REVIEW_NOT_ELIGIBLE',
        'Only the customer who received a delivered product can review it',
      );
    }

    try {
      const review = await this.prisma.$transaction(async (tx) => {
        const created = await tx.review.create({
          data: {
            userId,
            productId: item.productId,
            orderItemId: item.id,
            rating: dto.rating,
            comment: dto.comment?.trim() || null,
          },
          select: {
            id: true,
            productId: true,
            rating: true,
            comment: true,
            createdAt: true,
          },
        });
        const average = await tx.review.aggregate({
          where: { productId: item.productId },
          _avg: { rating: true },
        });
        await tx.product.update({
          where: { id: item.productId },
          data: { ratingAvg: average._avg.rating ?? 0 },
        });
        return created;
      });
      return review;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new AppException(
          409,
          'REVIEW_ALREADY_EXISTS',
          'This delivered item has already been reviewed',
        );
      }
      throw error;
    }
  }
}
