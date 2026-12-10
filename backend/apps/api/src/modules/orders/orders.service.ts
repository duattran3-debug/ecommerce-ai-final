import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { SHIPPING_FEE_PER_SELLER_ORDER } from '../../config/order.constants';
import { AppException } from '../../common/errors/app.exception';
import { Paginated, paginate } from '../../common/dto/pagination.dto';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { OrderLifecycleService } from './order-lifecycle.service';
import { CartService } from '../cart/cart.service';
import type { CartLine } from '../cart/cart.types';
import type { CreateOrderDto } from './dto/create-order.dto';
import { deriveOrderStatus } from './order-status';
import { VouchersService } from '../vouchers/vouchers.service';
import type {
  OrderItemRow,
  OrderRow,
  PaymentRow,
  SellerOrderRow,
} from './orders.rows';
import {
  ORDER_CREATED,
  OrderCreatedEvent,
  OrderDetail,
  OrderListItem,
  OrderItemView,
  SellerOrderView,
} from './orders.types';

interface ProductRow {
  id: string;
  sellerId: string;
  name: string;
  price: number;
  status: string;
  deletedAt: Date | null;
}

type CheckoutLine = CartLine & { sellerId: string };

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cart: CartService,
    private readonly events: EventEmitter2,
    private readonly lifecycle: OrderLifecycleService,
    private readonly audit: AuditService,
    private readonly vouchers: VouchersService,
  ) {}

  /**
   * Checkout (design 6.1). The client sends ONLY addressId + paymentMethod; items and prices come from the DB.
   * Everything that changes data runs in ONE transaction; any failure rolls it all back (stock included).
   */
  async create(userId: string, dto: CreateOrderDto): Promise<OrderDetail> {
    const address = await this.prisma.address.findFirst({
      where: { id: dto.addressId, userId },
    });
    if (!address) throw new NotFoundException('Address not found'); // someone else's address == missing

    // Fast, friendly pre-validation on the current cart. The transaction below re-checks everything that matters.
    const view = await this.cart.getCart(userId);
    if (view.itemCount === 0)
      throw new AppException(400, 'CART_EMPTY', 'Your cart is empty');
    const lines: CheckoutLine[] = view.groups.flatMap((g) =>
      g.items.map((i) => ({ ...i, sellerId: g.seller.id })),
    );
    for (const l of lines) {
      if (l.unavailable)
        throw new AppException(
          409,
          'PRODUCT_UNAVAILABLE',
          'A product in your cart is no longer available',
          { productId: l.productId },
        );
      if (l.insufficientStock)
        throw new AppException(409, 'OUT_OF_STOCK', 'Not enough stock', {
          productId: l.productId,
          available: l.stockQty,
        });
    }
    const cartRow = await this.prisma.cart.findUnique({ where: { userId } });
    if (!cartRow)
      throw new AppException(400, 'CART_EMPTY', 'Your cart is empty');

    const addressSnapshot = {
      receiverName: address.receiverName,
      phone: address.phone,
      line1: address.line1,
      ward: address.ward,
      district: address.district,
      city: address.city,
    };
    // Lock rows in a fixed order (by product id) so two checkouts can never deadlock each other.
    const ordered = [...lines].sort((a, b) =>
      a.productId < b.productId ? -1 : a.productId > b.productId ? 1 : 0,
    );

    const created = await this.prisma.$transaction(async (tx) => {
      // 1. Claim the cart lines. If a parallel checkout (or a cart edit) already took them, 0 rows -> abort.
      for (const l of ordered) {
        const { count } = await tx.cartItem.deleteMany({
          where: { id: l.id, cartId: cartRow.id, quantity: l.quantity },
        });
        if (count !== 1)
          throw new AppException(
            409,
            'CART_CHANGED',
            'Your cart changed, please review it and try again',
          );
      }

      // 2. Conditional stock decrement: the DB, not our code, guarantees stock never goes below 0 (NFR-02).
      const snapshots = new Map<string, ProductRow>();
      for (const l of ordered) {
        const affected =
          await tx.$executeRaw`UPDATE products SET stock_qty = stock_qty - ${l.quantity}::int WHERE id = ${l.productId}::uuid AND stock_qty >= ${l.quantity}::int`;
        if (affected !== 1)
          throw new AppException(409, 'OUT_OF_STOCK', 'Not enough stock', {
            productId: l.productId,
          });
        // The row is now locked by us: this read is the price/state we sell at (BR-04 snapshot source).
        const p = (await tx.product.findUnique({
          where: { id: l.productId },
        })) as ProductRow | null;
        const shop = p
          ? await tx.sellerProfile.findUnique({
              where: { id: p.sellerId },
              select: { status: true },
            })
          : null;
        if (
          !p ||
          p.status !== 'active' ||
          p.deletedAt ||
          shop?.status !== 'active'
        ) {
          throw new AppException(
            409,
            'PRODUCT_UNAVAILABLE',
            'A product in your cart is no longer available',
            { productId: l.productId },
          );
        }
        snapshots.set(l.productId, p);
      }

      // 3. Group by seller, compute every amount on the backend.
      const bySeller = new Map<string, CheckoutLine[]>();
      for (const l of lines)
        bySeller.set(l.sellerId, [...(bySeller.get(l.sellerId) ?? []), l]);
      const price = (l: CheckoutLine) =>
        (snapshots.get(l.productId) as ProductRow).price;
      const sellerSubtotal = (ls: CheckoutLine[]) =>
        ls.reduce((n, l) => n + price(l) * l.quantity, 0);
      const subtotal = [...bySeller.values()].reduce(
        (n, ls) => n + sellerSubtotal(ls),
        0,
      );
      const shippingFee = SHIPPING_FEE_PER_SELLER_ORDER * bySeller.size;

      let order = (await tx.order.create({
        data: {
          userId,
          addressSnapshot,
          subtotal,
          discountTotal: 0,
          shippingFee,
          grandTotal: subtotal + shippingFee,
          paymentStatus: 'pending',
        },
      })) as OrderRow;

      const discountTotal = dto.voucherCode
        ? await this.vouchers.redeem(tx, userId, dto.voucherCode, subtotal, order.id)
        : 0;
      const grandTotal = subtotal - discountTotal + shippingFee;
      if (discountTotal > 0) {
        order = (await tx.order.update({
          where: { id: order.id },
          data: { discountTotal, grandTotal },
        })) as OrderRow;
      }

      const sellerOrders: { id: string; sellerId: string; subtotal: number }[] =
        [];
      for (const [sellerId, ls] of bySeller) {
        const so = (await tx.sellerOrder.create({
          data: {
            orderId: order.id,
            sellerId,
            status: 'pending',
            subtotal: sellerSubtotal(ls),
          },
        })) as SellerOrderRow;
        await tx.orderItem.createMany({
          data: ls.map((l) => {
            const p = snapshots.get(l.productId) as ProductRow;
            return {
              sellerOrderId: so.id,
              productId: l.productId,
              productNameSnapshot: p.name,
              unitPriceSnapshot: p.price,
              quantity: l.quantity,
              lineTotal: p.price * l.quantity,
            };
          }),
        });
        sellerOrders.push({ id: so.id, sellerId, subtotal: so.subtotal });
      }

      await tx.payment.create({
        data: {
          orderId: order.id,
          method: dto.paymentMethod,
          amount: grandTotal,
          status: 'pending',
        },
      });
      return { orderId: order.id, grandTotal, sellerOrders };
    });

    // After commit: a failing listener must never affect the order (design 6.1 step 7).
    const event: OrderCreatedEvent = { userId, ...created };
    try {
      this.events.emit(ORDER_CREATED, event);
    } catch (e) {
      this.logger.warn(
        `${ORDER_CREATED} listener failed: ${(e as Error).message}`,
      );
    }
    return this.findOne(userId, created.orderId);
  }

  /**
   * Customer cancels: every seller order still pending/confirmed is cancelled and its stock restored (6.3).
   * 409 NOT_CANCELLABLE if none is. A fully cancelled PAID order becomes refunded (simulated).
   */
  async cancel(
    userId: string,
    id: string,
    reason?: string,
  ): Promise<OrderDetail> {
    const order = (await this.prisma.order.findFirst({
      where: { id, userId },
    })) as OrderRow | null;
    if (!order) throw new NotFoundException('Order not found');
    const note = reason?.trim() || 'Cancelled by customer';
    const before = new Map(
      (
        (await this.prisma.sellerOrder.findMany({
          where: { orderId: id },
        })) as SellerOrderRow[]
      ).map((s) => [s.id, s.status] as const),
    );

    const { cancelled, paymentChange } = await this.prisma.$transaction(
      async (tx) => {
        await this.lifecycle.lockOrder(tx, id);
        const done = await this.lifecycle.cancelSellerOrders(tx, {
          orderId: id,
          note,
        });
        if (done.length === 0) {
          throw new AppException(
            409,
            'NOT_CANCELLABLE',
            'Only orders that are pending or confirmed can be cancelled',
          );
        }
        const change = await this.lifecycle.syncPayment(tx, id);
        await this.audit.log(
          {
            actorId: userId,
            actorType: 'user',
            action: 'order.cancelled_by_customer',
            entity: 'order',
            entityId: id,
            detail: { sellerOrders: done, reason: note },
          },
          tx as never,
        );
        return { cancelled: done, paymentChange: change };
      },
    );

    const sos = (await this.prisma.sellerOrder.findMany({
      where: { id: { in: cancelled } },
    })) as SellerOrderRow[];
    for (const so of sos) {
      await this.lifecycle.emitStatusChanged({
        orderId: id,
        sellerOrderId: so.id,
        sellerId: so.sellerId,
        customerId: userId,
        from: before.get(so.id) ?? 'pending',
        to: 'cancelled',
        actor: 'customer',
        reason: note,
      });
    }
    if (paymentChange)
      this.lifecycle.emitPaymentUpdated({
        orderId: id,
        customerId: userId,
        ...paymentChange,
      });
    return this.findOne(userId, id);
  }

  async list(
    userId: string,
    paging: { page: number; limit: number; skip: number },
  ): Promise<Paginated<OrderListItem>> {
    const where = { userId };
    const [total, orders] = await Promise.all([
      this.prisma.order.count({ where }),
      this.prisma.order.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: paging.skip,
        take: paging.limit,
      }) as Promise<OrderRow[]>,
    ]);
    const sellerOrders = orders.length
      ? ((await this.prisma.sellerOrder.findMany({
          where: { orderId: { in: orders.map((o) => o.id) } },
        })) as SellerOrderRow[])
      : [];
    const data = orders.map((o) => {
      const sos = sellerOrders.filter((s) => s.orderId === o.id);
      return {
        id: o.id,
        status: deriveOrderStatus(sos.map((s) => s.status)),
        grandTotal: o.grandTotal,
        paymentStatus: o.paymentStatus,
        sellerOrderCount: sos.length,
        createdAt: o.createdAt,
      };
    });
    return paginate(data, total, paging);
  }

  /** Own order only: another customer's id is a 404. */
  async findOne(userId: string, id: string): Promise<OrderDetail> {
    const order = (await this.prisma.order.findFirst({
      where: { id, userId },
    })) as OrderRow | null;
    if (!order) throw new NotFoundException('Order not found');

    const sos = (await this.prisma.sellerOrder.findMany({
      where: { orderId: id },
      orderBy: { createdAt: 'asc' },
    })) as SellerOrderRow[];
    const [items, shops, payments, shipments] = await Promise.all([
      sos.length
        ? (this.prisma.orderItem.findMany({
            where: { sellerOrderId: { in: sos.map((s) => s.id) } },
            orderBy: { createdAt: 'asc' },
          }) as Promise<OrderItemRow[]>)
        : Promise.resolve([] as OrderItemRow[]),
      this.prisma.sellerProfile.findMany({
        where: { id: { in: sos.map((s) => s.sellerId) } },
        select: { id: true, shopName: true },
      }) as Promise<{ id: string; shopName: string }[]>,
      this.prisma.payment.findMany({
        where: { orderId: id },
        orderBy: { createdAt: 'asc' },
      }) as Promise<PaymentRow[]>,
      this.prisma.shipment.findMany({ where: { sellerOrderId: { in: sos.map((s) => s.id) } } }),
    ]);
    const shopName = new Map(shops.map((s) => [s.id, s.shopName]));
    const sellerOrders: SellerOrderView[] = sos.map((s) => ({
      id: s.id,
      sellerId: s.sellerId,
      shopName: shopName.get(s.sellerId) ?? null,
      status: s.status,
      subtotal: s.subtotal,
      shipment: shipments.find((shipment) => shipment.sellerOrderId === s.id) ?? null,
      items: items
        .filter((i) => i.sellerOrderId === s.id)
        .map((i): OrderItemView => ({
          id: i.id,
          productId: i.productId,
          name: i.productNameSnapshot,
          unitPrice: i.unitPriceSnapshot,
          quantity: i.quantity,
          lineTotal: i.lineTotal,
        })),
    }));
    const pay = payments[0];
    return {
      id: order.id,
      status: deriveOrderStatus(sos.map((s) => s.status)),
      subtotal: order.subtotal,
      discountTotal: order.discountTotal,
      shippingFee: order.shippingFee,
      grandTotal: order.grandTotal,
      paymentStatus: order.paymentStatus,
      addressSnapshot: order.addressSnapshot,
      createdAt: order.createdAt,
      sellerOrders,
      payment: pay
        ? {
            id: pay.id,
            method: pay.method,
            amount: pay.amount,
            status: pay.status,
            paidAt: pay.paidAt,
          }
        : null,
    };
  }
}
