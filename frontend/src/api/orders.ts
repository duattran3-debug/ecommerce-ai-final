import { http } from "@/lib/http";
import type {
  OrderDetail,
  OrderListItem,
  Paginated,
  PaymentMethod,
} from "@/types/api";

export const ordersApi = {
  paymentMethods: () =>
    http
      .get<{ cod: boolean; mockGateway: boolean; momo: boolean }>(
        "/payments/methods",
      )
      .then((r) => r.data),
  create: (addressId: string, paymentMethod: PaymentMethod, voucherCode?: string) =>
    http
      .post<OrderDetail>("/orders", { addressId, paymentMethod, ...(voucherCode ? { voucherCode } : {}) })
      .then((r) => r.data),
  createMomoPayment: (orderId: string) =>
    http
      .post<{
        orderId: string;
        payUrl: string;
        deeplink: string | null;
        qrCodeUrl: string | null;
      }>(`/payments/${orderId}/momo`)
      .then((r) => r.data),
  list: (page: number, limit = 10) =>
    http
      .get<Paginated<OrderListItem>>("/orders", { params: { page, limit } })
      .then((r) => r.data),
  detail: (id: string) =>
    http.get<OrderDetail>(`/orders/${id}`).then((r) => r.data),
  cancel: (id: string, reason?: string) =>
    http
      .post<OrderDetail>(`/orders/${id}/cancel`, reason ? { reason } : {})
      .then((r) => r.data),
};
