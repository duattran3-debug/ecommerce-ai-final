import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { catalogApi } from '@/api/catalog';
import { ProductCard } from '@/components/ProductCard';
import { QueryState } from '@/components/QueryState';
import { qk } from '@/lib/queryKeys';
import { useAuth } from '@/store/auth';
import { useCategories } from './useCategories';

const HOME_FILTERS = { sort: 'newest', limit: 8, page: 1 } as const;

export function HomePage() {
  const role = useAuth((s) => s.user?.role);
  const categories = useCategories();
  const latest = useQuery({ queryKey: qk.products(HOME_FILTERS), queryFn: () => catalogApi.search(HOME_FILTERS) });

  return (
    <>
      <section className="bg-primary-subtle rounded-3 p-4 p-md-5 mb-4">
        <h1 className="display-6 fw-bold">Mua sắm cùng trợ lý AI</h1>
        <p className="lead mb-3">Nói bạn cần gì — trợ lý sẽ chọn sản phẩm thật, thêm vào giỏ, bạn chỉ cần kiểm tra và thanh toán.</p>
        <Link to="/products" className="btn btn-primary me-2">Xem sản phẩm</Link>
        {role === 'customer' && <span className="text-muted small">Bấm biểu tượng chat ở góc phải để trò chuyện với trợ lý.</span>}
        {!role && <Link to="/login" className="btn btn-outline-primary">Đăng nhập để dùng trợ lý</Link>}
      </section>

      {!!categories.data?.length && (
        <section className="mb-4">
          <h2 className="h5 mb-3">Danh mục</h2>
          <div className="d-flex flex-wrap gap-2">
            {categories.data.map((c) => <Link key={c.id} to={`/products?category=${c.slug}`} className="btn btn-outline-secondary btn-sm">{c.name}</Link>)}
          </div>
        </section>
      )}

      <section>
        <div className="d-flex justify-content-between align-items-center mb-3">
          <h2 className="h5 mb-0">Sản phẩm mới</h2>
          <Link to="/products" className="small">Xem tất cả →</Link>
        </div>
        <QueryState data={latest.data} isLoading={latest.isLoading} error={latest.error} onRetry={() => void latest.refetch()}
          isEmpty={(d) => d.data.length === 0} emptyText="Chưa có sản phẩm.">
          {(d) => <div className="row row-cols-2 row-cols-md-4 g-3">{d.data.map((p) => <div className="col" key={p.id}><ProductCard product={p} /></div>)}</div>}
        </QueryState>
      </section>
    </>
  );
}
