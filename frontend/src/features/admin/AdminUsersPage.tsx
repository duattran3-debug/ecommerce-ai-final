import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminApi } from '@/api/admin';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Pagination } from '@/components/Pagination';
import { QueryState } from '@/components/QueryState';
import { errorMessage } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import { qk } from '@/lib/queryKeys';
import { useAuth } from '@/store/auth';
import { toast } from '@/store/toast';
import type { Role, User } from '@/types/api';

export function AdminUsersPage() {
  const qc = useQueryClient();
  const me = useAuth((s) => s.user!.id);
  const [page, setPage] = useState(1);
  const [role, setRole] = useState<Role | ''>('');
  const [status, setStatus] = useState<'active' | 'locked' | ''>('');
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [target, setTarget] = useState<User | null>(null);
  const params = { page, limit: 15, role: role || undefined, status: status || undefined, q: term || undefined };
  const q = useQuery({ queryKey: [...qk.admin, 'users', params], queryFn: () => adminApi.users(params), placeholderData: (p) => p });
  const change = useMutation({
    mutationFn: (u: User) => adminApi.setUserStatus(u.id, u.status === 'active' ? 'locked' : 'active'),
    onSuccess: () => { toast.success('Đã cập nhật tài khoản'); void qc.invalidateQueries({ queryKey: qk.admin }); },
    onError: (e) => toast.error(errorMessage(e)),
    onSettled: () => setTarget(null),
  });

  return (
    <>
      <h1 className="h4 mb-3">Người dùng</h1>
      <form className="d-flex gap-2 mb-3 flex-wrap" onSubmit={(e) => { e.preventDefault(); setTerm(search.trim()); setPage(1); }}>
        <input className="form-control w-auto" placeholder="Tìm theo email…" aria-label="Tìm theo email" value={search} maxLength={100} onChange={(e) => setSearch(e.target.value)} />
        <select className="form-select w-auto" aria-label="Vai trò" value={role} onChange={(e) => { setRole(e.target.value as Role | ''); setPage(1); }}>
          <option value="">Mọi vai trò</option><option value="customer">Khách hàng</option><option value="seller">Người bán</option><option value="admin">Admin</option>
        </select>
        <select className="form-select w-auto" aria-label="Trạng thái" value={status} onChange={(e) => { setStatus(e.target.value as typeof status); setPage(1); }}>
          <option value="">Mọi trạng thái</option><option value="active">Hoạt động</option><option value="locked">Đã khóa</option>
        </select>
        <button className="btn btn-outline-primary">Tìm</button>
      </form>
      <QueryState data={q.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()} isEmpty={(d) => d.data.length === 0} emptyText="Không có người dùng phù hợp.">
        {(d) => (
          <>
            <div className="card shadow-sm table-responsive"><table className="table align-middle mb-0">
              <thead><tr><th>Họ tên</th><th>Email</th><th>Vai trò</th><th>Ngày tạo</th><th>Trạng thái</th><th /></tr></thead>
              <tbody>{d.data.map((u) => (
                <tr key={u.id}>
                  <td>{u.fullName}</td><td>{u.email}</td><td>{u.role}</td><td>{formatDateTime(u.createdAt)}</td>
                  <td><span className={`badge text-bg-${u.status === 'active' ? 'success' : 'danger'}`}>{u.status === 'active' ? 'Hoạt động' : 'Đã khóa'}</span></td>
                  <td className="text-end">{u.id !== me && (
                    <button className={`btn btn-sm ${u.status === 'active' ? 'btn-outline-danger' : 'btn-outline-primary'}`} onClick={() => setTarget(u)}>{u.status === 'active' ? 'Khóa' : 'Mở khóa'}</button>
                  )}</td>
                </tr>
              ))}</tbody>
            </table></div>
            <Pagination {...d.meta} onChange={setPage} />
          </>
        )}
      </QueryState>
      {target && <ConfirmDialog title={target.status === 'active' ? 'Khóa tài khoản' : 'Mở khóa tài khoản'} danger={target.status === 'active'} busy={change.isPending}
        message={`${target.status === 'active' ? 'Khóa' : 'Mở khóa'} tài khoản ${target.email}?${target.status === 'active' ? ' Người dùng sẽ bị đăng xuất.' : ''}`}
        onClose={() => setTarget(null)} onConfirm={() => change.mutate(target)} />}
    </>
  );
}
