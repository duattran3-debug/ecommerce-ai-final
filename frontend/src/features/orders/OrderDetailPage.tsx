import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ordersApi } from "@/api/orders";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { QueryState } from "@/components/QueryState";
import { StatusBadge } from "@/components/StatusBadge";
import { errorMessage } from "@/lib/errors";
import { formatDateTime, formatVnd } from "@/lib/format";
import {
  ORDER_LABEL,
  PAYMENT_LABEL,
  PAYMENT_METHOD_LABEL,
  SELLER_ORDER_LABEL,
} from "@/lib/labels";
import { isCancellable } from "@/lib/orderState";
import { qk } from "@/lib/queryKeys";
import { toast } from "@/store/toast";

export function OrderDetailPage() {
  const { id = "" } = useParams();
  const qc = useQueryClient();
  const [cancelling, setCancelling] = useState(false);
  const q = useQuery({
    queryKey: qk.order(id),
    queryFn: () => ordersApi.detail(id),
  });
  const cancel = useMutation({
    mutationFn: (reason: string) => ordersApi.cancel(id, reason || undefined),
    onSuccess: (o) => {
      qc.setQueryData(qk.order(id), o);
      void qc.invalidateQueries({ queryKey: qk.ordersAll });
      toast.success("Đã hủy đơn hàng");
      setCancelling(false);
    },
    onError: (e) => {
      toast.error(errorMessage(e));
      setCancelling(false);
      void q.refetch();
    },
  });
  const momoPayment = useMutation({
    mutationFn: () => ordersApi.createMomoPayment(id),
    onSuccess: (payment) => window.location.assign(payment.payUrl),
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <QueryState
      data={q.data}
      isLoading={q.isLoading}
      error={q.error}
      onRetry={() => void q.refetch()}
    >
      {(o) => {
        const canCancel = o.sellerOrders.some((s) => isCancellable(s.status));
        const a = o.addressSnapshot;
        return (
          <>
            <div className="d-flex justify-content-between align-items-center mb-3">
              <div>
                <Link to="/orders" className="small">
                  ← Đơn hàng của tôi
                </Link>
                <h1 className="h4 mb-0">
                  Đơn #{o.id.slice(0, 8)}{" "}
                  <StatusBadge label={ORDER_LABEL[o.status]} />
                </h1>
                <div className="small text-muted">
                  Đặt lúc {formatDateTime(o.createdAt)}
                </div>
              </div>
              {canCancel && (
                <button
                  className="btn btn-outline-danger"
                  onClick={() => setCancelling(true)}
                >
                  Hủy đơn
                </button>
              )}
            </div>

            {o.payment?.method === "mock_gateway" &&
              o.payment.status === "pending" &&
              o.status !== "cancelled" && (
                <div className="alert alert-info">
                  Đơn đang chờ cổng thanh toán giả lập xác nhận. Trạng thái sẽ
                  tự cập nhật khi có kết quả.
                </div>
              )}
            {o.payment?.method === "momo" &&
              o.payment.status === "pending" &&
              o.status !== "cancelled" && (
                <div className="alert alert-info d-flex flex-wrap align-items-center justify-content-between gap-2">
                  <span>Đơn đang chờ thanh toán MoMo.</span>
                  <button
                    className="btn btn-primary btn-sm"
                    disabled={momoPayment.isPending}
                    onClick={() => momoPayment.mutate()}
                  >
                    {momoPayment.isPending
                      ? "Đang kết nối MoMo…"
                      : "Thanh toán bằng MoMo"}
                  </button>
                </div>
              )}

            {o.sellerOrders.map((s) => (
              <div className="card shadow-sm mb-3" key={s.id}>
                <div className="card-header bg-body d-flex justify-content-between">
                  <span className="fw-medium">{s.shopName}</span>
                  <StatusBadge label={SELLER_ORDER_LABEL[s.status]} />
                </div>
                {s.shipment && <div className="card-body py-2 small">Vận chuyển: <strong>{s.shipment.carrier}</strong> · Mã vận đơn <strong>{s.shipment.trackingNumber}</strong>{s.shipment.trackingUrl && <> · <a href={s.shipment.trackingUrl} target="_blank" rel="noreferrer">Tra cứu đơn</a></>}</div>}
                <ul className="list-group list-group-flush">
                  {s.items.map((i) => (
                    <li
                      className="list-group-item d-flex justify-content-between"
                      key={i.id}
                    >
                      <span>
                        <Link to={`/products/${i.productId}`}>{i.name}</Link> ×{" "}
                        {i.quantity}{" "}
                        <span className="small text-muted">
                          ({formatVnd(i.unitPrice)})
                        </span>
                      </span>
                      <span>{formatVnd(i.lineTotal)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}

            <div className="row g-3">
              <div className="col-md-6">
                <div className="card card-body shadow-sm h-100">
                  <h2 className="h6">Địa chỉ nhận hàng</h2>
                  <div>
                    {a.receiverName} · {a.phone}
                  </div>
                  <div className="small text-muted">
                    {a.line1}, {a.ward}, {a.district}, {a.city}
                  </div>
                </div>
              </div>
              <div className="col-md-6">
                <div className="card card-body shadow-sm h-100">
                  <h2 className="h6">Thanh toán</h2>
                  {o.payment && (
                    <div className="small mb-2">
                      {PAYMENT_METHOD_LABEL[o.payment.method]}
                    </div>
                  )}
                  <div className="d-flex justify-content-between">
                    <span>Tạm tính</span>
                    <span>{formatVnd(o.subtotal)}</span>
                  </div>
                  {o.discountTotal > 0 && (
                    <div className="d-flex justify-content-between">
                      <span>Giảm giá</span>
                      <span>-{formatVnd(o.discountTotal)}</span>
                    </div>
                  )}
                  <div className="d-flex justify-content-between">
                    <span>Phí vận chuyển</span>
                    <span>{formatVnd(o.shippingFee)}</span>
                  </div>
                  <div className="d-flex justify-content-between fw-bold mt-1">
                    <span>Tổng cộng</span>
                    <span className="text-danger">
                      {formatVnd(o.grandTotal)}
                    </span>
                  </div>
                  <div className="mt-2">
                    <StatusBadge label={PAYMENT_LABEL[o.paymentStatus]} />
                  </div>
                </div>
              </div>
            </div>

            {cancelling && (
              <ConfirmDialog
                title="Hủy đơn hàng"
                danger
                confirmText="Hủy đơn"
                busy={cancel.isPending}
                message="Các phần đơn chưa được đóng gói sẽ bị hủy và hoàn lại tồn kho. Phần đã đóng gói/đang giao không thể hủy."
                reasonLabel="Lý do (không bắt buộc)"
                onClose={() => setCancelling(false)}
                onConfirm={(r) => cancel.mutate(r)}
              />
            )}
          </>
        );
      }}
    </QueryState>
  );
}
