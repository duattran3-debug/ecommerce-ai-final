interface Props { page: number; limit: number; total: number; onChange: (page: number) => void }

export function Pagination({ page, limit, total, onChange }: Props) {
  const pages = Math.max(1, Math.ceil(total / limit));
  if (pages <= 1) return null;
  return (
    <nav aria-label="Phân trang" className="d-flex justify-content-center align-items-center gap-3 my-3">
      <button className="btn btn-outline-secondary btn-sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>← Trước</button>
      <span className="small text-muted">Trang {page} / {pages} ({total} mục)</span>
      <button className="btn btn-outline-secondary btn-sm" disabled={page >= pages} onClick={() => onChange(page + 1)}>Sau →</button>
    </nav>
  );
}
