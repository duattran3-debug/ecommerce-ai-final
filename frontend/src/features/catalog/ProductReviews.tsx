import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { reviewsApi } from "@/api/reviews";
import { formatDateTime } from "@/lib/format";
import { toast } from "@/store/toast";
import { useAuth } from "@/store/auth";
import { qk } from "@/lib/queryKeys";

export function ProductReviews({ productId }: { productId: string }) {
  const queryClient = useQueryClient();
  const role = useAuth((state) => state.user?.role);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [orderItemId, setOrderItemId] = useState("");
  const reviews = useQuery({
    queryKey: ["reviews", productId],
    queryFn: () => reviewsApi.list(productId),
  });
  const eligible = useQuery({
    queryKey: ["reviews", "eligible", productId],
    queryFn: () => reviewsApi.eligible(productId),
    enabled: role === "customer",
  });
  useEffect(() => {
    const items = eligible.data?.orderItems ?? [];
    if (items.length === 1 && !orderItemId) setOrderItemId(items[0]);
  }, [eligible.data, orderItemId]);
  const create = useMutation({
    mutationFn: () => reviewsApi.create(orderItemId, rating, comment),
    onSuccess: async () => {
      setComment("");
      setOrderItemId("");
      toast.success("Đã gửi đánh giá sản phẩm");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["reviews", productId] }),
        queryClient.invalidateQueries({
          queryKey: ["reviews", "eligible", productId],
        }),
        queryClient.invalidateQueries({ queryKey: qk.product(productId) }),
      ]);
    },
    onError: () => toast.error("Không gửi được đánh giá. Hãy thử lại sau."),
  });

  return (
    <section className="mt-5">
      <h2 className="h5 mb-3">Đánh giá sản phẩm</h2>
      {reviews.isLoading ? (
        <div className="text-muted">Đang tải đánh giá…</div>
      ) : null}
      {reviews.error ? (
        <div className="alert alert-warning">Chưa tải được đánh giá.</div>
      ) : null}
      {!reviews.isLoading &&
      !reviews.error &&
      reviews.data?.data.length === 0 ? (
        <p className="text-muted">Sản phẩm chưa có đánh giá.</p>
      ) : null}
      <div className="d-grid gap-2">
        {reviews.data?.data.map((review) => (
          <article className="card card-body" key={review.id}>
            <div className="d-flex justify-content-between gap-3">
              <strong>{review.user.fullName}</strong>
              <span aria-label={`${review.rating} trên 5 sao`}>
                {"★".repeat(review.rating)}
                {"☆".repeat(5 - review.rating)}
              </span>
            </div>
            {review.comment && <p className="mb-1 mt-2">{review.comment}</p>}
            <time className="small text-muted">
              {formatDateTime(review.createdAt)}
            </time>
          </article>
        ))}
      </div>
      {role === "customer" && (
        <div className="card card-body mt-3">
          <h3 className="h6">Viết đánh giá</h3>
          {eligible.data?.orderItems.length ? (
            <>
              {eligible.data.orderItems.length > 1 && (
                <label className="form-label">
                  Chọn sản phẩm đã nhận
                  <select
                    className="form-select"
                    value={orderItemId}
                    onChange={(event) => setOrderItemId(event.target.value)}
                  >
                    <option value="">Chọn lần mua</option>
                    {eligible.data.orderItems.map((item, index) => (
                      <option key={item} value={item}>
                        Lần mua {index + 1}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="form-label">
                Số sao
                <select
                  className="form-select"
                  value={rating}
                  onChange={(event) => setRating(Number(event.target.value))}
                >
                  {[5, 4, 3, 2, 1].map((value) => (
                    <option key={value} value={value}>
                      {value} sao
                    </option>
                  ))}
                </select>
              </label>
              <label className="form-label">
                Nhận xét
                <textarea
                  className="form-control"
                  rows={3}
                  maxLength={1000}
                  value={comment}
                  onChange={(event) => setComment(event.target.value)}
                />
              </label>
              <button
                className="btn btn-outline-primary align-self-start"
                disabled={create.isPending || !orderItemId}
                onClick={() => create.mutate()}
              >
                {create.isPending ? "Đang gửi…" : "Gửi đánh giá"}
              </button>
            </>
          ) : eligible.isLoading ? (
            <span className="text-muted">Đang kiểm tra đơn hàng…</span>
          ) : (
            <span className="text-muted">
              Bạn có thể đánh giá sau khi nhận hàng thành công.
            </span>
          )}
        </div>
      )}
    </section>
  );
}
