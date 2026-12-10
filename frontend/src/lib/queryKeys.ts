import type { ProductFilters } from '@/types/api';

export const qk = {
  categories: ['categories'] as const,
  products: (f: ProductFilters) => ['products', f] as const,
  product: (id: string) => ['product', id] as const,
  cart: ['cart'] as const,
  addresses: ['addresses'] as const,
  orders: (page: number) => ['orders', page] as const,
  ordersAll: ['orders'] as const,
  order: (id: string) => ['order', id] as const,
  notifications: ['notifications'] as const,
  unreadCount: ['notifications', 'unread'] as const,
  conversation: (id: string) => ['conversation', id] as const,
  shop: ['seller', 'profile'] as const,
  sellerProducts: ['seller', 'products'] as const,
  sellerOrders: ['seller', 'orders'] as const,
  sellerDashboard: ['seller', 'dashboard'] as const,
  admin: ['admin'] as const,
};
