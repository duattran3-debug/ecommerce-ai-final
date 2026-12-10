import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { catalogApi } from '@/api/catalog';
import { Pagination } from '@/components/Pagination';
import { ProductCard } from '@/components/ProductCard';
import { QueryState } from '@/components/QueryState';
import { qk } from '@/lib/queryKeys';
import { flattenCategories, useCategories } from './useCategories';
import { parseFilters, priceRangeError, SORT_OPTIONS, toSearchParams } from './filters';

export function ProductsPage() {
  const [params, setParams] = useSearchParams();
  const filters = parseFilters(params);
  const categories = useCategories();
  const query = useQuery({ queryKey: qk.products(filters), queryFn: () => catalogApi.search(filters), placeholderData: (prev) => prev });

  // Local draft of the sidebar form; applied to the URL on submit.
  const [draft, setDraft] = useState({ ...filters });
  useEffect(() => { setDraft({ ...parseFilters(params) }); }, [params]);
  const rangeError = priceRangeError(draft.minPrice, draft.maxPrice);

  const apply = (e: FormEvent) => {
    e.preventDefault();
    if (rangeError) return;
    setParams(toSearchParams({ ...draft, page: 1 }));
  };
  const numberOrUndef = (v: string) => (v === '' ? undefined : Math.max(0, Math.floor(Number(v))));

  return (
    <div className="row g-4">
      <aside className="col-lg-3">
        <form className="card card-body shadow-sm" onSubmit={apply}>
          <h2 className="h6">Bộ lọc</h2>
          <label className="form-label small mb-1" htmlFor="f-cat">Danh mục</label>
          <select id="f-cat" className="form-select form-select-sm mb-2" value={draft.category ?? ''} onChange={(e) => setDraft({ ...draft, category: e.target.value || undefined })}>
            <option value="">Tất cả</option>
            {flattenCategories(categories.data ?? []).map((c) => <option key={c.id} value={c.slug}>{c.label}</option>)}
          </select>
          <label className="form-label small mb-1" htmlFor="f-brand">Thương hiệu (cách nhau bằng dấu phẩy)</label>
          <input id="f-brand" className="form-control form-control-sm mb-2" value={draft.brand ?? ''} maxLength={200} onChange={(e) => setDraft({ ...draft, brand: e.target.value || undefined })} />
          <label className="form-label small mb-1">Khoảng giá (đ)</label>
          <div className="d-flex gap-2 mb-1">
            <input aria-label="Giá từ" type="number" min={0} className="form-control form-control-sm" placeholder="Từ" value={draft.minPrice ?? ''} onChange={(e) => setDraft({ ...draft, minPrice: numberOrUndef(e.target.value) })} />
            <input aria-label="Giá đến" type="number" min={0} className="form-control form-control-sm" placeholder="Đến" value={draft.maxPrice ?? ''} onChange={(e) => setDraft({ ...draft, maxPrice: numberOrUndef(e.target.value) })} />
          </div>
          {rangeError && <div className="text-danger small mb-1">{rangeError}</div>}
          <label className="form-label small mb-1 mt-1" htmlFor="f-prov">Tỉnh/thành của shop</label>
          <input id="f-prov" className="form-control form-control-sm mb-2" value={draft.province ?? ''} maxLength={100} onChange={(e) => setDraft({ ...draft, province: e.target.value || undefined })} />
          <label className="form-label small mb-1" htmlFor="f-rate">Đánh giá tối thiểu</label>
          <select id="f-rate" className="form-select form-select-sm mb-2" value={draft.minRating ?? ''} onChange={(e) => setDraft({ ...draft, minRating: e.target.value === '' ? undefined : Number(e.target.value) })}>
            <option value="">Mọi mức</option>
            {[4, 3, 2].map((r) => <option key={r} value={r}>Từ {r} sao</option>)}
          </select>
          <div className="form-check mb-3">
            <input id="f-stock" type="checkbox" className="form-check-input" checked={draft.inStock === true} onChange={(e) => setDraft({ ...draft, inStock: e.target.checked || undefined })} />
            <label htmlFor="f-stock" className="form-check-label small">Chỉ hiện sản phẩm còn hàng</label>
          </div>
          <button className="btn btn-primary btn-sm mb-2" disabled={!!rangeError}>Áp dụng</button>
          <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setParams({})}>Xóa bộ lọc</button>
        </form>
      </aside>

      <section className="col-lg-9">
        <div className="d-flex justify-content-between align-items-center mb-3">
          <h1 className="h5 mb-0">{filters.q ? `Kết quả cho "${filters.q}"` : 'Tất cả sản phẩm'}</h1>
          <select aria-label="Sắp xếp" className="form-select form-select-sm w-auto" value={filters.sort ?? 'newest'}
            onChange={(e) => setParams(toSearchParams({ ...filters, sort: e.target.value as typeof filters.sort, page: 1 }))}>
            {SORT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
        <QueryState data={query.data} isLoading={query.isLoading} error={query.error} onRetry={() => void query.refetch()}
          isEmpty={(d) => d.data.length === 0} emptyText="Không tìm thấy sản phẩm phù hợp.">
          {(d) => (
            <>
              <div className="row row-cols-2 row-cols-md-3 g-3">
                {d.data.map((p) => <div className="col" key={p.id}><ProductCard product={p} /></div>)}
              </div>
              <Pagination {...d.meta} onChange={(page) => { setParams(toSearchParams({ ...filters, page })); window.scrollTo({ top: 0 }); }} />
            </>
          )}
        </QueryState>
      </section>
    </div>
  );
}
