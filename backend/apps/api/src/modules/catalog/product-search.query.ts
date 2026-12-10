// Builds the public product search as ONE parameterized SQL statement.
// Rules: the SQL text is made of constants only; every user-supplied value goes through a $n placeholder
// (with an explicit cast), and LIKE wildcards in the keyword are escaped. Pure function -> unit-testable.

export const PRODUCT_SORTS = ['newest', 'price_asc', 'price_desc'] as const;
export type ProductSort = (typeof PRODUCT_SORTS)[number];

export interface ProductSearchFilters {
  q?: string; // keywords; every word must appear in name or description (accent- and case-insensitive)
  category?: string; // category id OR slug; includes its child categories
  brand?: string; // one brand or a comma-separated list (case-insensitive exact match)
  minPrice?: number; // VND
  maxPrice?: number; // VND
  sellerId?: string; // seller_profiles.id
  province?: string; // shop province (accent- and case-insensitive)
  minRating?: number; // 0..5
  inStock?: boolean; // only products with stock_qty > 0
  sort?: ProductSort;
}

export const MAX_KEYWORDS = 6;
export const MAX_BRANDS = 5;

export const escapeLike = (s: string): string => s.replace(/[\\%_]/g, (c) => `\\${c}`);

// Must match the expression of the GIN index created in prisma/sql/checks_and_search.sql.
const HAYSTACK = `immutable_unaccent(lower(p.name || ' ' || coalesce(p.description, '')))`;

const ORDER_BY: Record<ProductSort, string> = {
  newest: 'p.created_at DESC, p.id',
  price_asc: 'p.price ASC, p.id',
  price_desc: 'p.price DESC, p.id',
};

export interface BuiltSearchQuery {
  dataSql: string;
  dataParams: unknown[];
  countSql: string;
  countParams: unknown[];
}

export function buildSearchQuery(f: ProductSearchFilters, page: { page: number; limit: number }): BuiltSearchQuery {
  const params: unknown[] = [];
  const add = (value: unknown, cast: string): string => {
    params.push(value);
    return `$${params.length}::${cast}`;
  };

  // Visibility: only active, not soft-deleted products of ACTIVE shops (BR-03 / FR-03).
  const where: string[] = ["p.status = 'active'", 'p.deleted_at IS NULL', "s.status = 'active'"];

  for (const word of (f.q ?? '').trim().split(/\s+/).filter(Boolean).slice(0, MAX_KEYWORDS)) {
    where.push(`${HAYSTACK} LIKE '%' || immutable_unaccent(lower(${add(escapeLike(word), 'text')})) || '%'`);
  }
  if (f.category) {
    const c = add(f.category, 'text');
    where.push(
      `p.category_id IN (SELECT c.id FROM categories c WHERE c.slug = ${c} OR c.id::text = ${c} ` +
        `OR c.parent_id IN (SELECT c2.id FROM categories c2 WHERE c2.slug = ${c} OR c2.id::text = ${c}))`,
    );
  }
  const brands = (f.brand ?? '').split(',').map((b) => b.trim().toLowerCase()).filter(Boolean).slice(0, MAX_BRANDS);
  if (brands.length) where.push(`lower(p.brand) IN (${brands.map((b) => add(b, 'text')).join(', ')})`);
  if (f.minPrice !== undefined) where.push(`p.price >= ${add(f.minPrice, 'int')}`);
  if (f.maxPrice !== undefined) where.push(`p.price <= ${add(f.maxPrice, 'int')}`);
  if (f.sellerId) where.push(`p.seller_id = ${add(f.sellerId, 'uuid')}`);
  if (f.province) where.push(`immutable_unaccent(lower(s.province)) = immutable_unaccent(lower(${add(f.province, 'text')}))`);
  if (f.minRating !== undefined) where.push(`p.rating_avg >= ${add(f.minRating, 'float8')}`);
  if (f.inStock) where.push('p.stock_qty > 0');

  const from = 'FROM products p JOIN seller_profiles s ON s.id = p.seller_id';
  const whereSql = `WHERE ${where.join(' AND ')}`;
  const filterParams = [...params];

  const limit = add(page.limit, 'int');
  const offset = add((page.page - 1) * page.limit, 'int');
  const dataSql =
    `SELECT p.id, p.name, p.slug, p.brand, p.price, p.stock_qty AS "stockQty", p.rating_avg AS "ratingAvg", ` +
    `p.category_id AS "categoryId", p.seller_id AS "sellerId", s.shop_name AS "shopName", s.province AS "province", ` +
    `(SELECT i.url FROM product_images i WHERE i.product_id = p.id ORDER BY i.sort_order, i.created_at LIMIT 1) AS "imageUrl" ` +
    `${from} ${whereSql} ORDER BY ${ORDER_BY[f.sort ?? 'newest']} LIMIT ${limit} OFFSET ${offset}`;

  return {
    dataSql,
    dataParams: [...params],
    countSql: `SELECT COUNT(*)::int AS count ${from} ${whereSql}`,
    countParams: filterParams,
  };
}
