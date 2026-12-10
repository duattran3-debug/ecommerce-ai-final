import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { accountApi } from '@/api/account';
import { QueryState } from '@/components/QueryState';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Field } from '@/features/auth/AuthForm';
import { errorMessage } from '@/lib/errors';
import { PHONE_RE } from '@/lib/validation';
import { useAuth } from '@/store/auth';
import { toast } from '@/store/toast';
import type { Address } from '@/types/api';
import { AddressForm } from './AddressForm';
import { useAddressMutations, useAddresses } from './useAddresses';

function ProfileCard() {
  const user = useAuth((s) => s.user);
  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const phoneError = phone.trim() && !PHONE_RE.test(phone.trim()) ? 'Số điện thoại gồm 8-15 chữ số' : undefined;
  const nameError = fullName.trim() ? undefined : 'Vui lòng nhập họ tên';
  const save = useMutation({
    mutationFn: () => accountApi.updateMe({ fullName: fullName.trim(), phone: phone.trim() || null }),
    onSuccess: (u) => { useAuth.setState({ user: u }); toast.success('Đã cập nhật hồ sơ'); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const submit = (e: FormEvent) => { e.preventDefault(); if (!phoneError && !nameError) save.mutate(); };

  return (
    <form className="card card-body shadow-sm mb-4" onSubmit={submit} noValidate>
      <h2 className="h6">Thông tin cá nhân</h2>
      <div className="mb-3"><label className="form-label">Email</label><input className="form-control" value={user?.email ?? ''} disabled /></div>
      <Field id="p-name" label="Họ và tên" value={fullName} error={nameError} onChange={setFullName} maxLength={100} />
      <Field id="p-phone" label="Số điện thoại" value={phone} error={phoneError} onChange={setPhone} />
      <button className="btn btn-primary align-self-start" disabled={save.isPending}>Lưu thay đổi</button>
    </form>
  );
}

export function AccountPage() {
  const addresses = useAddresses();
  const [editing, setEditing] = useState<Address | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Address | null>(null);
  const { create, update, remove } = useAddressMutations(() => { setEditing(null); setDeleting(null); });

  return (
    <>
      <h1 className="h4 mb-3">Hồ sơ & sổ địa chỉ</h1>
      <ProfileCard />
      <div className="d-flex justify-content-between align-items-center mb-2">
        <h2 className="h6 mb-0">Địa chỉ giao hàng</h2>
        {editing === null && <button className="btn btn-sm btn-outline-primary" onClick={() => setEditing('new')}>+ Thêm địa chỉ</button>}
      </div>
      {editing && (
        <div className="card card-body shadow-sm mb-3">
          <AddressForm
            initial={editing === 'new' ? undefined : editing}
            isFirst={editing === 'new' && addresses.data?.length === 0}
            busy={create.isPending || update.isPending}
            onCancel={() => setEditing(null)}
            onSubmit={(input) => (editing === 'new' ? create.mutate(input) : update.mutate({ id: editing.id, input }))}
          />
        </div>
      )}
      <QueryState data={addresses.data} isLoading={addresses.isLoading} error={addresses.error} onRetry={() => void addresses.refetch()}
        isEmpty={(a) => a.length === 0} emptyText="Bạn chưa có địa chỉ giao hàng.">
        {(list) => list.map((a) => (
          <div className="card card-body shadow-sm mb-2 flex-row justify-content-between align-items-start" key={a.id}>
            <div>
              <div className="fw-medium">{a.receiverName} · {a.phone} {a.isDefault && <span className="badge text-bg-primary ms-1">Mặc định</span>}</div>
              <div className="small text-muted">{a.line1}, {a.ward}, {a.district}, {a.city}</div>
            </div>
            <div className="d-flex gap-2">
              {!a.isDefault && <button className="btn btn-sm btn-outline-secondary" onClick={() => update.mutate({ id: a.id, input: { isDefault: true } })}>Đặt mặc định</button>}
              <button className="btn btn-sm btn-outline-secondary" onClick={() => setEditing(a)}>Sửa</button>
              <button className="btn btn-sm btn-outline-danger" onClick={() => setDeleting(a)}>Xóa</button>
            </div>
          </div>
        ))}
      </QueryState>
      {deleting && <ConfirmDialog title="Xóa địa chỉ" message={`Xóa địa chỉ của ${deleting.receiverName}?`} danger confirmText="Xóa" busy={remove.isPending}
        onClose={() => setDeleting(null)} onConfirm={() => remove.mutate(deleting.id)} />}
    </>
  );
}
