import type { ProductFilters } from '@/types/api';

export const PAGE_SIZE = 12;
export const SORT_OPTIONS: { value: NonNullable<ProductFilters['sort']>; label: string }[] = [
  { value: 'newest', label: 'Mới nhất' },
  { value: 'price_asc', label: 'Giá tăng dần' },
  { value: 'price_desc', label: 'Giá giảm dần' },
];

const int = (v: string | null): number | undefined => {
  if (v === null || v.trim() === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : undefined;
};

/** URL query string is the single source of truth for the product list (shareable, back-button friendly). */
export function parseFilters(p: URLSearchParams): ProductFilters {
  const sort = p.get('sort');
  const rating = p.get('minRating');
  return {
    q: p.get('q') || undefined,
    category: p.get('category') || undefined,
    brand: p.get('brand') || undefined,
    province: p.get('province') || undefined,
    minPrice: int(p.get('minPrice')),
    maxPrice: int(p.get('maxPrice')),
    minRating: rating !== null && Number(rating) >= 0 && Number(rating) <= 5 && rating !== '' ? Number(rating) : undefined,
    inStock: p.get('inStock') === 'true' ? true : undefined,
    sort: SORT_OPTIONS.some((o) => o.value === sort) ? (sort as ProductFilters['sort']) : undefined,
    page: Math.max(1, int(p.get('page')) ?? 1),
    limit: PAGE_SIZE,
  };
}

export function toSearchParams(f: ProductFilters): URLSearchParams {
  const out = new URLSearchParams();
  (Object.entries(f) as [keyof ProductFilters, unknown][]).forEach(([k, v]) => {
    if (k === 'limit' || v === undefined || v === '' || v === false) return;
    if (k === 'page' && v === 1) return;
    out.set(k, String(v));
  });
  return out;
}

/** Returns an error message for an invalid price range (backend answers 400 INVALID_PRICE_RANGE). */
export const priceRangeError = (min?: number, max?: number): string | null =>
  min !== undefined && max !== undefined && min > max ? 'Giá tối thiểu không được lớn hơn giá tối đa' : null;
