import { buildSearchQuery, escapeLike, MAX_BRANDS, MAX_KEYWORDS } from './product-search.query';

const PAGE = { page: 1, limit: 20 };

describe('buildSearchQuery', () => {
  it('always restricts to active, non-deleted products of active shops', () => {
    const { dataSql, countSql } = buildSearchQuery({}, PAGE);
    for (const sql of [dataSql, countSql]) {
      expect(sql).toContain("p.status = 'active'");
      expect(sql).toContain('p.deleted_at IS NULL');
      expect(sql).toContain("s.status = 'active'");
    }
  });

  it('never puts user input into the SQL text (injection attempt only appears as a parameter)', () => {
    const evil = "x'; DROP TABLE products; --";
    const q = buildSearchQuery(
      { q: evil, category: evil, brand: evil, province: evil, sellerId: evil, minPrice: 1, maxPrice: 2, minRating: 3, inStock: true, sort: 'price_asc' },
      PAGE,
    );
    expect(q.dataSql).not.toContain('DROP');
    expect(q.countSql).not.toContain('DROP');
    expect(q.dataParams.some((p) => String(p).includes('DROP'))).toBe(true);
  });

  it('every placeholder has a matching param and an explicit cast', () => {
    const q = buildSearchQuery({ q: 'vợt cầu', category: 'cau-long', brand: 'Yonex,Lining', minPrice: 5, maxPrice: 9, sellerId: 'x', province: 'Hà Nội', minRating: 4 }, { page: 3, limit: 10 });
    const used = [...q.dataSql.matchAll(/\$(\d+)::/g)].map((m) => Number(m[1]));
    expect(Math.max(...used)).toBe(q.dataParams.length);
    expect(new Set(used).size).toBe(q.dataParams.length);
    expect(q.dataSql.match(/\$\d+(?!\d|::)/g)).toBeNull(); // no bare placeholder without a cast
    expect(q.countParams).toHaveLength(q.dataParams.length - 2); // count has no limit/offset
    expect(q.dataParams.slice(-2)).toEqual([10, 20]); // limit, offset = (3-1)*10
  });

  it('every keyword must match (AND) and LIKE wildcards are escaped', () => {
    const q = buildSearchQuery({ q: '  vợt   50%_off\\ ' }, PAGE);
    expect(q.dataParams.slice(0, 2)).toEqual(['vợt', '50\\%\\_off\\\\']);
    expect((q.dataSql.match(/immutable_unaccent\(lower\(p\.name/g) ?? []).length).toBe(2);
    expect(escapeLike('100%_\\')).toBe('100\\%\\_\\\\');
  });

  it('caps keywords and brands', () => {
    const q = buildSearchQuery({ q: 'a b c d e f g h i j', brand: 'a,b,c,d,e,f,g,h' }, PAGE);
    const texts = q.dataParams.filter((p) => typeof p === 'string');
    expect(texts).toHaveLength(MAX_KEYWORDS + MAX_BRANDS);
  });

  it('brand list is lower-cased and trimmed', () => {
    const q = buildSearchQuery({ brand: ' Yonex , LINING ,, ' }, PAGE);
    expect(q.dataParams.slice(0, 2)).toEqual(['yonex', 'lining']);
  });

  it('category matches by slug or id and includes children', () => {
    const { dataSql } = buildSearchQuery({ category: 'the-thao' }, PAGE);
    expect(dataSql).toContain('c.parent_id IN (SELECT c2.id');
    expect(dataSql).toMatch(/c\.slug = \$1::text OR c\.id::text = \$1::text/);
  });

  it.each([
    ['newest', 'p.created_at DESC, p.id'],
    ['price_asc', 'p.price ASC, p.id'],
    ['price_desc', 'p.price DESC, p.id'],
  ] as const)('sort=%s', (sort, order) => {
    expect(buildSearchQuery({ sort }, PAGE).dataSql).toContain(`ORDER BY ${order} LIMIT`);
  });

  it('defaults to newest and omits filters that are not given', () => {
    const q = buildSearchQuery({}, PAGE);
    expect(q.dataSql).toContain('ORDER BY p.created_at DESC');
    expect(q.dataParams).toEqual([20, 0]);
    expect(q.countParams).toEqual([]);
  });
});
