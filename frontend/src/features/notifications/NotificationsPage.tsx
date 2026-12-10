import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { notificationsApi } from '@/api/notifications';
import { Pagination } from '@/components/Pagination';
import { QueryState } from '@/components/QueryState';
import { errorMessage } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import { qk } from '@/lib/queryKeys';
import { useAuth } from '@/store/auth';
import { toast } from '@/store/toast';
import type { NotificationView, Role } from '@/types/api';

const PAGE_SIZE = 20;

function targetOf(n: NotificationView, role: Role): string | null {
  const orderId = typeof n.payload?.orderId === 'string' ? n.payload.orderId : null;
  if (!orderId) return null;
  return role === 'customer' ? `/orders/${orderId}` : role === 'seller' ? '/seller/orders' : null;
}

export function NotificationsPage() {
  const role = useAuth((s) => s.user!.role);
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const q = useQuery({ queryKey: [...qk.notifications, page, unreadOnly], queryFn: () => notificationsApi.list(page, PAGE_SIZE, unreadOnly) });
  const refresh = () => void qc.invalidateQueries({ queryKey: qk.notifications });
  const markRead = useMutation({ mutationFn: notificationsApi.markRead, onSuccess: refresh, onError: (e) => toast.error(errorMessage(e)) });
  const markAll = useMutation({ mutationFn: notificationsApi.markAllRead, onSuccess: refresh, onError: (e) => toast.error(errorMessage(e)) });

  return (
    <>
      <div className="d-flex justify-content-between align-items-center mb-3">
        <h1 className="h4 mb-0">Thông báo</h1>
        <div className="d-flex gap-3 align-items-center">
          <div className="form-check mb-0">
            <input id="unread-only" className="form-check-input" type="checkbox" checked={unreadOnly} onChange={(e) => { setUnreadOnly(e.target.checked); setPage(1); }} />
            <label htmlFor="unread-only" className="form-check-label small">Chỉ chưa đọc</label>
          </div>
          <button className="btn btn-sm btn-outline-secondary" disabled={markAll.isPending} onClick={() => markAll.mutate()}>Đánh dấu đã đọc tất cả</button>
        </div>
      </div>
      <QueryState data={q.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()}
        isEmpty={(d) => d.data.length === 0} emptyText="Chưa có thông báo nào.">
        {(d) => (
          <>
            <ul className="list-group shadow-sm">
              {d.data.map((n) => {
                const to = targetOf(n, role);
                return (
                  <li key={n.id} className={`list-group-item d-flex justify-content-between align-items-start ${n.isRead ? '' : 'list-group-item-primary'}`}>
                    <div>
                      <div className="fw-medium">{n.title}</div>
                      <div className="small">{n.body}</div>
                      <div className="small text-muted">{formatDateTime(n.createdAt)}{to && <> · <Link to={to}>Xem chi tiết</Link></>}</div>
                    </div>
                    {!n.isRead && <button className="btn btn-sm btn-link" onClick={() => markRead.mutate(n.id)}>Đã đọc</button>}
                  </li>
                );
              })}
            </ul>
            <Pagination {...d.meta} onChange={setPage} />
          </>
        )}
      </QueryState>
    </>
  );
}
