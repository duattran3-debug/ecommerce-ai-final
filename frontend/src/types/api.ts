// Types mirror docs/INTERFACES.md of the backend. Money is integer VND.
export type Role = "customer" | "seller" | "admin";
export type SellerStatus = "pending" | "active" | "locked";
export type ProductStatus = "draft" | "active" | "hidden";
export type SellerOrderStatus =
  "pending" | "confirmed" | "packing" | "shipping" | "delivered" | "cancelled";
export type OrderStatus = "processing" | "completed" | "cancelled";
export type PaymentMethod = "cod" | "mock_gateway" | "momo";
export type PaymentStatus = "pending" | "paid" | "failed" | "refunded";

export interface Paginated<T> {
  data: T[];
  meta: { page: number; limit: number; total: number };
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface User {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: Role;
  status: "active" | "locked";
  createdAt: string;
}

export interface Address {
  id: string;
  receiverName: string;
  phone: string;
  line1: string;
  ward: string;
  district: string;
  city: string;
  isDefault: boolean;
}
export type AddressInput = Omit<Address, "id" | "isDefault"> & {
  isDefault?: boolean;
};

export interface CategoryNode {
  id: string;
  name: string;
  slug: string;
  parentId: string | null;
  children: CategoryNode[];
}

export interface ProductListItem {
  id: string;
  name: string;
  slug: string;
  brand: string | null;
  price: number;
  stockQty: number;
  ratingAvg: number;
  categoryId: string;
  sellerId: string;
  shopName: string;
  province: string;
  imageUrl: string | null;
}

export interface ProductDetail {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  brand: string | null;
  price: number;
  stockQty: number;
  ratingAvg: number;
  createdAt: string;
  category: { id: string; name: string; slug: string } | null;
  images: { url: string; sortOrder: number }[];
  shop: { id: string; shopName: string; province: string };
}

export interface ProductReview {
  id: string;
  rating: number;
  comment: string | null;
  createdAt: string;
  user: { fullName: string };
}

export interface ProductFilters {
  q?: string;
  category?: string;
  brand?: string;
  minPrice?: number;
  maxPrice?: number;
  province?: string;
  minRating?: number;
  inStock?: boolean;
  sort?: "newest" | "price_asc" | "price_desc";
  page?: number;
  limit?: number;
}

export interface CartLine {
  id: string;
  productId: string;
  name: string;
  slug: string;
  brand: string | null;
  imageUrl: string | null;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  stockQty: number;
  unavailable: boolean;
  insufficientStock: boolean;
}
export interface CartGroup {
  seller: { id: string; shopName: string; province: string };
  items: CartLine[];
  subtotal: number;
}
export interface CartView {
  groups: CartGroup[];
  itemCount: number;
  totalQuantity: number;
  subtotal: number;
  hasIssues: boolean;
}

export interface OrderItem {
  id: string;
  productId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}
export interface SellerOrderInOrder {
  id: string;
  sellerId: string;
  shopName: string;
  status: SellerOrderStatus;
  subtotal: number;
  items: OrderItem[];
  shipment: { carrier: string; trackingNumber: string; trackingUrl: string | null } | null;
}
export interface OrderDetail {
  id: string;
  status: OrderStatus;
  subtotal: number;
  discountTotal: number;
  shippingFee: number;
  grandTotal: number;
  paymentStatus: PaymentStatus;
  addressSnapshot: Omit<Address, "id" | "isDefault"> & Partial<Address>;
  createdAt: string;
  sellerOrders: SellerOrderInOrder[];
  payment: {
    id: string;
    method: PaymentMethod;
    amount: number;
    status: PaymentStatus;
    paidAt: string | null;
  } | null;
}
export interface OrderListItem {
  id: string;
  status: OrderStatus;
  grandTotal: number;
  paymentStatus: PaymentStatus;
  sellerOrderCount: number;
  createdAt: string;
}

export interface NotificationView {
  id: string;
  type: string;
  title: string;
  body: string;
  payload: Record<string, unknown> | null;
  isRead: boolean;
  createdAt: string;
}

export interface ShopProfile {
  id: string;
  shopName: string;
  description: string | null;
  province: string;
  status: SellerStatus;
  approvedAt: string | null;
  createdAt: string;
}

export interface SellerProduct {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  brand: string | null;
  price: number;
  stockQty: number;
  status: ProductStatus;
  categoryId: string;
  images?: { url: string; sortOrder: number }[];
  createdAt: string;
}
export interface ProductInput {
  name: string;
  description?: string | null;
  brand?: string | null;
  price: number;
  stockQty: number;
  categoryId: string;
  status?: ProductStatus;
  images?: { url: string; sortOrder?: number }[];
}

export interface SellerOrderDetail {
  id: string;
  orderId: string;
  status: SellerOrderStatus;
  subtotal: number;
  note: string | null;
  createdAt: string;
  items: OrderItem[];
  /** Snapshot taken at checkout; the backend may return null if it is missing. */
  shippingAddress:
    (Omit<Address, "id" | "isDefault"> & Partial<Address>) | null;
  payment: { method: PaymentMethod; status: PaymentStatus } | null;
  shipment: { carrier: string; trackingNumber: string; trackingUrl: string | null } | null;
}

export type DashboardRange = "7d" | "30d" | "90d";
export interface RevenuePoint {
  date: string;
  revenue: number;
}
export interface SellerDashboard {
  range: DashboardRange;
  from: string;
  to: string;
  totals: {
    revenue: number;
    pendingRevenue: number;
    orders: number;
    ordersByStatus: Record<SellerOrderStatus, number>;
  };
  revenueByDay: RevenuePoint[];
  topProducts: {
    productId: string;
    name: string;
    quantity: number;
    revenue: number;
  }[];
  lowStock: { id: string; name: string; stockQty: number }[];
}
export interface AdminDashboard {
  range: DashboardRange;
  from: string;
  to: string;
  totals: {
    users: number;
    activeSellers: number;
    pendingSellers: number;
    orders: number;
    gmv: number;
    revenue: number;
  };
  ordersByStatus: Record<SellerOrderStatus, number>;
  revenueByDay: RevenuePoint[];
  topShops: {
    sellerId: string;
    shopName: string;
    revenue: number;
    orders: number;
  }[];
}

export interface AdminSeller extends ShopProfile {
  user: User;
}
export interface AuditLog {
  id: string;
  actorId: string | null;
  actorType: "user" | "ai";
  action: string;
  entity: string;
  entityId: string | null;
  detail: Record<string, unknown> | null;
  createdAt: string;
}

export interface AiAction {
  type: "added" | "updated" | "removed";
  productId: string;
  name: string;
  quantity?: number;
}
export interface ChatResult {
  conversationId: string;
  reply: string;
  productCards: ProductListItem[];
  cart: CartView;
  actions: AiAction[];
}
export interface ConversationView {
  id: string;
  createdAt: string;
  messages: {
    id: string;
    role: "user" | "assistant";
    content: string;
    createdAt: string;
  }[];
}

export interface ApiErrorBody {
  code: string;
  message: string;
  details?: unknown;
}
