import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { sellerApi } from '@/api/seller';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Pagination } from '@/components/Pagination';
import { QueryState } from '@/components/QueryState';
import { StatusBadge } from '@/components/StatusBadge';
import { errorMessage } from '@/lib/errors';
import { formatVnd } from '@/lib/format';
import { PRODUCT_STATUS_LABEL } from '@/lib/labels';
import { qk } from '@/lib/queryKeys';
import { toast } from '@/store/toast';
import type { ProductStatus, SellerProduct } from '@/types/api';

export function SellerProductsPage() {
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<ProductStatus | ''>('');
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [hiding, setHiding] = useState<SellerProduct | null>(null);
  const params = { page, limit: 15, q: term || undefined, status: status || undefined };
  const q = useQuery({ queryKey: [...qk.sellerProducts, params], queryFn: () => sellerApi.products(params), placeholderData: (p) => p });
  const hide = useMutation({
    mutationFn: (id: string) => sellerApi.deleteProduct(id),
    onSuccess: () => { toast.success('Đã ẩn sản phẩm'); setHiding(null); void qc.invalidateQueries({ queryKey: qk.sellerProducts }); },
    onError: (e) => { toast.error(errorMessage(e)); setHiding(null); },
  });

  return (
    <>
      <div className="d-flex justify-content-between align-items-center mb-3">
        <h1 className="h4 mb-0">Sản phẩm & tồn kho</h1>
        <Link to="/seller/products/new" className="btn btn-primary">+ Thêm sản phẩm</Link>
      </div>
      <form className="d-flex gap-2 mb-3" onSubmit={(e) => { e.preventDefault(); setTerm(search.trim()); setPage(1); }}>
        <input className="form-control w-auto" placeholder="Tìm theo tên…" value={search} maxLength={100} onChange={(e) => setSearch(e.target.value)} aria-label="Tìm theo tên" />
        <select className="form-select w-auto" aria-label="Trạng thái" value={status} onChange={(e) => { setStatus(e.target.value as ProductStatus | ''); setPage(1); }}>
          <option value="">Mọi trạng thái</option>
          {(Object.keys(PRODUCT_STATUS_LABEL) as ProductStatus[]).map((s) => <option key={s} value={s}>{PRODUCT_STATUS_LABEL[s].text}</option>)}
        </select>
        <button className="btn btn-outline-primary">Tìm</button>
      </form>
      <QueryState data={q.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()} isEmpty={(d) => d.data.length === 0} emptyText="Chưa có sản phẩm nào.">
        {(d) => (
          <>
            <div className="card shadow-sm table-responsive"><table className="table table-hover align-middle mb-0">
              <thead><tr><th>Tên</th><th>Giá</th><th>Tồn kho</th><th>Trạng thái</th><th /></tr></thead>
              <tbody>{d.data.map((p) => (
                <tr key={p.id}>
                  <td>{p.name}<div className="small text-muted">{p.brand}</div></td>
                  <td>{formatVnd(p.price)}</td>
                  <td className={p.stockQty <= 5 ? 'text-danger fw-bold' : ''}>{p.stockQty}</td>
                  <td><StatusBadge label={PRODUCT_STATUS_LABEL[p.status]} /></td>
                  <td className="text-end text-nowrap">
                    <Link className="btn btn-sm btn-outline-secondary me-2" to={`/seller/products/${p.id}`}>Sửa</Link>
                    {p.status !== 'hidden' && <button className="btn btn-sm btn-outline-danger" onClick={() => setHiding(p)}>Ẩn</button>}
                  </td>
                </tr>
              ))}</tbody>
            </table></div>
            <Pagination {...d.meta} onChange={setPage} />
          </>
        )}
      </QueryState>
      {hiding && <ConfirmDialog title="Ẩn sản phẩm" danger confirmText="Ẩn" busy={hide.isPending} onClose={() => setHiding(null)} onConfirm={() => hide.mutate(hiding.id)}
        message={`"${hiding.name}" sẽ không còn hiển thị cho khách. Sản phẩm đã từng được đặt vẫn được giữ lại trong lịch sử đơn hàng.`} />}
    </>
  );
}
