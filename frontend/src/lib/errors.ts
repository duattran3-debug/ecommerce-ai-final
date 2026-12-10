import axios from 'axios';
import type { ApiErrorBody } from '@/types/api';

const MESSAGES: Record<string, string> = {
  INVALID_CREDENTIALS: 'Email hoặc mật khẩu không đúng.',
  ACCOUNT_LOCKED: 'Tài khoản đã bị khóa.',
  EMAIL_TAKEN: 'Email này đã được đăng ký.',
  TOO_MANY_REQUESTS: 'Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút.',
  PRODUCT_UNAVAILABLE: 'Sản phẩm không còn được bán.',
  INSUFFICIENT_STOCK: 'Không đủ hàng trong kho.',
  OUT_OF_STOCK: 'Sản phẩm đã hết hàng.',
  MAX_QUANTITY_EXCEEDED: 'Vượt số lượng tối đa cho mỗi sản phẩm.',
  CART_EMPTY: 'Giỏ hàng đang trống.',
  CART_CHANGED: 'Giỏ hàng vừa thay đổi, vui lòng kiểm tra lại.',
  NOT_CANCELLABLE: 'Đơn này không thể hủy ở trạng thái hiện tại.',
  INVALID_TRANSITION: 'Không thể chuyển sang trạng thái này.',
  REASON_REQUIRED: 'Vui lòng nhập lý do hủy.',
  SHOP_NOT_ACTIVE: 'Cửa hàng chưa được duyệt hoặc đang bị khóa.',
  SELLER_PROFILE_EXISTS: 'Bạn đã gửi đơn đăng ký cửa hàng.',
  CANNOT_UNSET_DEFAULT: 'Cần có ít nhất một địa chỉ mặc định.',
  CATEGORY_HAS_PRODUCTS: 'Danh mục còn sản phẩm, không thể xóa.',
  CATEGORY_HAS_CHILDREN: 'Danh mục còn danh mục con, không thể xóa.',
  INVALID_STATUS_TRANSITION: 'Không thể chuyển sang trạng thái này.',
  CANNOT_LOCK_SELF: 'Bạn không thể tự khóa tài khoản của mình.',
  INVALID_PRICE_RANGE: 'Khoảng giá không hợp lệ.',
  PAYLOAD_TOO_LARGE: 'Dữ liệu gửi lên quá lớn.',
  NOT_FOUND: 'Không tìm thấy dữ liệu.',
};

export interface AppError { status: number; code: string; message: string; details?: unknown }

/** Normalises any thrown value into the backend's { code, message, details } shape. */
export function toAppError(err: unknown): AppError {
  if (axios.isAxiosError(err)) {
    if (!err.response) return { status: 0, code: 'NETWORK_ERROR', message: 'Không kết nối được máy chủ. Vui lòng thử lại.' };
    const body = err.response.data as Partial<ApiErrorBody> | undefined;
    const code = body?.code ?? 'UNKNOWN';
    const details = Array.isArray(body?.details) ? ` (${(body?.details as string[]).join('; ')})` : '';
    const base = MESSAGES[code] ?? (code === 'VALIDATION_ERROR' ? 'Dữ liệu chưa hợp lệ' : body?.message) ?? 'Đã có lỗi xảy ra.';
    return { status: err.response.status, code, message: code === 'VALIDATION_ERROR' ? base + details : base, details: body?.details };
  }
  return { status: 0, code: 'UNKNOWN', message: err instanceof Error ? err.message : 'Đã có lỗi xảy ra.' };
}
export const errorMessage = (err: unknown): string => toAppError(err).message;
