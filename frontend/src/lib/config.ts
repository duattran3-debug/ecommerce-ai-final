const API_ORIGIN: string = import.meta.env.VITE_API_ORIGIN?.replace(/\/+$/, '') ?? 'http://localhost:3000';
export const API_URL: string = import.meta.env.VITE_API_URL ?? `${API_ORIGIN}/api/v1`;
export const WS_URL: string = import.meta.env.VITE_WS_URL ?? API_ORIGIN;
export const AI_MESSAGE_MAX_LENGTH = 1000; // keep in sync with backend ChatDto
export const MAX_CART_LINE_QUANTITY = 99;
/** Display-only estimate; the real shipping fee is computed by the backend per seller order. */
export const SHIPPING_FEE_PER_SELLER_ORDER_ESTIMATE = 30_000;
