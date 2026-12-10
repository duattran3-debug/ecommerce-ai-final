import type {
  PaymentMethod,
  PaymentStatus,
  SellerOrderStatus,
} from './orders.types';

// Row shapes used by the orders/payments services (kept explicit so the code compiles the same before and after `prisma generate`).
export interface OrderRow {
  id: string;
  userId: string;
  addressSnapshot: unknown;
  subtotal: number;
  discountTotal: number;
  shippingFee: number;
  grandTotal: number;
  paymentStatus: PaymentStatus;
  createdAt: Date;
}
export interface SellerOrderRow {
  id: string;
  orderId: string;
  sellerId: string;
  status: SellerOrderStatus;
  subtotal: number;
  note: string | null;
  createdAt: Date;
}
export interface OrderItemRow {
  id: string;
  sellerOrderId: string;
  productId: string;
  productNameSnapshot: string;
  unitPriceSnapshot: number;
  quantity: number;
  lineTotal: number;
}
export interface PaymentRow {
  id: string;
  orderId: string;
  method: PaymentMethod;
  amount: number;
  status: PaymentStatus;
  transactionRef: string | null;
  paidAt: Date | null;
}
