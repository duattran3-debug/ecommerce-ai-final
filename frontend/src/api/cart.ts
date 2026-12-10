import { http } from '@/lib/http';
import type { CartView } from '@/types/api';

export const cartApi = {
  get: () => http.get<CartView>('/cart').then((r) => r.data),
  add: (productId: string, quantity: number) =>
    http.post<CartView>('/cart/items', { productId, quantity }).then((r) => r.data),
  update: (itemId: string, quantity: number) =>
    http.patch<CartView>(`/cart/items/${itemId}`, { quantity }).then((r) => r.data),
  remove: (itemId: string) => http.delete<CartView>(`/cart/items/${itemId}`).then((r) => r.data),
  clear: () => http.delete<CartView>('/cart').then((r) => r.data),
};
