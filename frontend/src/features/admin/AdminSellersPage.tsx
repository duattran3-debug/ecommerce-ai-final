import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminApi } from '@/api/admin';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Pagination } from '@/components/Pagination';
import { QueryState } from '@/components/QueryState';
import { StatusBadge } from '@/components/StatusBadge';
import { errorMessage } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import { SHOP_STATUS_LABEL } from '@/lib/labels';
import { qk } from '@/lib/queryKeys';
import { toast } from '@/store/toast';
import type { AdminSeller, SellerStatus } from '@/types/api';

// Mirrors backend seller-status.ts: pending->active, active<->locked.
const ACTIONS: Record<SellerStatus, { to: SellerStatus; label: string; danger?: boolean }[]> = {
  pending: [{ to: 'active', label: 'Duyệt' }],
  active: [{ to: 'locked', label: 'Khóa', danger: true }],
  locked: [{ to: 'active', label: 'Mở khóa' }],
};

export function AdminSellersPage() {
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<SellerStatus | ''>('pending');
  const [pending, setPending] = useState<{ shop: AdminSeller; to: SellerStatus; label: string } | null>(null);
  const params = { page, limit: 15, status: status || undefined };
  const q = useQuery({ queryKey: [...qk.admin, 'sellers', params], queryFn: () => adminApi.sellers(params), placeholderData: (p) => p });
  const change = useMutation({
    mutationFn: (v: { id: string; to: SellerStatus }) => adminApi.setSellerStatus(v.id, v.to),
    onSuccess: () => { toast.success('Đã cập nhật cửa hàng'); void qc.invalidateQueries({ queryKey: qk.admin }); },
    onError: (e) => toast.error(errorMessage(e)),
    onSettled: () => setPending(null),
  });

  return (
    <>
      <div className="d-flex justify-content-between align-items-center mb-3">
        <h1 className="h4 mb-0">Cửa hàng</h1>
        <select className="form-select w-auto" aria-label="Lọc trạng thái" value={status} onChange={(e) => { setStatus(e.target.value as SellerStatus | ''); setPage(1); }}>
          <option value="">Tất cả</option>
          {(Object.keys(SHOP_STATUS_LABEL) as SellerStatus[]).map((s) => <option key={s} value={s}>{SHOP_STATUS_LABEL[s].text}</option>)}
        </select>
      </div>
      <QueryState data={q.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()} isEmpty={(d) => d.data.length === 0} emptyText="Không có cửa hàng nào.">
        {(d) => (
          <>
            <div className="card shadow-sm table-responsive"><table className="table align-middle mb-0">
              <thead><tr><th>Cửa hàng</th><th>Chủ shop</th><th>Tỉnh/TP</th><th>Đăng ký</th><th>Trạng thái</th><th /></tr></thead>
              <tbody>{d.data.map((s) => (
                <tr key={s.id}>
                  <td>{s.shopName}<div className="small text-muted">{s.description}</div></td>
                  <td>{s.user.fullName}<div className="small text-muted">{s.user.email}</div></td>
                  <td>{s.province}</td><td>{formatDateTime(s.createdAt)}</td>
                  <td><StatusBadge label={SHOP_STATUS_LABEL[s.status]} /></td>
                  <td className="text-end">{ACTIONS[s.status].map((a) => (
                    <button key={a.to} className={`btn btn-sm ${a.danger ? 'btn-outline-danger' : 'btn-primary'}`} onClick={() => setPending({ shop: s, to: a.to, label: a.label })}>{a.label}</button>
                  ))}</td>
                </tr>
              ))}</tbody>
            </table></div>
            <Pagination {...d.meta} onChange={setPage} />
          </>
        )}
      </QueryState>
      {pending && <ConfirmDialog title={`${pending.label} cửa hàng`} danger={pending.to === 'locked'} confirmText={pending.label} busy={change.isPending}
        message={`${pending.label} "${pending.shop.shopName}"?`} onClose={() => setPending(null)} onConfirm={() => change.mutate({ id: pending.shop.id, to: pending.to })} />}
    </>
  );
}
