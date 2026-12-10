import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ordersApi } from '@/api/orders';
import { Pagination } from '@/components/Pagination';
import { QueryState } from '@/components/QueryState';
import { StatusBadge } from '@/components/StatusBadge';
import { formatDateTime, formatVnd } from '@/lib/format';
import { ORDER_LABEL, PAYMENT_LABEL } from '@/lib/labels';
import { qk } from '@/lib/queryKeys';

export function OrdersPage() {
  const [page, setPage] = useState(1);
  const q = useQuery({ queryKey: qk.orders(page), queryFn: () => ordersApi.list(page), placeholderData: (p) => p });
  return (
    <>
      <h1 className="h4 mb-3">Đơn hàng của tôi</h1>
      <QueryState data={q.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()}
        isEmpty={(d) => d.data.length === 0} emptyText="Bạn chưa có đơn hàng nào." emptyAction={<Link to="/products" className="btn btn-primary">Mua sắm ngay</Link>}>
        {(d) => (
          <>
            <div className="table-responsive card shadow-sm"><table className="table table-hover align-middle mb-0">
              <thead><tr><th>Mã đơn</th><th>Ngày đặt</th><th>Số shop</th><th>Tổng tiền</th><th>Trạng thái</th><th>Thanh toán</th></tr></thead>
              <tbody>
                {d.data.map((o) => (
                  <tr key={o.id}>
                    <td><Link to={`/orders/${o.id}`}>#{o.id.slice(0, 8)}</Link></td>
                    <td>{formatDateTime(o.createdAt)}</td>
                    <td>{o.sellerOrderCount}</td>
                    <td>{formatVnd(o.grandTotal)}</td>
                    <td><StatusBadge label={ORDER_LABEL[o.status]} /></td>
                    <td><StatusBadge label={PAYMENT_LABEL[o.paymentStatus]} /></td>
                  </tr>
                ))}
              </tbody>
            </table></div>
            <Pagination {...d.meta} onChange={setPage} />
          </>
        )}
      </QueryState>
    </>
  );
}
