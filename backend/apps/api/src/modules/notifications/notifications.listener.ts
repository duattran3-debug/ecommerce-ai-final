import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { PrismaService } from '../../prisma/prisma.service';
import { CART_UPDATED_BY_AI } from '../cart/cart.types';
import type { CartUpdatedByAiEvent } from '../cart/cart.types';
import {
  ORDER_CREATED,
  ORDER_STATUS_CHANGED,
  PAYMENT_UPDATED,
} from '../orders/orders.types';
import type {
  OrderCreatedEvent,
  OrderStatusChangedEvent,
  PaymentUpdatedEvent,
} from '../orders/orders.types';
import { NotificationsService } from './notifications.service';
import {
  PAYMENT_STATUS_VI,
  SELLER_ORDER_STATUS_VI,
} from './notifications.types';

const shortId = (id: string) => id.slice(0, 8).toUpperCase();

/** Turns domain events into notifications. Handlers never throw (a failing listener must not affect the business flow). */
@Injectable()
export class NotificationsListener {
  private readonly logger = new Logger(NotificationsListener.name);

  constructor(
    private readonly notifications: NotificationsService,
    private readonly prisma: PrismaService,
  ) {}

  /** order.created -> every shop involved (stored for the shop owner, pushed to room shop:<sellerId>). */
  @OnEvent(ORDER_CREATED)
  async onOrderCreated(e: OrderCreatedEvent): Promise<void> {
    await this.safely(ORDER_CREATED, async () => {
      const shops = (await this.prisma.sellerProfile.findMany({
        where: { id: { in: e.sellerOrders.map((s) => s.sellerId) } },
        select: { id: true, userId: true },
      })) as { id: string; userId: string }[];
      await Promise.all(
        e.sellerOrders.map(async (so) => {
          const shop = shops.find((s) => s.id === so.sellerId);
          if (!shop) return;
          const message = `Bạn có đơn hàng mới #${shortId(e.orderId)}`;
          const payload = { orderId: e.orderId, sellerOrderId: so.id };
          await this.notifications.notify(
            shop.userId,
            {
              type: 'order.created',
              title: 'Đơn hàng mới',
              body: message,
              payload,
            },
            {
              room: 'shop',
              id: shop.id,
              event: 'order.created',
              payload: { ...payload, message },
            },
          );
        }),
      );
    });
  }

  /** order.status_changed -> the customer. */
  @OnEvent(ORDER_STATUS_CHANGED)
  async onStatusChanged(e: OrderStatusChangedEvent): Promise<void> {
    await this.safely(ORDER_STATUS_CHANGED, async () => {
      const message = `Đơn hàng #${shortId(e.orderId)} ${SELLER_ORDER_STATUS_VI[e.to] ?? e.to}`;
      const payload = {
        orderId: e.orderId,
        sellerOrderId: e.sellerOrderId,
        status: e.to,
        orderStatus: e.orderStatus,
      };
      await this.notifications.notify(
        e.customerId,
        {
          type: 'order.status_changed',
          title: 'Cập nhật đơn hàng',
          body: message,
          payload,
        },
        {
          room: 'user',
          id: e.customerId,
          event: 'order.status_changed',
          payload: { ...payload, message },
        },
      );
    });
  }

  /** payment.updated -> the customer. */
  @OnEvent(PAYMENT_UPDATED)
  async onPaymentUpdated(e: PaymentUpdatedEvent): Promise<void> {
    await this.safely(PAYMENT_UPDATED, async () => {
      const message = `Thanh toán đơn hàng #${shortId(e.orderId)} ${PAYMENT_STATUS_VI[e.status] ?? e.status}`;
      const payload = { orderId: e.orderId, status: e.status };
      await this.notifications.notify(
        e.customerId,
        {
          type: 'payment.updated',
          title: 'Cập nhật thanh toán',
          body: message,
          payload,
        },
        {
          room: 'user',
          id: e.customerId,
          event: 'payment.updated',
          payload: { ...payload, message },
        },
      );
    });
  }

  /** cart.updated_by_ai -> the customer's other tabs (push only, not stored). */
  @OnEvent(CART_UPDATED_BY_AI)
  onCartUpdatedByAi(e: CartUpdatedByAiEvent): void {
    this.notifications.pushToUser(e.userId, CART_UPDATED_BY_AI, {
      action: e.action,
      productId: e.productId,
      itemId: e.itemId,
      quantity: e.quantity,
    });
  }

  private async safely(event: string, fn: () => Promise<void>): Promise<void> {
    try {
      await fn();
    } catch (err) {
      this.logger.error(`${event} listener failed: ${(err as Error).message}`);
    }
  }
}
