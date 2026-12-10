import { formatDayMonth, formatVnd } from '@/lib/format';
import { SELLER_ORDER_LABEL } from '@/lib/labels';
import type { DashboardRange, RevenuePoint, SellerOrderStatus } from '@/types/api';

export const RANGES: { value: DashboardRange; label: string }[] = [
  { value: '7d', label: '7 ngày' }, { value: '30d', label: '30 ngày' }, { value: '90d', label: '90 ngày' },
];

export function RangeSelect({ value, onChange }: { value: DashboardRange; onChange: (r: DashboardRange) => void }) {
  return (
    <div className="btn-group btn-group-sm" role="group" aria-label="Khoảng thời gian">
      {RANGES.map((r) => (
        <button key={r.value} type="button" className={`btn ${value === r.value ? 'btn-primary' : 'btn-outline-primary'}`} onClick={() => onChange(r.value)}>{r.label}</button>
      ))}
    </div>
  );
}

export function StatCard({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="card shadow-sm h-100"><div className="card-body">
      <div className="small text-muted">{label}</div>
      <div className="fs-4 fw-bold">{value}</div>
      {hint && <div className="small text-muted">{hint}</div>}
    </div></div>
  );
}

/** Dependency-free bar chart; the backend already zero-fills every day. */
export function RevenueChart({ points }: { points: RevenuePoint[] }) {
  const max = Math.max(1, ...points.map((p) => p.revenue));
  const labelEvery = Math.ceil(points.length / 10);
  return (
    <div className="card shadow-sm"><div className="card-body">
      <h2 className="h6">Doanh thu theo ngày <span className="small text-muted">(đơn đã giao, không gồm phí ship)</span></h2>
      <div className="d-flex align-items-end gap-1" style={{ height: 160 }} role="img" aria-label="Biểu đồ doanh thu theo ngày">
        {points.map((p) => (
          <div key={p.date} className="flex-fill d-flex align-items-end" style={{ height: '100%' }} title={`${formatDayMonth(p.date)}: ${formatVnd(p.revenue)}`}>
            <div className="chart-bar w-100" style={{ height: `${(p.revenue / max) * 100}%` }} />
          </div>
        ))}
      </div>
      <div className="d-flex gap-1 small text-muted">
        {points.map((p, i) => <div key={p.date} className="flex-fill text-center" style={{ fontSize: 10 }}>{i % labelEvery === 0 ? formatDayMonth(p.date) : ''}</div>)}
      </div>
    </div></div>
  );
}

export function OrderStatusBreakdown({ counts }: { counts: Record<SellerOrderStatus, number> }) {
  return (
    <div className="card shadow-sm h-100"><div className="card-body">
      <h2 className="h6">Đơn theo trạng thái</h2>
      <ul className="list-unstyled mb-0">
        {(Object.keys(SELLER_ORDER_LABEL) as SellerOrderStatus[]).map((s) => (
          <li key={s} className="d-flex justify-content-between"><span>{SELLER_ORDER_LABEL[s].text}</span><strong>{counts[s] ?? 0}</strong></li>
        ))}
      </ul>
    </div></div>
  );
}
