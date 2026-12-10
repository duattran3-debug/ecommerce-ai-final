import { Injectable, NotFoundException } from '@nestjs/common';
import { Paginated, paginate } from '../../common/dto/pagination.dto';
import { AppException } from '../../common/errors/app.exception';
import type { SellerContext } from '../../common/types/seller.types';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type {
  ListSellerOrdersQuery,
  UpdateSellerOrderStatusDto,
} from './dto/seller-order.dto';
import { OrderLifecycleService } from './order-lifecycle.service';
import { canTransition } from './order-state';
import type {
  OrderItemRow,
  OrderRow,
  PaymentRow,
  SellerOrderRow,
} from './orders.rows';
import type {
  OrderItemView,
  PaymentMethod,
  PaymentStatus,
  SellerOrderStatus,
} from './orders.types';

export interface SellerOrderDetail {
  id: string;
  orderId: string;
  status: SellerOrderStatus;
  subtotal: number;
  note: string | null; // cancel reason
  createdAt: Date;
  items: OrderItemView[]; // ONLY this shop's items
  shippingAddress: unknown; // snapshot taken at checkout
  payment: { method: PaymentMethod; status: PaymentStatus } | null;
  shipment: { carrier: string; trackingNumber: string; trackingUrl: string | null } | null;
}

/** Everything here is scoped by seller_orders.seller_id = the caller's shop: someone else's id is a 404 (BR-01). */
@Injectable()
export class SellerOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly lifecycle: OrderLifecycleService,
    private readonly audit: AuditService,
  ) {}

  async list(
    shop: SellerContext,
    q: ListSellerOrdersQuery,
  ): Promise<Paginated<SellerOrderDetail>> {
    const where = {
      sellerId: shop.id,
      ...(q.status ? { status: q.status } : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.sellerOrder.count({ where }),
      this.prisma.sellerOrder.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: q.skip,
        take: q.limit,
      }) as Promise<SellerOrderRow[]>,
    ]);
    return paginate(await this.toDetails(rows), total, q);
  }

  async findOne(shop: SellerContext, id: string): Promise<SellerOrderDetail> {
    const row = (await this.prisma.sellerOrder.findFirst({
      where: { id, sellerId: shop.id },
    })) as SellerOrderRow | null;
    if (!row) throw new NotFoundException('Order not found');
    return (await this.toDetails([row]))[0];
  }

  async changeStatus(
    shop: SellerContext,
    id: string,
    dto: UpdateSellerOrderStatusDto,
  ): Promise<SellerOrderDetail> {
    const so = (await this.prisma.sellerOrder.findFirst({
      where: { id, sellerId: shop.id },
    })) as SellerOrderRow | null;
    if (!so) throw new NotFoundException('Order not found');
    const from = so.status;
    const to = dto.status;
    if (!canTransition(from, to)) {
      throw new AppException(
        409,
        'INVALID_TRANSITION',
        `Cannot change an order from ${from} to ${to}`,
        { from, to },
      );
    }
    const reason = dto.reason?.trim() || undefined;
    if (to === 'cancelled' && !reason)
      throw new AppException(
        400,
        'REASON_REQUIRED',
        'A reason is required to cancel an order',
      );
    const carrier = dto.carrier?.trim();
    const trackingNumber = dto.trackingNumber?.trim();
    if (to === 'shipping' && (!carrier || !trackingNumber))
      throw new AppException(400, 'TRACKING_REQUIRED', 'Carrier and tracking number are required to ship an order');
    const trackingUrl = dto.trackingUrl?.trim();
    if (trackingUrl && !/^https:\/\//i.test(trackingUrl))
      throw new AppException(400, 'INVALID_TRACKING_URL', 'Tracking URL must use HTTPS');

    const order = (await this.prisma.order.findUnique({
      where: { id: so.orderId },
    })) as OrderRow;
    const paymentChange = await this.prisma.$transaction(async (tx) => {
      await this.lifecycle.lockOrder(tx, so.orderId);
      if (to === 'cancelled') {
        const done = await this.lifecycle.cancelSellerOrders(tx, {
          orderId: so.orderId,
          sellerOrderIds: [id],
          sellerId: shop.id,
          note: reason ?? null,
        });
        if (done.length !== 1)
          throw new AppException(
            409,
            'INVALID_TRANSITION',
            'The order status changed meanwhile, please reload',
            { from, to },
          );
      } else {
        // conditional on the status we validated: a parallel change makes this match 0 rows
        const { count } = await tx.sellerOrder.updateMany({
          where: { id, sellerId: shop.id, status: from },
          data: { status: to },
        });
        if (count !== 1)
          throw new AppException(
            409,
            'INVALID_TRANSITION',
            'The order status changed meanwhile, please reload',
            { from, to },
          );
        if (to === 'shipping') {
          await tx.shipment.upsert({
            where: { sellerOrderId: id },
            create: { sellerOrderId: id, carrier: carrier!, trackingNumber: trackingNumber!, trackingUrl: trackingUrl ?? null },
            update: { carrier: carrier!, trackingNumber: trackingNumber!, trackingUrl: trackingUrl ?? null },
          });
        }
      }
      const change = await this.lifecycle.syncPayment(tx, so.orderId);
      await this.audit.log(
        {
          actorId: shop.userId,
          actorType: 'user',
          action: 'order.status_changed',
          entity: 'seller_order',
          entityId: id,
          detail: { from, to, ...(reason ? { reason } : {}) },
        },
        tx as never,
      );
      return change;
    });

    await this.lifecycle.emitStatusChanged({
      orderId: so.orderId,
      sellerOrderId: id,
      sellerId: shop.id,
      customerId: order.userId,
      from,
      to,
      actor: 'seller',
      ...(reason ? { reason } : {}),
    });
    if (paymentChange)
      this.lifecycle.emitPaymentUpdated({
        orderId: so.orderId,
        customerId: order.userId,
        ...paymentChange,
      });
    return this.findOne(shop, id);
  }

  private async toDetails(
    rows: SellerOrderRow[],
  ): Promise<SellerOrderDetail[]> {
    if (rows.length === 0) return [];
    const orderIds = [...new Set(rows.map((r) => r.orderId))];
    const [orders, items, payments, shipments] = await Promise.all([
      this.prisma.order.findMany({
        where: { id: { in: orderIds } },
      }) as Promise<OrderRow[]>,
      this.prisma.orderItem.findMany({
        where: { sellerOrderId: { in: rows.map((r) => r.id) } },
        orderBy: { createdAt: 'asc' },
      }) as Promise<OrderItemRow[]>,
      this.prisma.payment.findMany({
        where: { orderId: { in: orderIds } },
        orderBy: { createdAt: 'desc' },
      }) as Promise<PaymentRow[]>,
      this.prisma.shipment.findMany({ where: { sellerOrderId: { in: rows.map((r) => r.id) } } }),
    ]);
    return rows.map((r) => {
      const order = orders.find((o) => o.id === r.orderId);
      const pay = payments.find((p) => p.orderId === r.orderId);
      return {
        id: r.id,
        orderId: r.orderId,
        status: r.status,
        subtotal: r.subtotal,
        note: r.note,
        createdAt: r.createdAt,
        items: items
          .filter((i) => i.sellerOrderId === r.id)
          .map((i): OrderItemView => ({
            id: i.id,
            productId: i.productId,
            name: i.productNameSnapshot,
            unitPrice: i.unitPriceSnapshot,
            quantity: i.quantity,
            lineTotal: i.lineTotal,
          })),
        shippingAddress: order?.addressSnapshot ?? null,
        payment: pay ? { method: pay.method, status: pay.status } : null,
        shipment: shipments.find((shipment) => shipment.sellerOrderId === r.id) ?? null,
      };
    });
  }
}
