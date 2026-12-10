import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { adminApi } from '@/api/admin';
import { QueryState } from '@/components/QueryState';
import { OrderStatusBreakdown, RangeSelect, RevenueChart, StatCard } from '@/features/dashboard/widgets';
import { formatVnd } from '@/lib/format';
import { qk } from '@/lib/queryKeys';
import type { DashboardRange } from '@/types/api';

export function AdminDashboardPage() {
  const [range, setRange] = useState<DashboardRange>('7d');
  const q = useQuery({ queryKey: [...qk.admin, 'dashboard', range], queryFn: () => adminApi.dashboard(range) });
  return (
    <>
      <div className="d-flex justify-content-between align-items-center mb-3">
        <h1 className="h4 mb-0">Tổng quan toàn sàn</h1><RangeSelect value={range} onChange={setRange} />
      </div>
      <QueryState data={q.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()}>
        {(d) => (
          <>
            <div className="row g-3 mb-3">
              <div className="col-6 col-lg-3"><StatCard label="GMV (không gồm đơn hủy)" value={formatVnd(d.totals.gmv)} /></div>
              <div className="col-6 col-lg-3"><StatCard label="Doanh thu (đã giao)" value={formatVnd(d.totals.revenue)} /></div>
              <div className="col-6 col-lg-3"><StatCard label="Đơn hàng trong kỳ" value={d.totals.orders} /></div>
              <div className="col-6 col-lg-3"><StatCard label="Người dùng" value={d.totals.users} /></div>
              <div className="col-6 col-lg-3"><StatCard label="Shop đang hoạt động" value={d.totals.activeSellers} /></div>
              <div className="col-6 col-lg-3"><StatCard label="Shop chờ duyệt" value={d.totals.pendingSellers} /></div>
            </div>
            <div className="row g-3 mb-3">
              <div className="col-lg-8"><RevenueChart points={d.revenueByDay} /></div>
              <div className="col-lg-4"><OrderStatusBreakdown counts={d.ordersByStatus} /></div>
            </div>
            <div className="card shadow-sm"><div className="card-body">
              <h2 className="h6">Top cửa hàng theo doanh thu</h2>
              {d.topShops.length === 0 ? <div className="text-muted small">Chưa có dữ liệu.</div> : (
                <table className="table table-sm mb-0"><thead><tr><th>Cửa hàng</th><th className="text-end">Đơn đã giao</th><th className="text-end">Doanh thu</th></tr></thead>
                  <tbody>{d.topShops.map((s) => <tr key={s.sellerId}><td>{s.shopName}</td><td className="text-end">{s.orders}</td><td className="text-end">{formatVnd(s.revenue)}</td></tr>)}</tbody></table>
              )}
            </div></div>
          </>
        )}
      </QueryState>
    </>
  );
}
