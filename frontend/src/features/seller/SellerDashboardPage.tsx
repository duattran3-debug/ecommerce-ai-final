import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { sellerApi } from '@/api/seller';
import { QueryState } from '@/components/QueryState';
import { OrderStatusBreakdown, RangeSelect, RevenueChart, StatCard } from '@/features/dashboard/widgets';
import { formatVnd } from '@/lib/format';
import { qk } from '@/lib/queryKeys';
import type { DashboardRange } from '@/types/api';

export function SellerDashboardPage() {
  const [range, setRange] = useState<DashboardRange>('7d');
  const q = useQuery({ queryKey: [...qk.sellerDashboard, range], queryFn: () => sellerApi.dashboard(range) });
  return (
    <>
      <div className="d-flex justify-content-between align-items-center mb-3">
        <h1 className="h4 mb-0">Tổng quan cửa hàng</h1><RangeSelect value={range} onChange={setRange} />
      </div>
      <QueryState data={q.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()}>
        {(d) => (
          <>
            <div className="row g-3 mb-3">
              <div className="col-6 col-lg-3"><StatCard label="Doanh thu (đã giao)" value={formatVnd(d.totals.revenue)} /></div>
              <div className="col-6 col-lg-3"><StatCard label="Doanh thu đang xử lý" value={formatVnd(d.totals.pendingRevenue)} /></div>
              <div className="col-6 col-lg-3"><StatCard label="Số đơn" value={d.totals.orders} /></div>
              <div className="col-6 col-lg-3"><StatCard label="Chờ xác nhận" value={d.totals.ordersByStatus.pending} hint="Cần xử lý" /></div>
            </div>
            <div className="row g-3 mb-3">
              <div className="col-lg-8"><RevenueChart points={d.revenueByDay} /></div>
              <div className="col-lg-4"><OrderStatusBreakdown counts={d.totals.ordersByStatus} /></div>
            </div>
            <div className="row g-3">
              <div className="col-lg-6"><div className="card shadow-sm h-100"><div className="card-body">
                <h2 className="h6">Bán chạy nhất</h2>
                {d.topProducts.length === 0 ? <div className="text-muted small">Chưa có dữ liệu.</div> : (
                  <table className="table table-sm mb-0"><thead><tr><th>Sản phẩm</th><th className="text-end">SL</th><th className="text-end">Doanh thu</th></tr></thead>
                    <tbody>{d.topProducts.map((p) => <tr key={p.productId}><td>{p.name}</td><td className="text-end">{p.quantity}</td><td className="text-end">{formatVnd(p.revenue)}</td></tr>)}</tbody></table>
                )}
              </div></div></div>
              <div className="col-lg-6"><div className="card shadow-sm h-100"><div className="card-body">
                <h2 className="h6">Sắp hết hàng (≤ 5)</h2>
                {d.lowStock.length === 0 ? <div className="text-muted small">Không có sản phẩm sắp hết hàng.</div> : (
                  <ul className="list-group list-group-flush">{d.lowStock.map((p) => (
                    <li key={p.id} className="list-group-item d-flex justify-content-between px-0"><Link to={`/seller/products/${p.id}`}>{p.name}</Link>
                      <span className={`badge ${p.stockQty === 0 ? 'text-bg-danger' : 'text-bg-warning'}`}>Còn {p.stockQty}</span></li>
                  ))}</ul>
                )}
              </div></div></div>
            </div>
          </>
        )}
      </QueryState>
    </>
  );
}
