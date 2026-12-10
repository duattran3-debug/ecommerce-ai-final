import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { errorMessage } from '@/lib/errors';
import { hasErrors, validateRegister } from '@/lib/validation';
import { useAuth } from '@/store/auth';
import { toast } from '@/store/toast';
import { AuthCard, Field } from './AuthForm';

export function RegisterPage() {
  const register = useAuth((s) => s.register);
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: '', password: '', fullName: '', phone: '' });
  const [errors, setErrors] = useState<ReturnType<typeof validateRegister>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const found = validateRegister(form);
    setErrors(found);
    if (hasErrors(found)) return;
    setBusy(true); setServerError(null);
    try {
      await register({ email: form.email.trim(), password: form.password, fullName: form.fullName.trim(), phone: form.phone.trim() || undefined });
      toast.success('Đăng ký thành công!');
      navigate('/', { replace: true });
    } catch (err) {
      setServerError(errorMessage(err));
    } finally { setBusy(false); }
  };

  return (
    <AuthCard title="Tạo tài khoản khách hàng">
      <form onSubmit={(e) => void submit(e)} noValidate>
        {serverError && <div className="alert alert-danger" role="alert">{serverError}</div>}
        <Field id="fullName" label="Họ và tên" value={form.fullName} error={errors.fullName} onChange={set('fullName')} maxLength={100} autoComplete="name" />
        <Field id="email" label="Email" type="email" value={form.email} error={errors.email} onChange={set('email')} autoComplete="username" />
        <Field id="phone" label="Số điện thoại (không bắt buộc)" value={form.phone} error={errors.phone} onChange={set('phone')} autoComplete="tel" />
        <Field id="password" label="Mật khẩu (tối thiểu 8 ký tự)" type="password" value={form.password} error={errors.password} onChange={set('password')} autoComplete="new-password" maxLength={72} />
        <button className="btn btn-primary w-100" disabled={busy}>{busy ? 'Đang tạo…' : 'Đăng ký'}</button>
      </form>
      <p className="small text-muted mt-3 mb-0">Đã có tài khoản? <Link to="/login">Đăng nhập</Link></p>
    </AuthCard>
  );
}
