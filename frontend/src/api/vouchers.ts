import { http } from '@/lib/http';

export interface VoucherQuote {
  code: string;
  name: string;
  subtotal: number;
  discountTotal: number;
}

export const vouchersApi = {
  quote: (code: string) => http.post<VoucherQuote>('/vouchers/quote', { code }).then((r) => r.data),
};
