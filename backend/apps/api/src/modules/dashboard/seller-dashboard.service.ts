import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { SellerContext } from '../../common/types/seller.types';
import { buildRange, DashboardRange, sumByDay } from './dashboard.range';
import {
  ItemRow,
  ordersByStatus,
  pendingRevenueOf,
  revenueOf,
  SellerOrderRow,
  topProducts,
} from './dashboard.metrics';

export const LOW_STOCK_THRESHOLD = 5;
export const LOW_STOCK_LIMIT = 10;

@Injectable()
export class SellerDashboardService {
  constructor(private readonly prisma: PrismaService) {}

  /** Every query is scoped by shop.id (from the guard), so a seller can only ever aggregate their own rows. */
  async get(
    shop: SellerContext,
    range: DashboardRange,
    now: Date = new Date(),
  ) {
    const window = buildRange(range, now);
    const orders = (await this.prisma.sellerOrder.findMany({
      where: { sellerId: shop.id, createdAt: { gte: window.from } },
      select: {
        id: true,
        sellerId: true,
        status: true,
        subtotal: true,
        createdAt: true,
      },
    })) as (SellerOrderRow & { id: string })[];

    // cancelled orders did not sell anything
    const soldIds = orders
      .filter((o) => o.status !== 'cancelled')
      .map((o) => o.id);
    const [items, lowStock] = await Promise.all([
      soldIds.length
        ? (this.prisma.orderItem.findMany({
            where: { sellerOrderId: { in: soldIds } },
            select: {
              productId: true,
              productNameSnapshot: true,
              quantity: true,
              lineTotal: true,
            },
          }) as Promise<ItemRow[]>)
        : Promise.resolve([] as ItemRow[]),
      this.prisma.product.findMany({
        where: {
          sellerId: shop.id,
          deletedAt: null,
          status: 'active',
          stockQty: { lte: LOW_STOCK_THRESHOLD },
        },
        orderBy: { stockQty: 'asc' },
        take: LOW_STOCK_LIMIT,
        select: { id: true, name: true, stockQty: true },
      }) as Promise<{ id: string; name: string; stockQty: number }[]>,
    ]);

    const delivered = orders.filter((o) => o.status === 'delivered');
    return {
      range,
      from: window.days[0],
      to: window.days[window.days.length - 1],
      totals: {
        revenue: revenueOf(orders),
        pendingRevenue: pendingRevenueOf(orders),
        orders: orders.length,
        ordersByStatus: ordersByStatus(orders),
      },
      revenueByDay: sumByDay(
        delivered,
        window.days,
        (o) => o.createdAt,
        (o) => o.subtotal,
      ),
      topProducts: topProducts(items, 5),
      lowStock,
    };
  }
}
