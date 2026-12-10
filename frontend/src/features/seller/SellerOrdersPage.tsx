import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { sellerApi } from '@/api/seller';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Pagination } from '@/components/Pagination';
import { QueryState } from '@/components/QueryState';
import { StatusBadge } from '@/components/StatusBadge';
import { errorMessage } from '@/lib/errors';
import { formatDateTime, formatVnd } from '@/lib/format';
import { PAYMENT_LABEL, PAYMENT_METHOD_LABEL, SELLER_ORDER_LABEL } from '@/lib/labels';
import { nextStatuses } from '@/lib/orderState';
import { qk } from '@/lib/queryKeys';
import { toast } from '@/store/toast';
import type { SellerOrderDetail, SellerOrderStatus } from '@/types/api';

const ACTION_TEXT: Record<SellerOrderStatus, string> = {
  pending: '', confirmed: 'Xác nhận đơn', packing: 'Bắt đầu đóng gói', shipping: 'Giao cho vận chuyển', delivered: 'Đã giao thành công', cancelled: 'Hủy đơn',
};

export function SellerOrdersPage() {
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<SellerOrderStatus | ''>('');
  const [cancelling, setCancelling] = useState<SellerOrderDetail | null>(null);
  const [shippingFor, setShippingFor] = useState<string | null>(null);
  const [carrier, setCarrier] = useState('Giao Hàng Nhanh');
  const [trackingNumber, setTrackingNumber] = useState('');
  const [trackingUrl, setTrackingUrl] = useState('');
  const params = { page, limit: 10, status: status || undefined };
  const q = useQuery({ queryKey: [...qk.sellerOrders, params], queryFn: () => sellerApi.orders(params), placeholderData: (p) => p });

  const change = useMutation({
    mutationFn: (v: { id: string; status: SellerOrderStatus; reason?: string; carrier?: string; trackingNumber?: string; trackingUrl?: string }) => sellerApi.updateOrderStatus(v.id, v),
    onSuccess: () => { toast.success('Đã cập nhật trạng thái'); setCancelling(null); setShippingFor(null); setTrackingNumber(''); void qc.invalidateQueries({ queryKey: qk.sellerOrders }); void qc.invalidateQueries({ queryKey: qk.sellerDashboard }); },
    onError: (e) => { toast.error(errorMessage(e)); setCancelling(null); void qc.invalidateQueries({ queryKey: qk.sellerOrders }); },
  });

  return (
    <>
      <div className="d-flex justify-content-between align-items-center mb-3">
        <h1 className="h4 mb-0">Đơn hàng</h1>
        <select className="form-select w-auto" aria-label="Lọc trạng thái" value={status} onChange={(e) => { setStatus(e.target.value as SellerOrderStatus | ''); setPage(1); }}>
          <option value="">Tất cả trạng thái</option>
          {(Object.keys(SELLER_ORDER_LABEL) as SellerOrderStatus[]).map((s) => <option key={s} value={s}>{SELLER_ORDER_LABEL[s].text}</option>)}
        </select>
      </div>
      <QueryState data={q.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()} isEmpty={(d) => d.data.length === 0} emptyText="Chưa có đơn hàng.">
        {(d) => (
          <>
            {d.data.map((o) => {
              const a = o.shippingAddress;
              return (
                <div className="card shadow-sm mb-3" key={o.id}>
                  <div className="card-header bg-body d-flex justify-content-between align-items-center">
                    <span>Đơn <strong>#{o.id.slice(0, 8)}</strong> · {formatDateTime(o.createdAt)}</span>
                    <StatusBadge label={SELLER_ORDER_LABEL[o.status]} />
                  </div>
                  <div className="card-body">
                    <ul className="list-unstyled mb-2">
                      {o.items.map((i) => <li key={i.id} className="d-flex justify-content-between"><span>{i.name} × {i.quantity}</span><span>{formatVnd(i.lineTotal)}</span></li>)}
                    </ul>
                    <div className="d-flex justify-content-between fw-medium border-top pt-2"><span>Tạm tính</span><span>{formatVnd(o.subtotal)}</span></div>
                    {a && <div className="small text-muted mt-2">Giao đến: {a.receiverName} · {a.phone} · {a.line1}, {a.ward}, {a.district}, {a.city}</div>}
                    {o.payment && <div className="small text-muted">{PAYMENT_METHOD_LABEL[o.payment.method]} · <StatusBadge label={PAYMENT_LABEL[o.payment.status]} /></div>}
                    {o.note && <div className="small text-danger mt-1">Ghi chú/Lý do hủy: {o.note}</div>}
                    {o.shipment && <div className="small mt-2">Vận chuyển: {o.shipment.carrier} · Mã vận đơn <strong>{o.shipment.trackingNumber}</strong>{o.shipment.trackingUrl && <> · <a href={o.shipment.trackingUrl} target="_blank" rel="noreferrer">Tra cứu</a></>}</div>}
                  </div>
                  {shippingFor === o.id && <form className="card-footer bg-body row g-2" onSubmit={(e) => { e.preventDefault(); change.mutate({ id: o.id, status: 'shipping', carrier, trackingNumber, trackingUrl: trackingUrl || undefined }); }}>
                    <div className="col-md-4"><label className="form-label small">Đơn vị vận chuyển</label><input className="form-control form-control-sm" required maxLength={80} value={carrier} onChange={(e) => setCarrier(e.target.value)} /></div>
                    <div className="col-md-3"><label className="form-label small">Mã vận đơn</label><input className="form-control form-control-sm" required minLength={3} maxLength={100} value={trackingNumber} onChange={(e) => setTrackingNumber(e.target.value)} /></div>
                    <div className="col-md-3"><label className="form-label small">Link tra cứu (tuỳ chọn)</label><input className="form-control form-control-sm" type="url" placeholder="https://…" value={trackingUrl} onChange={(e) => setTrackingUrl(e.target.value)} /></div>
                    <div className="col-md-2 d-flex align-items-end gap-2"><button className="btn btn-sm btn-primary" disabled={change.isPending}>Lưu & giao</button><button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setShippingFor(null)}>Đóng</button></div>
                  </form>}
                  {nextStatuses(o.status).length > 0 && (
                    <div className="card-footer bg-body d-flex gap-2 justify-content-end">
                      {nextStatuses(o.status).map((s) => (
                        <button key={s} className={`btn btn-sm ${s === 'cancelled' ? 'btn-outline-danger' : 'btn-primary'}`} disabled={change.isPending}
                          onClick={() => s === 'cancelled' ? setCancelling(o) : s === 'shipping' ? setShippingFor(o.id) : change.mutate({ id: o.id, status: s })}>{ACTION_TEXT[s]}</button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
            <Pagination {...d.meta} onChange={setPage} />
          </>
        )}
      </QueryState>
      {cancelling && (
        <ConfirmDialog title="Hủy đơn hàng" danger confirmText="Hủy đơn" busy={change.isPending} onClose={() => setCancelling(null)}
          message="Đơn sẽ bị hủy và tồn kho được hoàn lại. Lý do sẽ được lưu lại." reasonLabel="Lý do hủy (bắt buộc)" reasonRequired
          onConfirm={(reason) => change.mutate({ id: cancelling.id, status: 'cancelled', reason })} />
      )}
    </>
  );
}
