import { http } from '@/lib/http';
import type { OrderDetail, OrderListItem, Paginated, PaymentMethod } from '@/types/api';

export const ordersApi = {
  create: (addressId: string, paymentMethod: PaymentMethod) =>
    http.post<OrderDetail>('/orders', { addressId, paymentMethod }).then((r) => r.data),
  list: (page: number, limit = 10) =>
    http.get<Paginated<OrderListItem>>('/orders', { params: { page, limit } }).then((r) => r.data),
  detail: (id: string) => http.get<OrderDetail>(`/orders/${id}`).then((r) => r.data),
  cancel: (id: string, reason?: string) =>
    http.post<OrderDetail>(`/orders/${id}/cancel`, reason ? { reason } : {}).then((r) => r.data),
};
