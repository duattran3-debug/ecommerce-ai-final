import type { ReactNode } from 'react';

interface FieldProps {
  id: string; label: string; type?: string; value: string; error?: string;
  onChange: (v: string) => void; autoComplete?: string; maxLength?: number; placeholder?: string;
}
export function Field({ id, label, type = 'text', value, error, onChange, autoComplete, maxLength, placeholder }: FieldProps) {
  return (
    <div className="mb-3">
      <label htmlFor={id} className="form-label">{label}</label>
      <input id={id} type={type} className={`form-control ${error ? 'is-invalid' : ''}`} value={value} autoComplete={autoComplete}
        maxLength={maxLength} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      {error && <div className="invalid-feedback">{error}</div>}
    </div>
  );
}

export function AuthCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="row justify-content-center">
      <div className="col-md-6 col-lg-5">
        <div className="card shadow-sm"><div className="card-body p-4">
          <h1 className="h4 mb-4">{title}</h1>
          {children}
        </div></div>
      </div>
    </div>
  );
}
