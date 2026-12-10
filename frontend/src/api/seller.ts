import { cleanParams, http } from '@/lib/http';
import type {
  DashboardRange, Paginated, ProductInput, ProductStatus, SellerDashboard, SellerOrderDetail,
  SellerOrderStatus, SellerProduct, ShopProfile,
} from '@/types/api';

export const sellerApi = {
  profile: () => http.get<ShopProfile>('/seller/profile').then((r) => r.data),
  updateProfile: (input: Partial<Pick<ShopProfile, 'shopName' | 'province' | 'description'>>) =>
    http.patch<ShopProfile>('/seller/profile', input).then((r) => r.data),
  products: (q: { page: number; limit?: number; q?: string; status?: ProductStatus }) =>
    http.get<Paginated<SellerProduct>>('/seller/products', { params: cleanParams(q) }).then((r) => r.data),
  product: (id: string) => http.get<SellerProduct>(`/seller/products/${id}`).then((r) => r.data),
  createProduct: (input: ProductInput) => http.post<SellerProduct>('/seller/products', input).then((r) => r.data),
  updateProduct: (id: string, input: Partial<ProductInput>) =>
    http.patch<SellerProduct>(`/seller/products/${id}`, input).then((r) => r.data),
  deleteProduct: (id: string) => http.delete(`/seller/products/${id}`).then(() => undefined),
  orders: (q: { page: number; limit?: number; status?: SellerOrderStatus }) =>
    http.get<Paginated<SellerOrderDetail>>('/seller/orders', { params: cleanParams(q) }).then((r) => r.data),
  order: (id: string) => http.get<SellerOrderDetail>(`/seller/orders/${id}`).then((r) => r.data),
  updateOrderStatus: (id: string, input: { status: SellerOrderStatus; reason?: string; carrier?: string; trackingNumber?: string; trackingUrl?: string }) =>
    http.patch<SellerOrderDetail>(`/seller/orders/${id}/status`, input).then((r) => r.data),
  dashboard: (range: DashboardRange) =>
    http.get<SellerDashboard>('/seller/dashboard', { params: { range } }).then((r) => r.data),
};
