import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { roleHome } from '@/app/roleHome';
import { errorMessage } from '@/lib/errors';
import { useAuth } from '@/store/auth';
import { AuthCard, Field } from './AuthForm';

export function LoginPage() {
  const login = useAuth((s) => s.login);
  const navigate = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const user = await login(email.trim(), password);
      navigate(from ?? roleHome(user.role), { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally { setBusy(false); }
  };

  return (
    <AuthCard title="Đăng nhập">
      <form onSubmit={(e) => void submit(e)} noValidate>
        {error && <div className="alert alert-danger" role="alert">{error}</div>}
        <Field id="email" label="Email" type="email" value={email} onChange={setEmail} autoComplete="username" />
        <Field id="password" label="Mật khẩu" type="password" value={password} onChange={setPassword} autoComplete="current-password" maxLength={72} />
        <button className="btn btn-primary w-100" disabled={busy || !email || !password}>{busy ? 'Đang đăng nhập…' : 'Đăng nhập'}</button>
      </form>
      <p className="small text-muted mt-3 mb-0">Chưa có tài khoản? <Link to="/register">Đăng ký</Link></p>
    </AuthCard>
  );
}
