import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { buildRange, DashboardRange, sumByDay } from './dashboard.range';
import {
  gmvOf,
  ordersByStatus,
  revenueOf,
  SellerOrderRow,
} from './dashboard.metrics';

@Injectable()
export class AdminDashboardService {
  constructor(private readonly prisma: PrismaService) {}

  /** users / shops are all-time counts; orders, gmv, revenue and the lists cover the selected range. */
  async get(range: DashboardRange, now: Date = new Date()) {
    const window = buildRange(range, now);
    const [users, activeSellers, pendingSellers, orderCount, rows] =
      await Promise.all([
        this.prisma.user.count(),
        this.prisma.sellerProfile.count({ where: { status: 'active' } }),
        this.prisma.sellerProfile.count({ where: { status: 'pending' } }),
        this.prisma.order.count({ where: { createdAt: { gte: window.from } } }),
        this.prisma.sellerOrder.findMany({
          where: { createdAt: { gte: window.from } },
          select: {
            sellerId: true,
            status: true,
            subtotal: true,
            createdAt: true,
          },
        }) as Promise<SellerOrderRow[]>,
      ]);

    const delivered = rows.filter((r) => r.status === 'delivered');
    const perShop = new Map<string, { revenue: number; orders: number }>();
    for (const r of delivered) {
      const cur = perShop.get(r.sellerId) ?? { revenue: 0, orders: 0 };
      cur.revenue += r.subtotal;
      cur.orders += 1;
      perShop.set(r.sellerId, cur);
    }
    const top = [...perShop.entries()]
      .sort((a, b) => b[1].revenue - a[1].revenue || a[0].localeCompare(b[0]))
      .slice(0, 5);
    const shops = top.length
      ? ((await this.prisma.sellerProfile.findMany({
          where: { id: { in: top.map(([id]) => id) } },
          select: { id: true, shopName: true },
        })) as { id: string; shopName: string }[])
      : [];
    const nameOf = new Map(shops.map((s) => [s.id, s.shopName]));

    return {
      range,
      from: window.days[0],
      to: window.days[window.days.length - 1],
      totals: {
        users,
        activeSellers,
        pendingSellers,
        orders: orderCount,
        gmv: gmvOf(rows),
        revenue: revenueOf(rows),
      },
      ordersByStatus: ordersByStatus(rows), // counted per SELLER order (one checkout can create several)
      revenueByDay: sumByDay(
        delivered,
        window.days,
        (r) => r.createdAt,
        (r) => r.subtotal,
      ),
      topShops: top.map(([sellerId, v]) => ({
        sellerId,
        shopName: nameOf.get(sellerId) ?? '',
        revenue: v.revenue,
        orders: v.orders,
      })),
    };
  }
}
