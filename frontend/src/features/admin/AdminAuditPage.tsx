import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { adminApi, type AuditQuery } from '@/api/admin';
import { Pagination } from '@/components/Pagination';
import { QueryState } from '@/components/QueryState';
import { formatDateTime } from '@/lib/format';
import { qk } from '@/lib/queryKeys';

export function AdminAuditPage() {
  const [page, setPage] = useState(1);
  const [actorType, setActorType] = useState<'user' | 'ai' | ''>('');
  const [entity, setEntity] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const rangeInvalid = from !== '' && to !== '' && from > to;
  const params: AuditQuery = { page, limit: 20, actorType: actorType || undefined, entity: entity.trim() || undefined, from: from || undefined, to: to || undefined };
  const q = useQuery({ queryKey: [...qk.admin, 'audit', params], queryFn: () => adminApi.auditLogs(params), enabled: !rangeInvalid, placeholderData: (p) => p });

  return (
    <>
      <h1 className="h4 mb-3">Nhật ký hoạt động</h1>
      <div className="d-flex gap-2 mb-3 flex-wrap align-items-center">
        <select className="form-select w-auto" aria-label="Người thực hiện" value={actorType} onChange={(e) => { setActorType(e.target.value as typeof actorType); setPage(1); }}>
          <option value="">Người dùng & AI</option><option value="user">Người dùng</option><option value="ai">Trợ lý AI</option>
        </select>
        <input className="form-control w-auto" placeholder="Đối tượng (vd: cart_item)" aria-label="Đối tượng" value={entity} maxLength={50} onChange={(e) => { setEntity(e.target.value); setPage(1); }} />
        <input type="date" className="form-control w-auto" aria-label="Từ ngày" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} />
        <input type="date" className="form-control w-auto" aria-label="Đến ngày" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} />
        {rangeInvalid && <span className="text-danger small">"Từ ngày" phải trước "Đến ngày"</span>}
      </div>
      <QueryState data={q.data} isLoading={q.isLoading && !rangeInvalid} error={q.error} onRetry={() => void q.refetch()} isEmpty={(d) => d.data.length === 0} emptyText="Không có bản ghi.">
        {(d) => (
          <>
            <div className="card shadow-sm table-responsive"><table className="table table-sm align-middle mb-0">
              <thead><tr><th>Thời gian</th><th>Tác nhân</th><th>Hành động</th><th>Đối tượng</th><th>Chi tiết</th></tr></thead>
              <tbody>{d.data.map((l) => (
                <tr key={l.id} className={l.actorType === 'ai' ? 'table-info' : ''}>
                  <td className="text-nowrap">{formatDateTime(l.createdAt)}</td>
                  <td>{l.actorType === 'ai' ? 'Trợ lý AI' : 'Người dùng'}<div className="small text-muted">{l.actorId?.slice(0, 8)}</div></td>
                  <td><code>{l.action}</code></td>
                  <td>{l.entity}<div className="small text-muted">{l.entityId?.slice(0, 8)}</div></td>
                  <td><code className="small text-break">{l.detail ? JSON.stringify(l.detail) : ''}</code></td>
                </tr>
              ))}</tbody>
            </table></div>
            <Pagination {...d.meta} onChange={setPage} />
          </>
        )}
      </QueryState>
    </>
  );
}
