// Client-side mirrors of backend DTO rules, for fast feedback only (backend remains the authority).
export const PHONE_RE = /^[0-9+\-\s]{8,15}$/;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 72;
export const MAX_PRICE = 1_000_000_000;
export const MAX_STOCK = 1_000_000;
export const MAX_IMAGES = 10;

export type FieldErrors<K extends string> = Partial<Record<K, string>>;
export const hasErrors = (e: object): boolean => Object.keys(e).length > 0;

export function validateRegister(v: { email: string; password: string; fullName: string; phone: string }) {
  const e: FieldErrors<'email' | 'password' | 'fullName' | 'phone'> = {};
  if (!/^\S+@\S+\.\S+$/.test(v.email.trim())) e.email = 'Email không hợp lệ';
  if (v.password.length < PASSWORD_MIN) e.password = `Mật khẩu tối thiểu ${PASSWORD_MIN} ký tự`;
  if (v.password.length > PASSWORD_MAX) e.password = `Mật khẩu tối đa ${PASSWORD_MAX} ký tự`;
  if (!v.fullName.trim()) e.fullName = 'Vui lòng nhập họ tên';
  if (v.phone.trim() && !PHONE_RE.test(v.phone.trim())) e.phone = 'Số điện thoại gồm 8-15 chữ số';
  return e;
}

export function validateAddress(v: { receiverName: string; phone: string; line1: string; ward: string; district: string; city: string }) {
  const e: FieldErrors<keyof typeof v> = {};
  (Object.keys(v) as (keyof typeof v)[]).forEach((k) => { if (!v[k].trim()) e[k] = 'Bắt buộc'; });
  if (v.phone.trim() && !PHONE_RE.test(v.phone.trim())) e.phone = 'Số điện thoại gồm 8-15 chữ số';
  return e;
}

export function validateProduct(v: { name: string; price: string; stockQty: string; categoryId: string; images: string[] }) {
  const e: FieldErrors<'name' | 'price' | 'stockQty' | 'categoryId' | 'images'> = {};
  if (!v.name.trim()) e.name = 'Vui lòng nhập tên sản phẩm';
  const price = Number(v.price);
  if (v.price === '' || !Number.isInteger(price) || price < 0 || price > MAX_PRICE) e.price = `Giá là số nguyên từ 0 đến ${MAX_PRICE.toLocaleString('vi-VN')} đ`;
  const stock = Number(v.stockQty);
  if (v.stockQty === '' || !Number.isInteger(stock) || stock < 0 || stock > MAX_STOCK) e.stockQty = `Tồn kho là số nguyên từ 0 đến ${MAX_STOCK.toLocaleString('vi-VN')}`;
  if (!v.categoryId) e.categoryId = 'Chọn danh mục';
  if (v.images.length > MAX_IMAGES) e.images = `Tối đa ${MAX_IMAGES} ảnh`;
  else if (v.images.some((u) => !/^https?:\/\/\S+$/.test(u))) e.images = 'Mỗi ảnh phải là URL http(s)';
  return e;
}
