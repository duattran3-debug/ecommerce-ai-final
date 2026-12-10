import { http } from "@/lib/http";
import type { Paginated, ProductReview } from "@/types/api";

export const reviewsApi = {
  list: (productId: string, page = 1) =>
    http
      .get<Paginated<ProductReview>>(`/reviews/products/${productId}`, {
        params: { page, limit: 10 },
      })
      .then((r) => r.data),
  eligible: (productId: string) =>
    http
      .get<{ orderItems: string[] }>(`/reviews/eligible/${productId}`)
      .then((r) => r.data),
  create: (orderItemId: string, rating: number, comment: string) =>
    http.post("/reviews", { orderItemId, rating, comment }).then((r) => r.data),
};
