import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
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
import { signMomoCreateRequest } from './momo-signature';
import type { MomoNotification } from './momo-signature';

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
    private readonly config: ConfigService,
  ) {}

  publicMethods() {
    return {
      cod: true,
      mockGateway: true,
      momo: this.config.get<string>('MOMO_ENABLED') === 'true',
    };
  }

  /**
   * Gateway result (signature already verified by MockSignatureGuard).
   *  success -> payment paid; failed -> payment failed + every cancellable seller order cancelled + stock restored.
   * Idempotent: the same transactionRef + result again changes nothing (200, idempotent=true).
   */
  async handleMockCallback(
    orderId: string,
    dto: MockCallbackDto,
  ): Promise<CallbackResult> {
    return this.handleGatewayCallback(orderId, dto, 'mock_gateway');
  }

  /** Creates a MoMo sandbox payment link for an order owned by the signed-in customer. */
  async createMomoPayment(userId: string, orderId: string) {
    if (this.config.get<string>('MOMO_ENABLED') !== 'true') {
      throw new AppException(
        503,
        'MOMO_NOT_CONFIGURED',
        'MoMo sandbox is not configured on this server',
      );
    }
    const order = (await this.prisma.order.findFirst({
      where: { id: orderId, userId },
    })) as OrderRow | null;
    if (!order) throw new NotFoundException('Order not found');
    const payment = (await this.prisma.payment.findFirst({
      where: { orderId, method: 'momo' },
      orderBy: { createdAt: 'desc' },
    })) as PaymentRow | null;
    if (!payment) {
      throw new AppException(
        409,
        'NOT_A_MOMO_PAYMENT',
        'This order was not created with MoMo',
      );
    }
    if (payment.status !== 'pending') {
      throw new AppException(
        409,
        'PAYMENT_ALREADY_PROCESSED',
        'This payment was already processed',
      );
    }
    if (payment.amount !== order.grandTotal) {
      throw new AppException(
        409,
        'PAYMENT_AMOUNT_MISMATCH',
        'The recorded payment amount does not match the order total',
      );
    }
    const sellerOrders = await this.prisma.sellerOrder.findMany({
      where: { orderId },
      select: { status: true },
    });
    if (
      sellerOrders.length > 0 &&
      sellerOrders.every((row) => row.status === 'cancelled')
    ) {
      throw new AppException(
        409,
        'ORDER_CANCELLED',
        'A cancelled order cannot be paid',
      );
    }

    const partnerCode = this.config.getOrThrow<string>('MOMO_PARTNER_CODE');
    const accessKey = this.config.getOrThrow<string>('MOMO_ACCESS_KEY');
    const secretKey = this.config.getOrThrow<string>('MOMO_SECRET_KEY');
    const requestType = 'captureWallet';
    const ipnUrl = new URL(
      '/api/v1/payments/momo/ipn',
      this.config.getOrThrow<string>('MOMO_IPN_URL'),
    ).toString();
    const redirectUrl = new URL(
      '/orders',
      this.config.getOrThrow<string>('MOMO_REDIRECT_URL'),
    ).toString();
    const fields = {
      amount: order.grandTotal,
      extraData: '',
      ipnUrl,
      orderId: order.id,
      orderInfo: `Thanh toan don hang ${order.id.slice(0, 8)}`,
      partnerCode,
      redirectUrl,
      requestId: `ecommerce_${payment.id.replaceAll('-', '')}`,
      requestType,
    };
    const signature = signMomoCreateRequest(accessKey, secretKey, fields);
    const endpoint = this.config.getOrThrow<string>('MOMO_API_URL');

    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=UTF-8' },
        body: JSON.stringify({
          ...fields,
          accessKey,
          signature,
          lang: 'vi',
          autoCapture: true,
        }),
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      throw new AppException(
        502,
        'MOMO_UNAVAILABLE',
        'Could not reach the MoMo sandbox. The order remains unpaid.',
      );
    }
    const result = (await response.json().catch(() => null)) as {
      resultCode?: number;
      message?: string;
      payUrl?: string;
      deeplink?: string;
      qrCodeUrl?: string;
    } | null;
    if (!response.ok || result?.resultCode !== 0 || !result.payUrl) {
      throw new AppException(
        502,
        'MOMO_CREATE_FAILED',
        result?.message ?? 'MoMo could not create a payment link',
      );
    }
    return {
      orderId: order.id,
      payUrl: result.payUrl,
      deeplink: result.deeplink ?? null,
      qrCodeUrl: result.qrCodeUrl ?? null,
    };
  }

  /** MoMo IPN is trusted only after MomoSignatureGuard verifies its HMAC signature. */
  async handleMomoNotification(dto: MomoNotification): Promise<CallbackResult> {
    return this.handleGatewayCallback(
      dto.orderId,
      {
        amount: dto.amount,
        result:
          dto.resultCode === 0 || dto.resultCode === 9000
            ? 'success'
            : 'failed',
        transactionRef: String(dto.transId),
      },
      'momo',
    );
  }

  private async handleGatewayCallback(
    orderId: string,
    dto: MockCallbackDto,
    expectedMethod: 'mock_gateway' | 'momo',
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
      if (payment.method !== expectedMethod) {
        throw new AppException(
          409,
          'PAYMENT_METHOD_MISMATCH',
          'This order does not use the selected payment gateway',
        );
      }
      // The amount must match what WE computed at checkout, whatever the gateway says (design 6.2).
      if (dto.amount !== known.grandTotal || dto.amount !== payment.amount) {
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
          action: `payment.${expectedMethod}_callback`,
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
