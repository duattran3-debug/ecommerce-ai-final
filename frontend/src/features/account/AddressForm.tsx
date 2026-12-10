import { useState, type FormEvent } from 'react';
import { Field } from '@/features/auth/AuthForm';
import { hasErrors, validateAddress } from '@/lib/validation';
import type { Address, AddressInput } from '@/types/api';

interface Props {
  initial?: Address; busy?: boolean; isFirst?: boolean;
  onSubmit: (input: AddressInput) => void; onCancel: () => void;
}

export function AddressForm({ initial, busy, isFirst, onSubmit, onCancel }: Props) {
  const [v, setV] = useState({
    receiverName: initial?.receiverName ?? '', phone: initial?.phone ?? '', line1: initial?.line1 ?? '',
    ward: initial?.ward ?? '', district: initial?.district ?? '', city: initial?.city ?? '',
  });
  const [isDefault, setIsDefault] = useState(initial?.isDefault ?? false);
  const [errors, setErrors] = useState<ReturnType<typeof validateAddress>>({});
  const set = (k: keyof typeof v) => (val: string) => setV((s) => ({ ...s, [k]: val }));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const found = validateAddress(v);
    setErrors(found);
    if (hasErrors(found)) return;
    onSubmit({ ...Object.fromEntries(Object.entries(v).map(([k, val]) => [k, val.trim()])) as typeof v, isDefault });
  };

  return (
    <form onSubmit={submit} noValidate>
      <div className="row">
        <div className="col-md-6"><Field id="a-name" label="Người nhận" value={v.receiverName} error={errors.receiverName} onChange={set('receiverName')} maxLength={100} /></div>
        <div className="col-md-6"><Field id="a-phone" label="Số điện thoại" value={v.phone} error={errors.phone} onChange={set('phone')} /></div>
      </div>
      <Field id="a-line1" label="Số nhà, tên đường" value={v.line1} error={errors.line1} onChange={set('line1')} maxLength={200} />
      <div className="row">
        <div className="col-md-4"><Field id="a-ward" label="Phường/Xã" value={v.ward} error={errors.ward} onChange={set('ward')} maxLength={100} /></div>
        <div className="col-md-4"><Field id="a-district" label="Quận/Huyện" value={v.district} error={errors.district} onChange={set('district')} maxLength={100} /></div>
        <div className="col-md-4"><Field id="a-city" label="Tỉnh/Thành phố" value={v.city} error={errors.city} onChange={set('city')} maxLength={100} /></div>
      </div>
      {!isFirst && !initial?.isDefault && (
        <div className="form-check mb-3">
          <input id="a-default" className="form-check-input" type="checkbox" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} />
          <label htmlFor="a-default" className="form-check-label">Đặt làm địa chỉ mặc định</label>
        </div>
      )}
      <div className="d-flex gap-2">
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu địa chỉ'}</button>
        <button type="button" className="btn btn-outline-secondary" onClick={onCancel}>Hủy</button>
      </div>
    </form>
  );
}
