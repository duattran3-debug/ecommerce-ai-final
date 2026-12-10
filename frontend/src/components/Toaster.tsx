import { useToast } from '@/store/toast';

export function Toaster() {
  const { toasts, dismiss } = useToast();
  return (
    <div className="toast-container position-fixed top-0 end-0 p-3" style={{ zIndex: 2000 }} aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast show align-items-center text-bg-${t.tone} border-0 mb-2`} role="status">
          <div className="d-flex">
            <div className="toast-body">{t.text}</div>
            <button className="btn-close btn-close-white me-2 m-auto" aria-label="Đóng" onClick={() => dismiss(t.id)} />
          </div>
        </div>
      ))}
    </div>
  );
}
