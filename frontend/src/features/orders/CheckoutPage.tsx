import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { cartApi } from "@/api/cart";
import { ordersApi } from "@/api/orders";
import { AddressForm } from "@/features/account/AddressForm";
import {
  useAddressMutations,
  useAddresses,
} from "@/features/account/useAddresses";
import { Modal } from "@/components/Modal";
import { QueryState, Spinner } from "@/components/QueryState";
import { useCart } from "@/hooks/useCart";
import { SHIPPING_FEE_PER_SELLER_ORDER_ESTIMATE } from "@/lib/config";
import { toAppError } from "@/lib/errors";
import { formatVnd } from "@/lib/format";
import { PAYMENT_METHOD_LABEL } from "@/lib/labels";
import { qk } from "@/lib/queryKeys";
import { toast } from "@/store/toast";
import type { PaymentMethod } from "@/types/api";

export function CheckoutPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const cart = useCart();
  const paymentMethods = useQuery({
    queryKey: ["payment-methods"],
    queryFn: ordersApi.paymentMethods,
  });
  const addresses = useAddresses();
  const [addressId, setAddressId] = useState<string | null>(null);
  const [method, setMethod] = useState<PaymentMethod>("cod");
  const [busy, setBusy] = useState(false);
  const [addingAddress, setAddingAddress] = useState(false);
  // The subtotal the customer has seen and agreed to (BR-05): placing the order is blocked if it changed.
  const [confirmedSubtotal, setConfirmedSubtotal] = useState<number | null>(
    null,
  );
  const { create } = useAddressMutations(() => setAddingAddress(false));

  const selectedId =
    addressId ??
    addresses.data?.find((a) => a.isDefault)?.id ??
    addresses.data?.[0]?.id ??
    null;
  const shownSubtotal = confirmedSubtotal ?? cart.data?.subtotal ?? 0;

  const placeOrder = async () => {
    if (!selectedId) return;
    setBusy(true);
    try {
      const fresh = await cartApi.get();
      qc.setQueryData(qk.cart, fresh);
      if (fresh.hasIssues || fresh.itemCount === 0) {
        toast.error(
          "Giỏ hàng có thay đổi về tồn kho hoặc tình trạng bán. Vui lòng kiểm tra lại.",
        );
        navigate("/cart");
        return;
      }
      if (fresh.subtotal !== shownSubtotal) {
        setConfirmedSubtotal(fresh.subtotal);
        toast.info(
          "Giá hoặc số lượng trong giỏ đã thay đổi. Vui lòng xác nhận lại tổng tiền.",
        );
        return;
      }
      const order = await ordersApi.create(selectedId, method);
      void qc.invalidateQueries({ queryKey: qk.cart });
      void qc.invalidateQueries({ queryKey: qk.ordersAll });
      if (method === "momo") {
        try {
          const payment = await ordersApi.createMomoPayment(order.id);
          window.location.assign(payment.payUrl);
          return;
        } catch (e) {
          navigate(`/orders/${order.id}`, { replace: true });
          throw e;
        }
      }
      toast.success("Đặt hàng thành công!");
      navigate(`/orders/${order.id}`, { replace: true });
    } catch (e) {
      const err = toAppError(e);
      toast.error(err.message);
      if (err.status === 409 || err.code === "CART_EMPTY") {
        void qc.invalidateQueries({ queryKey: qk.cart });
        navigate("/cart");
      }
    } finally {
      setBusy(false);
    }
  };

  if (cart.isLoading || addresses.isLoading) return <Spinner />;
  return (
    <QueryState
      data={cart.data}
      isLoading={false}
      error={cart.error ?? addresses.error}
      onRetry={() => {
        void cart.refetch();
        void addresses.refetch();
      }}
      isEmpty={(c) => c.itemCount === 0}
      emptyText="Giỏ hàng trống, không có gì để thanh toán."
      emptyAction={
        <Link to="/products" className="btn btn-primary">
          Mua sắm
        </Link>
      }
    >
      {(c) => {
        const shipping =
          c.groups.length * SHIPPING_FEE_PER_SELLER_ORDER_ESTIMATE;
        const changed =
          confirmedSubtotal !== null && confirmedSubtotal !== c.subtotal;
        return (
          <>
            <h1 className="h4 mb-3">Thanh toán</h1>
            <div className="row g-4">
              <div className="col-lg-8">
                <div className="card shadow-sm mb-3">
                  <div className="card-body">
                    <div className="d-flex justify-content-between">
                      <h2 className="h6">Địa chỉ giao hàng</h2>
                      <button
                        className="btn btn-sm btn-outline-primary"
                        onClick={() => setAddingAddress(true)}
                      >
                        + Thêm địa chỉ
                      </button>
                    </div>
                    {!addresses.data?.length && (
                      <div className="alert alert-warning mb-0">
                        Bạn cần thêm địa chỉ giao hàng để đặt hàng.
                      </div>
                    )}
                    {addresses.data?.map((a) => (
                      <div
                        className="form-check border rounded p-2 ps-5 mb-2"
                        key={a.id}
                      >
                        <input
                          id={`addr-${a.id}`}
                          className="form-check-input"
                          type="radio"
                          name="address"
                          checked={selectedId === a.id}
                          onChange={() => setAddressId(a.id)}
                        />
                        <label
                          htmlFor={`addr-${a.id}`}
                          className="form-check-label w-100"
                        >
                          <strong>{a.receiverName}</strong> · {a.phone}{" "}
                          {a.isDefault && (
                            <span className="badge text-bg-primary">
                              Mặc định
                            </span>
                          )}
                          <div className="small text-muted">
                            {a.line1}, {a.ward}, {a.district}, {a.city}
                          </div>
                        </label>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="card shadow-sm mb-3">
                  <div className="card-body">
                    <h2 className="h6">Phương thức thanh toán</h2>
                    {(
                      [
                        "cod",
                        "mock_gateway",
                        ...(paymentMethods.data?.momo ? ["momo"] : []),
                      ] as PaymentMethod[]
                    ).map((m) => (
                      <div className="form-check" key={m}>
                        <input
                          id={`pm-${m}`}
                          className="form-check-input"
                          type="radio"
                          name="method"
                          checked={method === m}
                          onChange={() => setMethod(m)}
                        />
                        <label htmlFor={`pm-${m}`} className="form-check-label">
                          {PAYMENT_METHOD_LABEL[m]}
                        </label>
                      </div>
                    ))}
                  </div>
                </div>
                {c.groups.map((g) => (
                  <div className="card shadow-sm mb-2" key={g.seller.id}>
                    <div className="card-body py-2">
                      <div className="fw-medium small">{g.seller.shopName}</div>
                      {g.items.map((l) => (
                        <div
                          key={l.id}
                          className="d-flex justify-content-between small"
                        >
                          <span>
                            {l.name} × {l.quantity}
                          </span>
                          <span>{formatVnd(l.lineTotal)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <div className="col-lg-4">
                <div className="card shadow-sm">
                  <div className="card-body">
                    <h2 className="h6">Tổng thanh toán</h2>
                    <div className="d-flex justify-content-between">
                      <span>Tạm tính</span>
                      <span>{formatVnd(c.subtotal)}</span>
                    </div>
                    <div className="d-flex justify-content-between">
                      <span>
                        Phí vận chuyển (dự kiến, {c.groups.length} shop)
                      </span>
                      <span>{formatVnd(shipping)}</span>
                    </div>
                    <hr />
                    <div className="d-flex justify-content-between fw-bold mb-3">
                      <span>Tổng</span>
                      <span className="text-danger">
                        {formatVnd(c.subtotal + shipping)}
                      </span>
                    </div>
                    {changed && (
                      <div className="alert alert-warning small">
                        Tổng tiền đã thay đổi so với lúc bạn xem. Bấm nút bên
                        dưới để xác nhận lại.
                      </div>
                    )}
                    <button
                      className="btn btn-primary w-100"
                      disabled={busy || !selectedId}
                      onClick={() => void placeOrder()}
                    >
                      {busy
                        ? "Đang đặt hàng…"
                        : changed
                          ? "Xác nhận tổng mới và đặt hàng"
                          : "Đặt hàng"}
                    </button>
                    <div className="small text-muted mt-2">
                      Giá, tồn kho và phí cuối cùng do hệ thống xác định khi
                      đặt.
                    </div>
                  </div>
                </div>
              </div>
            </div>
            {addingAddress && (
              <Modal
                title="Thêm địa chỉ"
                onClose={() => setAddingAddress(false)}
              >
                <AddressForm
                  isFirst={addresses.data?.length === 0}
                  busy={create.isPending}
                  onCancel={() => setAddingAddress(false)}
                  onSubmit={(input) =>
                    create.mutate(input, {
                      onSuccess: (a) => setAddressId(a.id),
                    })
                  }
                />
              </Modal>
            )}
          </>
        );
      }}
    </QueryState>
  );
}
