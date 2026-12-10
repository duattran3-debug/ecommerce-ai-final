# PROJECT: Multi-vendor e-commerce + AI shopping assistant (BACKEND ONLY)
Stack: NestJS 11 (TypeScript, CommonJS), PostgreSQL 16, Prisma 6 (generator prisma-client-js), Redis 7 (rate limit/cache only), Socket.IO, JWT (passport-jwt), class-validator, Swagger, Jest + Supertest, Docker Compose.
Pinned: @nestjs/cli@11, @nestjs/config@4, @nestjs/swagger@11, @nestjs/event-emitter@3 (newer majors target Nest 12 / ESM and break this setup).
Layout: apps/api/src/modules/<module>/{<module>.module.ts, <module>.controller.ts, <module>.service.ts, dto/}; shared code in apps/api/src/common; Prisma in apps/api/prisma. Global prefix: /api/v1.
Roles: customer | seller | admin. Cross-module communication: @nestjs/event-emitter events (order.created, order.status_changed, payment.updated, cart.updated_by_ai).

# RULES (never break)
1. Money = integer VND. IDs = UUID. Soft-delete products that appear in orders.
2. Backend decides price, stock, payment status. Never trust client-sent values.
3. Ownership check lives in the SERVICE layer (seller_id / user_id), not only in controllers. Foreign ids return 404.
4. Every DTO validated with class-validator; global ValidationPipe whitelist + forbidNonWhitelisted.
5. Error format: { code, message, details }. Pagination: { data, meta: { page, limit, total } }.
6. Order creation runs in ONE prisma.$transaction; stock decreased with conditional UPDATE (stock_qty >= q).
7. AI can only call tools. userId always comes from the JWT, never from LLM arguments. AI has no tool for ordering, paying, price or stock changes.
8. Secrets only in .env (never commit). Passwords hashed with bcrypt, never returned in responses.

# OUTPUT RULES
- Return ONLY new/changed files, each as a code block preceded by its path. Never reprint unchanged files.
- For small fixes return only the changed function(s) ("patch only").
- Explanation: max 5 lines, in Vietnamese. Code, identifiers, comments: English.
- Do not ask questions unless blocked; state any assumption in 1 line.
- Do not add libraries not listed above without saying so first.

# STATUS (update every evening)
Done: Day 1 skeleton. Day 2 schema/migrations/seed. Day 3 auth + RBAC + users/addresses. Day 4 audit, seller onboarding, SellerGuard, admin sellers/users, categories. Day 5: seller product CRUD (/seller/products, scoped by shop, DELETE = hide, soft-delete if ever ordered), public catalog (GET /products search+filter+sort+paging, GET /products/:id), CatalogService.search reusable by AI.
Known issues: run `npx prisma generate` once after cloning. Day 3-5 e2e run on an in-memory Prisma fake (raw search SQL was verified separately on real Postgres 16 with the seed data); first real-DB run of everything is on the user's machine. Throttler storage is in-memory (single instance).
Day 6: cart (customer only): GET/POST /cart/items, PATCH/DELETE /cart/items/:id, DELETE /cart; CartService reusable by AI (actor 'ai' => audit row + 'cart.updated_by_ai' event); EventEmitterModule added to AppModule.

Day 7: checkout (customer): POST /orders {addressId, paymentMethod} in ONE $transaction (claim cart lines -> conditional stock UPDATE sorted by productId -> snapshot name/price -> 1 order + N seller_orders + items + payment pending), GET /orders, GET /orders/:id. Shipping 30000/seller_order (config/order.constants.ts). Overall status derived (order-status.ts). Emits 'order.created' after commit.

Day 8: order state machine (orders/order-state.ts), seller orders (GET /seller/orders, /:id, PATCH /:id/status), customer cancel (POST /orders/:id/cancel), mock payment callback (POST /payments/:orderId/mock-callback, HMAC header x-signature over rawBody, idempotent), `npm run sign-callback`. Shared rules live in OrderLifecycleService (lockOrder -> cancelSellerOrders -> syncPayment). Events: order.status_changed, payment.updated.

Day 9: notifications (modules/notifications: listeners for order.created / order.status_changed / payment.updated / cart.updated_by_ai; GET /notifications, /unread-count, PATCH /:id/read, /read-all), Socket.IO namespace /realtime (modules/realtime, JWT in handshake auth.token, rooms user:<id> + shop:<sellerId> assigned server-side), GET /admin/audit-logs.

Day 10: modules/ai: LlmProvider (mock + gemini via fetch, 20s timeout, 1 retry), ToolRegistry/ToolSession with 6 tools, strict arg validation, 'seen products' rule rebuilt from ai_messages(role=tool), errors returned as {error:{code,message}}. No chat endpoint yet.

Day 11: POST /ai/chat + GET /ai/conversations/:id (AiChatService): last 10 msgs, max 5 tool rounds, every call persisted (role tool), productCards/cart/actions from DB, LLM error -> 200 busy reply, Redis rate limit 10/min/user -> 429, system prompt in modules/ai/prompts/system.ts. Undo endpoint not built.

Day 12: GET /seller/dashboard + /admin/dashboard (range 7d|30d|90d, Vietnam days, revenue = delivered subtotal, shared pure metrics, zero-filled revenueByDay). No cache.

Day 13: security e2e (IDOR matrix + self-check, RBAC on all admin routes, no hash leaks, helmet/CORS/100kb limit, throttles), 413/400 fix for body-parser errors, 20-scenario AI eval (npm run ai-eval [-- --live]), docs/TEST_MATRIX.md.

Next: Day 14 (Dockerfile, docker-compose, README, Postman import). Run `npm run ai-eval -- --live` once on the real DB and keep ai-eval-result.json for the report.

Day 14: packaging. apps/api/Dockerfile (node:22-slim, multi-stage, non-root, prod deps + pinned prisma CLI), docker/entrypoint.sh (migrate deploy -> seed only if users empty -> node dist/main), root docker-compose.yml (db, redis, api, commented web), root .env.example, README.md. Postman: import http://localhost:3000/docs-json. Needs prisma/migrations committed. Tag v1.0-backend after the clean-clone check.
