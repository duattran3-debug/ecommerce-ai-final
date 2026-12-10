export const API_URL: string = import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api/v1';
export const WS_URL: string = import.meta.env.VITE_WS_URL ?? 'http://localhost:3000';
export const AI_MESSAGE_MAX_LENGTH = 1000; // keep in sync with backend ChatDto
export const MAX_CART_LINE_QUANTITY = 99;
/** Display-only estimate; the real shipping fee is computed by the backend per seller order. */
export const SHIPPING_FEE_PER_SELLER_ORDER_ESTIMATE = 30_000;
