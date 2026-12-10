export const ORDER_CREATED = 'order.created';

export interface OrderCreatedEvent {
  orderId: string;
  userId: string;
  grandTotal: number;
  sellerOrders: { id: string; sellerId: string; subtotal: number }[];
}

export type SellerOrderStatus =
  'pending' | 'confirmed' | 'packing' | 'shipping' | 'delivered' | 'cancelled';
export type OverallOrderStatus = 'processing' | 'completed' | 'cancelled';
export type PaymentMethod = 'cod' | 'mock_gateway' | 'momo';
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded';

export interface OrderItemView {
  id: string;
  productId: string;
  name: string; // snapshot
  unitPrice: number; // snapshot
  quantity: number;
  lineTotal: number;
}

export interface SellerOrderView {
  id: string;
  sellerId: string;
  shopName: string | null;
  status: SellerOrderStatus;
  subtotal: number;
  items: OrderItemView[];
  shipment: { carrier: string; trackingNumber: string; trackingUrl: string | null } | null;
}

export interface OrderDetail {
  id: string;
  status: OverallOrderStatus; // DERIVED from the seller orders, never stored
  subtotal: number;
  discountTotal: number;
  shippingFee: number;
  grandTotal: number;
  paymentStatus: PaymentStatus;
  addressSnapshot: unknown;
  createdAt: Date;
  sellerOrders: SellerOrderView[];
  payment: {
    id: string;
    method: PaymentMethod;
    amount: number;
    status: PaymentStatus;
    paidAt: Date | null;
  } | null;
}

export interface OrderListItem {
  id: string;
  status: OverallOrderStatus;
  grandTotal: number;
  paymentStatus: PaymentStatus;
  sellerOrderCount: number;
  createdAt: Date;
}

export const ORDER_STATUS_CHANGED = 'order.status_changed';
export const PAYMENT_UPDATED = 'payment.updated';

export interface OrderStatusChangedEvent {
  orderId: string;
  sellerOrderId: string;
  sellerId: string;
  customerId: string;
  from: SellerOrderStatus;
  to: SellerOrderStatus;
  orderStatus: OverallOrderStatus; // derived, after the change
  actor: 'seller' | 'customer' | 'system';
  reason?: string;
}

export interface PaymentUpdatedEvent {
  orderId: string;
  customerId: string;
  paymentId: string;
  status: PaymentStatus;
}
