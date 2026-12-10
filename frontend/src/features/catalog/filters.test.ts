import { describe, expect, it } from 'vitest';
import { parseFilters, priceRangeError, toSearchParams } from './filters';

describe('product filters <-> URL', () => {
  it('parses valid params and ignores garbage', () => {
    const f = parseFilters(new URLSearchParams('q=vot&minPrice=100&maxPrice=abc&sort=hack&minRating=9&page=-3&inStock=true'));
    expect(f).toMatchObject({ q: 'vot', minPrice: 100, maxPrice: undefined, sort: undefined, minRating: undefined, page: 1, inStock: true });
  });
  it('round-trips and omits defaults', () => {
    const f = parseFilters(new URLSearchParams('category=cau-long&page=2&sort=price_asc'));
    expect(toSearchParams(f).toString()).toBe('category=cau-long&sort=price_asc&page=2');
    expect(toSearchParams({ page: 1, limit: 12 }).toString()).toBe('');
  });
  it('detects an inverted price range', () => {
    expect(priceRangeError(500, 100)).not.toBeNull();
    expect(priceRangeError(100, 500)).toBeNull();
    expect(priceRangeError(undefined, 500)).toBeNull();
  });
});
