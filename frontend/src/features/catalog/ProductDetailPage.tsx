import { useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { catalogApi } from "@/api/catalog";
import { productImage } from "@/components/ProductCard";
import { QueryState } from "@/components/QueryState";
import { Rating } from "@/components/Rating";
import { useCartMutations } from "@/hooks/useCart";
import { MAX_CART_LINE_QUANTITY } from "@/lib/config";
import { formatVnd } from "@/lib/format";
import { qk } from "@/lib/queryKeys";
import { useAuth } from "@/store/auth";
import { ProductReviews } from "./ProductReviews";

export function ProductDetailPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const role = useAuth((s) => s.user?.role);
  const { add } = useCartMutations();
  const [qty, setQty] = useState(1);
  const [active, setActive] = useState(0);
  const query = useQuery({
    queryKey: qk.product(id),
    queryFn: () => catalogApi.detail(id),
  });

  const addToCart = () => {
    if (!role)
      return navigate("/login", { state: { from: location.pathname } });
    add.mutate({ productId: id, quantity: qty });
  };

  return (
    <QueryState
      data={query.data}
      isLoading={query.isLoading}
      error={query.error}
      onRetry={() => void query.refetch()}
    >
      {(p) => {
        const maxQty = Math.min(p.stockQty, MAX_CART_LINE_QUANTITY);
        const images = p.images.length ? p.images : [{ url: "", sortOrder: 0 }];
        return (
          <>
            <div className="row g-4">
              <div className="col-md-5">
                <div className="ratio ratio-1x1 border rounded overflow-hidden mb-2">
                  <img
                    src={productImage(images[active]?.url || null)}
                    alt={p.name}
                    className="object-fit-cover"
                  />
                </div>
                <div className="d-flex gap-2 flex-wrap">
                  {images.length > 1 &&
                    images.map((img, i) => (
                      <button
                        key={img.url}
                        type="button"
                        className={`btn p-0 border ${i === active ? "border-primary border-2" : ""}`}
                        style={{ width: 64 }}
                        onClick={() => setActive(i)}
                        aria-label={`Ảnh ${i + 1}`}
                      >
                        <img src={img.url} alt="" className="img-fluid" />
                      </button>
                    ))}
                </div>
              </div>
              <div className="col-md-7">
                {p.category && (
                  <Link
                    to={`/products?category=${p.category.slug}`}
                    className="small"
                  >
                    {p.category.name}
                  </Link>
                )}
                <h1 className="h3">{p.name}</h1>
                <div className="mb-2">
                  <Rating value={p.ratingAvg} />
                  {p.brand && (
                    <span className="ms-3 small text-muted">
                      Thương hiệu: {p.brand}
                    </span>
                  )}
                </div>
                <div className="fs-3 fw-bold text-danger mb-2">
                  {formatVnd(p.price)}
                </div>
                <div className="small text-muted mb-3">
                  Bán bởi{" "}
                  <Link to={`/products?sellerId=${p.shop.id}`}>
                    {p.shop.shopName}
                  </Link>{" "}
                  · {p.shop.province}
                </div>

                {role === 'customer' && <Link className="btn btn-outline-secondary btn-sm mb-3" to={`/chats?sellerId=${p.shop.id}`}>Nhắn tin với cửa hàng</Link>}
                {p.stockQty === 0 ? (
                  <div className="alert alert-secondary">
                    Sản phẩm tạm hết hàng.
                  </div>
                ) : role === "seller" || role === "admin" ? (
                  <div className="alert alert-info">
                    Chỉ tài khoản khách hàng mới mua được hàng.
                  </div>
                ) : (
                  <div className="d-flex align-items-center gap-3 mb-3">
                    <input
                      aria-label="Số lượng"
                      type="number"
                      className="form-control"
                      style={{ width: 90 }}
                      min={1}
                      max={maxQty}
                      value={qty}
                      onChange={(e) =>
                        setQty(
                          Math.min(
                            maxQty,
                            Math.max(
                              1,
                              Math.floor(Number(e.target.value)) || 1,
                            ),
                          ),
                        )
                      }
                    />
                    <button
                      className="btn btn-primary"
                      onClick={addToCart}
                      disabled={add.isPending}
                    >
                      {add.isPending ? "Đang thêm…" : "Thêm vào giỏ hàng"}
                    </button>
                    <span className="small text-muted">
                      Còn {p.stockQty} sản phẩm
                    </span>
                  </div>
                )}
                {p.description && (
                  <>
                    <h2 className="h6">Mô tả</h2>
                    <p
                      className="text-body-secondary"
                      style={{ whiteSpace: "pre-wrap" }}
                    >
                      {p.description}
                    </p>
                  </>
                )}
              </div>
            </div>
            <ProductReviews productId={p.id} />
          </>
        );
      }}
    </QueryState>
  );
}
