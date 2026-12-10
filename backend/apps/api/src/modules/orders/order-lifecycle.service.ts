import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../../prisma/prisma.service';
import { deriveOrderStatus } from './order-status';
import { CANCELLABLE_STATUSES } from './order-state';
import type { OrderItemRow, PaymentRow, SellerOrderRow } from './orders.rows';
import {
  ORDER_STATUS_CHANGED,
  OrderStatusChangedEvent,
  PAYMENT_UPDATED,
  PaymentStatus,
  PaymentUpdatedEvent,
} from './orders.types';

// A transaction client has the same model delegates as PrismaService; only these are used here.
export type Tx = Pick<
  PrismaService,
  'order' | 'sellerOrder' | 'orderItem' | 'payment' | '$executeRaw'
>;

/**
 * The shared rules every status change goes through (seller, customer cancel, payment callback).
 * All methods taking a `tx` must be called inside the caller's transaction, in this order:
 *   lockOrder -> cancelSellerOrders / status update -> syncPayment
 */
@Injectable()
export class OrderLifecycleService {
  private readonly logger = new Logger(OrderLifecycleService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventEmitter2,
  ) {}

  /**
   * Row-locks the order until commit (an UPDATE takes the lock). Everything that decides the PAYMENT state of one
   * order (last delivery, all cancelled, callback) is serialized by this, so two sellers delivering the last two
   * seller orders at the same moment cannot both miss "I was the last one".
   */
  async lockOrder(tx: Tx, orderId: string): Promise<void> {
    await tx.order.update({
      where: { id: orderId },
      data: { updatedAt: new Date() },
    });
  }

  /**
   * Cancels the CANCELLABLE seller orders of `orderId` (all of them, or only `sellerOrderIds` / `sellerId`) and gives
   * the stock back. The conditional updateMany (status still pending/confirmed) is what makes the restore happen
   * EXACTLY ONCE per seller order, however many cancels race. Returns the ids really cancelled.
   */
  async cancelSellerOrders(
    tx: Tx,
    args: {
      orderId: string;
      sellerOrderIds?: string[];
      sellerId?: string;
      note: string | null;
    },
  ): Promise<string[]> {
    const candidates = (await tx.sellerOrder.findMany({
      where: {
        orderId: args.orderId,
        status: { in: [...CANCELLABLE_STATUSES] },
        ...(args.sellerOrderIds ? { id: { in: args.sellerOrderIds } } : {}),
        ...(args.sellerId ? { sellerId: args.sellerId } : {}),
      },
    })) as SellerOrderRow[];

    const cancelled: string[] = [];
    for (const so of candidates) {
      const { count } = await tx.sellerOrder.updateMany({
        where: { id: so.id, status: { in: [...CANCELLABLE_STATUSES] } },
        data: { status: 'cancelled', note: args.note },
      });
      if (count === 1) cancelled.push(so.id);
    }
    await this.restoreStock(tx, cancelled);
    return cancelled;
  }

  /** stock_qty += quantity for every order item of the given seller orders (soft-deleted products included). */
  private async restoreStock(tx: Tx, sellerOrderIds: string[]): Promise<void> {
    if (sellerOrderIds.length === 0) return;
    const items = (await tx.orderItem.findMany({
      where: { sellerOrderId: { in: sellerOrderIds } },
    })) as OrderItemRow[];
    const perProduct = new Map<string, number>();
    for (const i of items)
      perProduct.set(
        i.productId,
        (perProduct.get(i.productId) ?? 0) + i.quantity,
      );
    // fixed order (by product id), same as checkout, so concurrent transactions cannot deadlock
    for (const [productId, qty] of [...perProduct].sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0,
    )) {
      await tx.$executeRaw`UPDATE products SET stock_qty = stock_qty + ${qty}::int WHERE id = ${productId}::uuid`;
    }
  }

  /**
   * Payment consequences of the CURRENT seller-order statuses (call after the status change, order already locked):
   *  - every seller order cancelled + payment paid            -> refunded (simulated, whole amount)
   *  - every seller order delivered + COD payment still pending -> paid (cash collected)
   * Returns the new payment status if it changed. A partially cancelled paid order stays paid (no partial refunds).
   */
  async syncPayment(
    tx: Tx,
    orderId: string,
  ): Promise<{ paymentId: string; status: PaymentStatus } | null> {
    const sos = (await tx.sellerOrder.findMany({
      where: { orderId },
    })) as SellerOrderRow[];
    const payment = (await tx.payment.findFirst({
      where: { orderId },
      orderBy: { createdAt: 'desc' },
    })) as PaymentRow | null;
    if (!payment || sos.length === 0) return null;

    let next: PaymentStatus | null = null;
    if (sos.every((s) => s.status === 'cancelled') && payment.status === 'paid')
      next = 'refunded';
    else if (
      sos.every((s) => s.status === 'delivered') &&
      payment.method === 'cod' &&
      payment.status === 'pending'
    )
      next = 'paid';
    if (!next) return null;

    const { count } = await tx.payment.updateMany({
      where: { id: payment.id, status: payment.status },
      data: {
        status: next,
        ...(next === 'paid' ? { paidAt: new Date() } : {}),
      },
    });
    if (count !== 1) return null;
    await tx.order.update({
      where: { id: orderId },
      data: { paymentStatus: next },
    });
    return { paymentId: payment.id, status: next };
  }

  // -------------------------------------------------------------- events (AFTER commit, never throw)

  async emitStatusChanged(
    e: Omit<OrderStatusChangedEvent, 'orderStatus'>,
  ): Promise<void> {
    try {
      const sos = (await this.prisma.sellerOrder.findMany({
        where: { orderId: e.orderId },
      })) as SellerOrderRow[];
      this.events.emit(ORDER_STATUS_CHANGED, {
        ...e,
        orderStatus: deriveOrderStatus(sos.map((s) => s.status)),
      });
    } catch (err) {
      this.logger.warn(
        `${ORDER_STATUS_CHANGED} failed: ${(err as Error).message}`,
      );
    }
  }

  emitPaymentUpdated(e: PaymentUpdatedEvent): void {
    try {
      this.events.emit(PAYMENT_UPDATED, e);
    } catch (err) {
      this.logger.warn(
        `${PAYMENT_UPDATED} listener failed: ${(err as Error).message}`,
      );
    }
  }
}
