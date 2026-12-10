import { Injectable, NotFoundException } from '@nestjs/common';
import { AppException } from '../../common/errors/app.exception';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { OrderLifecycleService } from '../orders/order-lifecycle.service';
import type {
  OrderRow,
  PaymentRow,
  SellerOrderRow,
} from '../orders/orders.rows';
import type { PaymentStatus } from '../orders/orders.types';
import type { MockCallbackDto } from './dto/mock-callback.dto';

export interface CallbackResult {
  orderId: string;
  paymentStatus: PaymentStatus;
  idempotent: boolean; // true = this callback had already been applied; nothing was changed
}

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly lifecycle: OrderLifecycleService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Gateway result (signature already verified by MockSignatureGuard).
   *  success -> payment paid; failed -> payment failed + every cancellable seller order cancelled + stock restored.
   * Idempotent: the same transactionRef + result again changes nothing (200, idempotent=true).
   */
  async handleMockCallback(
    orderId: string,
    dto: MockCallbackDto,
  ): Promise<CallbackResult> {
    const known = (await this.prisma.order.findUnique({
      where: { id: orderId },
    })) as OrderRow | null;
    if (!known) throw new NotFoundException('Order not found');

    const out = await this.prisma.$transaction(async (tx) => {
      await this.lifecycle.lockOrder(tx, orderId); // parallel/replayed callbacks queue here
      const payment = (await tx.payment.findFirst({
        where: { orderId },
        orderBy: { createdAt: 'desc' },
      })) as PaymentRow | null;
      if (!payment) throw new NotFoundException('Payment not found');
      if (payment.method !== 'mock_gateway') {
        throw new AppException(
          409,
          'NOT_A_GATEWAY_PAYMENT',
          'This order is not paid through the gateway',
        );
      }
      // The amount must match what WE computed at checkout, whatever the gateway says (design 6.2).
      if (dto.amount !== known.grandTotal) {
        throw new AppException(
          400,
          'AMOUNT_MISMATCH',
          'Amount does not match the order total',
          { expected: known.grandTotal },
        );
      }

      const target: PaymentStatus =
        dto.result === 'success' ? 'paid' : 'failed';
      if (payment.status !== 'pending') {
        if (
          payment.transactionRef === dto.transactionRef &&
          payment.status === target
        ) {
          return {
            idempotent: true,
            status: payment.status,
            cancelled: [] as string[],
            paymentId: payment.id,
          };
        }
        throw new AppException(
          409,
          'PAYMENT_ALREADY_PROCESSED',
          'This payment was already processed',
          { status: payment.status },
        );
      }

      const sos = (await tx.sellerOrder.findMany({
        where: { orderId },
      })) as SellerOrderRow[];
      if (target === 'paid' && sos.every((s) => s.status === 'cancelled')) {
        throw new AppException(
          409,
          'ORDER_CANCELLED',
          'The order was cancelled, payment cannot be accepted',
        );
      }

      const { count } = await tx.payment.updateMany({
        where: { id: payment.id, status: 'pending' },
        data: {
          status: target,
          transactionRef: dto.transactionRef,
          ...(target === 'paid' ? { paidAt: new Date() } : {}),
        },
      });
      if (count !== 1) {
        // Lost a race with an identical callback: if it was the same one, this is simply a replay.
        const now = (await tx.payment.findFirst({
          where: { id: payment.id },
        })) as PaymentRow | null;
        if (
          now &&
          now.transactionRef === dto.transactionRef &&
          now.status === target
        ) {
          return {
            idempotent: true,
            status: now.status,
            cancelled: [] as string[],
            paymentId: payment.id,
          };
        }
        throw new AppException(
          409,
          'PAYMENT_ALREADY_PROCESSED',
          'This payment was already processed',
        );
      }
      await tx.order.update({
        where: { id: orderId },
        data: { paymentStatus: target },
      });

      let cancelled: string[] = [];
      if (target === 'failed') {
        cancelled = await this.lifecycle.cancelSellerOrders(tx, {
          orderId,
          note: 'Payment failed',
        });
      }
      await this.audit.log(
        {
          actorId: null,
          actorType: 'user',
          action: 'payment.mock_callback',
          entity: 'payment',
          entityId: payment.id,
          detail: {
            result: dto.result,
            transactionRef: dto.transactionRef,
            cancelledSellerOrders: cancelled,
          },
        },
        tx as never,
      );
      return {
        idempotent: false,
        status: target,
        cancelled,
        paymentId: payment.id,
      };
    });

    if (!out.idempotent) {
      this.lifecycle.emitPaymentUpdated({
        orderId,
        customerId: known.userId,
        paymentId: out.paymentId,
        status: out.status,
      });
      if (out.cancelled.length > 0) {
        const sos = (await this.prisma.sellerOrder.findMany({
          where: { id: { in: out.cancelled } },
        })) as SellerOrderRow[];
        for (const so of sos) {
          await this.lifecycle.emitStatusChanged({
            orderId,
            sellerOrderId: so.id,
            sellerId: so.sellerId,
            customerId: known.userId,
            from: 'pending',
            to: 'cancelled',
            actor: 'system',
            reason: 'Payment failed',
          });
        }
      }
    }
    return { orderId, paymentStatus: out.status, idempotent: out.idempotent };
  }
}
