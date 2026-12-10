import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { sellerApi } from '@/api/seller';
import { QueryState } from '@/components/QueryState';
import { StatusBadge } from '@/components/StatusBadge';
import { Field } from '@/features/auth/AuthForm';
import { errorMessage } from '@/lib/errors';
import { SHOP_STATUS_LABEL } from '@/lib/labels';
import { qk } from '@/lib/queryKeys';
import { toast } from '@/store/toast';

export function ShopProfilePage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: qk.shop, queryFn: sellerApi.profile });
  const [form, setForm] = useState({ shopName: '', province: '', description: '' });
  useEffect(() => { if (q.data) setForm({ shopName: q.data.shopName, province: q.data.province, description: q.data.description ?? '' }); }, [q.data]);
  const save = useMutation({
    mutationFn: () => sellerApi.updateProfile({ shopName: form.shopName.trim(), province: form.province.trim(), description: form.description.trim() }),
    onSuccess: (s) => { qc.setQueryData(qk.shop, s); toast.success('Đã cập nhật hồ sơ cửa hàng'); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const nameError = form.shopName.trim().length < 2 ? 'Tên shop tối thiểu 2 ký tự' : undefined;
  const provError = form.province.trim() ? undefined : 'Bắt buộc';
  const submit = (e: FormEvent) => { e.preventDefault(); if (!nameError && !provError) save.mutate(); };

  return (
    <>
      <h1 className="h4 mb-3">Hồ sơ cửa hàng</h1>
      <QueryState data={q.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()}>
        {(s) => (
          <form className="card card-body shadow-sm" style={{ maxWidth: 640 }} onSubmit={submit} noValidate>
            <div className="mb-3">Trạng thái: <StatusBadge label={SHOP_STATUS_LABEL[s.status]} /></div>
            <Field id="sp-name" label="Tên cửa hàng" value={form.shopName} error={nameError} onChange={(v) => setForm({ ...form, shopName: v })} maxLength={100} />
            <Field id="sp-prov" label="Tỉnh/Thành phố" value={form.province} error={provError} onChange={(v) => setForm({ ...form, province: v })} maxLength={100} />
            <div className="mb-3"><label htmlFor="sp-desc" className="form-label">Mô tả</label>
              <textarea id="sp-desc" className="form-control" rows={3} maxLength={1000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
            <button className="btn btn-primary align-self-start" disabled={save.isPending}>Lưu thay đổi</button>
          </form>
        )}
      </QueryState>
    </>
  );
}
