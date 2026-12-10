export type NotificationType =
  'order.created' | 'order.status_changed' | 'payment.updated';

export interface NotificationRow {
  id: string;
  userId: string;
  type: string;
  title: string;
  body: string;
  payload: unknown;
  isRead: boolean;
  createdAt: Date;
}

/** What the API and the socket 'notification' event return (no internal columns). */
export interface NotificationView {
  id: string;
  type: string;
  title: string;
  body: string;
  payload: unknown;
  isRead: boolean;
  createdAt: Date;
}

export const toView = (n: NotificationRow): NotificationView => ({
  id: n.id,
  type: n.type,
  title: n.title,
  body: n.body,
  payload: n.payload,
  isRead: n.isRead,
  createdAt: n.createdAt,
});

// Vietnamese texts (NFR-05)
export const SELLER_ORDER_STATUS_VI: Record<string, string> = {
  pending: 'chờ xác nhận',
  confirmed: 'đã xác nhận',
  packing: 'đang đóng gói',
  shipping: 'đang giao hàng',
  delivered: 'đã giao thành công',
  cancelled: 'đã bị hủy',
};
export const PAYMENT_STATUS_VI: Record<string, string> = {
  pending: 'đang chờ thanh toán',
  paid: 'đã thanh toán thành công',
  failed: 'thanh toán thất bại',
  refunded: 'đã được hoàn tiền',
};
