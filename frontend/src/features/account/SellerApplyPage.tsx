import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { accountApi } from '@/api/account';
import { sellerApi } from '@/api/seller';
import { StatusBadge } from '@/components/StatusBadge';
import { Spinner } from '@/components/QueryState';
import { Field } from '@/features/auth/AuthForm';
import { errorMessage, toAppError } from '@/lib/errors';
import { SHOP_STATUS_LABEL } from '@/lib/labels';
import { qk } from '@/lib/queryKeys';
import { useAuth } from '@/store/auth';
import { toast } from '@/store/toast';

export function SellerApplyPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const reloadSession = useAuth((s) => s.reloadSession);
  const shop = useQuery({ queryKey: qk.shop, queryFn: sellerApi.profile });
  const [form, setForm] = useState({ shopName: '', province: '', description: '' });
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  const errors = { shopName: form.shopName.trim().length < 2 ? 'Tên shop tối thiểu 2 ký tự' : undefined, province: form.province.trim() ? undefined : 'Bắt buộc' };

  const apply = useMutation({
    mutationFn: () => accountApi.registerShop({ shopName: form.shopName.trim(), province: form.province.trim(), description: form.description.trim() || undefined }),
    onSuccess: () => { toast.success('Đã gửi đơn đăng ký, vui lòng chờ admin duyệt.'); void qc.invalidateQueries({ queryKey: qk.shop }); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  // After approval the role only changes in a NEW token (backend rule), so re-issue tokens.
  const syncRole = useMutation({
    mutationFn: reloadSession,
    onSuccess: (u) => { if (u.role === 'seller') navigate('/seller', { replace: true }); else toast.info('Cửa hàng chưa được duyệt.'); },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (shop.isLoading) return <Spinner />;
  const noShop = shop.error && toAppError(shop.error).status === 404;
  if (shop.error && !noShop) return <div className="alert alert-danger">{errorMessage(shop.error)}</div>;

  if (shop.data) {
    const s = shop.data;
    return (
      <div className="card card-body shadow-sm" style={{ maxWidth: 640 }}>
        <h1 className="h5">Đơn đăng ký cửa hàng</h1>
        <div className="mb-2"><strong>{s.shopName}</strong> · {s.province} <StatusBadge label={SHOP_STATUS_LABEL[s.status]} /></div>
        {s.status === 'pending' && <p className="text-muted mb-0">Đơn đang chờ quản trị viên duyệt.</p>}
        {s.status === 'locked' && <p className="text-danger mb-0">Cửa hàng đã bị khóa.</p>}
        {s.status === 'active' && (
          <>
            <p>Cửa hàng đã được duyệt. Cập nhật phiên đăng nhập để mở kênh người bán.</p>
            <button className="btn btn-primary align-self-start" disabled={syncRole.isPending} onClick={() => syncRole.mutate()}>Vào kênh người bán</button>
          </>
        )}
        {s.status === 'pending' && <button className="btn btn-outline-secondary align-self-start mt-3" disabled={syncRole.isPending} onClick={() => syncRole.mutate()}>Kiểm tra lại trạng thái</button>}
      </div>
    );
  }

  const submit = (e: FormEvent) => { e.preventDefault(); if (!errors.shopName && !errors.province) apply.mutate(); };
  return (
    <form className="card card-body shadow-sm" style={{ maxWidth: 640 }} onSubmit={submit} noValidate>
      <h1 className="h5">Mở cửa hàng trên ShopAI</h1>
      <Field id="s-name" label="Tên cửa hàng" value={form.shopName} error={errors.shopName} onChange={set('shopName')} maxLength={100} />
      <Field id="s-prov" label="Tỉnh/Thành phố (dùng để lọc sản phẩm theo vị trí)" value={form.province} error={errors.province} onChange={set('province')} maxLength={100} />
      <div className="mb-3"><label className="form-label" htmlFor="s-desc">Mô tả</label>
        <textarea id="s-desc" className="form-control" rows={3} maxLength={1000} value={form.description} onChange={(e) => set('description')(e.target.value)} /></div>
      <button className="btn btn-primary align-self-start" disabled={apply.isPending}>Gửi đăng ký</button>
    </form>
  );
}
