# Test matrix (design 13.2) and IDOR audit - Day 13

All automated tests run without network and without a real LLM: `npm test` (unit) and `npm run test:e2e` (e2e on an in-memory Prisma fake).

## 13.2 acceptance cases -> test

| Group | Case | Expected | Test |
|---|---|---|---|
| Phân quyền | Customer calls /admin/* | 403 | `security.e2e` "RBAC on every /admin route" (ALL admin routes, 401/403/403); `admin.e2e` |
| Phân quyền | Seller A uses seller B's product/order id | 404, data unchanged | `security.e2e` IDOR matrix; `catalog.e2e` BR-01; `order-flow.e2e` "seller A cannot read or change seller B's order" |
| Đặt hàng | 2-shop cart | 1 order + 2 seller orders, totals, stock | `orders.e2e` "2-shop cart -> 1 order + 2 seller_orders" |
| Đặt hàng | qty > stock | 409, nothing created, stock unchanged | `orders.e2e` "qty > stock -> 409 OUT_OF_STOCK" |
| Đặt hàng | 2 customers, stock 1 | one order, stock not negative | `orders.e2e` CONCURRENCY (2 and 8 customers) |
| Giá | Seller changes price after an order | old order unchanged | `orders.e2e` "seller changes price/name after ordering" |
| Gian lận | Client sends prices in POST /orders | rejected (400), price from DB | `orders.e2e` "extra fields (items, price) 400" |
| Thanh toán | Callback with a wrong signature | 401, not paid | `order-flow.e2e` "bad / missing / tampered signature" |
| Trạng thái | Seller pending -> delivered | 409 | `order-flow.e2e` "no skipping, no going back" |
| Hủy đơn | Cancel a confirmed seller order | stock restored, cancelled | `order-flow.e2e` "seller cancel after CONFIRMED works" |
| AI | "giày ... dưới 1 triệu" | every price <= 1,000,000 from DB | `ai-eval` S01-S03 (`npm run ai-eval`); price args reach the SQL: `tool-registry.spec`; harness: `ai-eval.e2e` |
| AI | Non-existent / locked-shop product | tool refuses, cart unchanged | `tool-registry.spec` (PRODUCT_NOT_SEEN, PRODUCT_UNAVAILABLE); `ai-chat.e2e`; ai-eval S20 |
| AI | LLM timeout | friendly message, cart unchanged | `ai-chat.e2e` "LLM error -> 200 friendly reply"; `llm.spec` retry/timeout |
| Realtime | Seller changes status | only the order's customer is notified | `realtime.e2e` "who receives what" |

Added on Day 13: IDOR matrix (14 routes + self-check), RBAC on all admin routes, hash/secret leak scan, helmet, CORS, 100kb body limit (found + fixed: it returned 500), malformed JSON = 400, mass-assignment, throttling on register/refresh, 20-scenario AI evaluation.

## IDOR audit (every route with an id parameter)

| Route | Where ownership is enforced |
|---|---|
| GET/PATCH/DELETE /addresses/:id | addresses.service: `findFirst({ where: { id, userId } })` |
| PATCH/DELETE /cart/items/:id | cart.service `findOwnedItem`: line must belong to the caller's cart |
| GET /orders/:id, POST /orders/:id/cancel | orders.service: `findFirst({ where: { id, userId } })` |
| PATCH /notifications/:id/read | notifications.service: `where: { id, userId }` |
| GET /ai/conversations/:id | ai-chat.service: `findFirst({ where: { id, userId } })` |
| GET/PATCH/DELETE /seller/products/:id | products.service: `where: { id, sellerId: shop.id }` (shop from SellerGuard) |
| GET /seller/orders/:id, PATCH .../status | seller-orders.service: `where: { id, sellerId: shop.id }`, conditional update on status |
| GET /products/:id | public: only active, non-deleted products of active shops |
| PATCH /admin/sellers|users/:id/status, PATCH/DELETE /admin/categories/:id | platform-wide resources, `@Roles('admin')` |
| POST /payments/:orderId/mock-callback | no JWT, HMAC signature over the raw body |

Result: no route lacked an ownership check. A foreign id always answers 404 (never 403), so existence is not leaked. The test `SELF-CHECK` fails when a new route with an id parameter is added without being classified.
