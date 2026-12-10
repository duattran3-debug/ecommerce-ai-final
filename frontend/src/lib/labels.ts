import type {
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  ProductStatus,
  SellerOrderStatus,
  SellerStatus,
} from "@/types/api";

export type Tone =
  "secondary" | "info" | "primary" | "warning" | "success" | "danger";
interface Label {
  text: string;
  tone: Tone;
}

export const SELLER_ORDER_LABEL: Record<SellerOrderStatus, Label> = {
  pending: { text: "Chờ xác nhận", tone: "warning" },
  confirmed: { text: "Đã xác nhận", tone: "info" },
  packing: { text: "Đang đóng gói", tone: "info" },
  shipping: { text: "Đang giao", tone: "primary" },
  delivered: { text: "Đã giao", tone: "success" },
  cancelled: { text: "Đã hủy", tone: "danger" },
};
export const ORDER_LABEL: Record<OrderStatus, Label> = {
  processing: { text: "Đang xử lý", tone: "primary" },
  completed: { text: "Hoàn tất", tone: "success" },
  cancelled: { text: "Đã hủy", tone: "danger" },
};
export const PAYMENT_LABEL: Record<PaymentStatus, Label> = {
  pending: { text: "Chưa thanh toán", tone: "warning" },
  paid: { text: "Đã thanh toán", tone: "success" },
  failed: { text: "Thanh toán lỗi", tone: "danger" },
  refunded: { text: "Đã hoàn tiền", tone: "secondary" },
};
export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  cod: "Thanh toán khi nhận hàng (COD)",
  mock_gateway: "Cổng thanh toán giả lập",
  momo: "Ví MoMo (sandbox)",
};
export const SHOP_STATUS_LABEL: Record<SellerStatus, Label> = {
  pending: { text: "Chờ duyệt", tone: "warning" },
  active: { text: "Hoạt động", tone: "success" },
  locked: { text: "Đã khóa", tone: "danger" },
};
export const PRODUCT_STATUS_LABEL: Record<ProductStatus, Label> = {
  draft: { text: "Nháp", tone: "secondary" },
  active: { text: "Đang bán", tone: "success" },
  hidden: { text: "Đã ẩn", tone: "secondary" },
};
