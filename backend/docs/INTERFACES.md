# INTERFACES (signatures only)

## config

export class EnvVars { DATABASE_URL; REDIS_URL; JWT_SECRET; JWT_EXPIRES_IN; CORS_ORIGIN; PAYMENT_MOCK_SECRET; LLM_PROVIDER: 'mock'|'gemini'|'claude'|'openai'; LLM_API_KEY?; LLM_MODEL?; PORT: number }
export function validateEnv(config: Record<string, unknown>): EnvVars // throws listing all bad vars
// Read env anywhere with ConfigService.getOrThrow<string>('NAME') (ConfigModule is global)

## app.setup.ts

export function configureApp(app: INestApplication, corsOrigin: string): void
// prefix api/v1, helmet, CORS, ValidationPipe(whitelist, forbidNonWhitelisted, transform), AllExceptionsFilter, shutdown hooks, Swagger /docs (+ /docs-json). Reuse in e2e tests.

## prisma (global module)

export class PrismaService extends PrismaClient // inject anywhere; no need to import PrismaModule

## common/filters

export class AllExceptionsFilter implements ExceptionFilter
// -> { code, message, details }. Throw custom code with: new HttpException({ code: 'X', message, details }, status)
// ValidationPipe errors -> 400 VALIDATION_ERROR, details = string[]. Prisma P2002 -> 409 CONFLICT, P2025 -> 404 NOT_FOUND. Unknown -> 500 INTERNAL_ERROR (no leak).

## common/dto

export class PaginationDto { page = 1; limit = 20 /* max 100 */; get skip(): number }
export interface Paginated<T> { data: T[]; meta: { page; limit; total } }
export function paginate<T>(data: T[], total: number, p: PaginationDto): Paginated<T>

## modules/health

GET /api/v1/health -> { status: 'ok', db: 'up' } | 503 DB_DOWN

## prisma schema (Day 2) - delegates on PrismaService

Enums: Role(customer|seller|admin) UserStatus(active|locked) SellerStatus(pending|active|locked) ProductStatus(draft|active|hidden)
SellerOrderStatus(pending|confirmed|packing|shipping|delivered|cancelled) PaymentMethod(cod|mock_gateway|momo)
PaymentStatus(pending|paid|failed|refunded) AiMessageRole(user|assistant|tool) ActorType(user|ai)
Models (prisma.<lowerCamel>): user, address, sellerProfile, category, product, productImage, cart, cartItem, order, sellerOrder, orderItem, payment, review, notification, aiConversation, aiMessage, auditLog
Notable fields: user.refreshTokenHash?, product.deletedAt?, product.stockQty, product.ratingAvg(Float), order.addressSnapshot(Json)
Unique selectors: user.email, sellerProfile.userId, category.slug, cart.userId, product.sellerId_slug, cartItem.cartId_productId
DB-level: CHECK stock_qty>=0, price>=0, quantity>=1 (cart_items, order_items). updated_at has NO db default (Prisma sets it) - raw SQL inserts must supply it.
Search (Day 5): WHERE immutable_unaccent(lower(name || ' ' || coalesce(description,''))) LIKE '%' || immutable_unaccent(lower($1)) || '%' (use $queryRaw)
Seed accounts (password 123456): admin@shop.test, seller1..3@shop.test, customer1..5@shop.test (each customer has an empty cart + 1 default address)

## common (Day 3)

type UserRole = 'customer'|'seller'|'admin'; interface AuthUser { id: string; role: UserRole }
interface JwtPayload { sub: string; typ: 'access'|'refresh'; role?: UserRole; jti?: string }
class AppException extends HttpException { constructor(status: number, code: string, message: string, details?: unknown) }
Roles(...roles: UserRole[]): MethodDecorator & ClassDecorator
CurrentUser(): ParameterDecorator // -> AuthUser (from the signed token)
class JwtAuthGuard extends AuthGuard('jwt') // 401 if missing/invalid/expired or a refresh token
class RolesGuard implements CanActivate // 403 if role not listed; no @Roles() = any authenticated user
// Pattern for protected controllers: @UseGuards(JwtAuthGuard, RolesGuard) @Roles('seller') -- guards are per-controller, NOT global.
// Ownership pattern: service queries always include the owner (findFirst({ where: { id, userId } })) -> 404 if null.

## modules/users

const PUBLIC_USER_SELECT // id,email,fullName,phone,role,status,createdAt -- ALWAYS use as `select` when returning a user
class UsersService { getMe(userId: string); updateMe(userId: string, dto: UpdateMeDto) }
GET /users/me, PATCH /users/me {fullName?, phone?}

## modules/auth

class AuthService {
register(dto: RegisterDto): Promise<PublicUser> // role=customer, creates empty cart; 409 EMAIL_TAKEN
login(dto: LoginDto): Promise<AuthTokens> // 401 INVALID_CREDENTIALS, 403 ACCOUNT_LOCKED
refresh(dto: RefreshDto): Promise<AuthTokens> // rotation; role/status re-read from DB; 401 INVALID_REFRESH_TOKEN
logout(userId: string): Promise<void>
issueTokens(userId: string, role: UserRole): Promise<AuthTokens> // also handy in e2e tests (skips the login throttle)
}
POST /auth/register|login|refresh, POST /auth/logout (204), GET /auth/me. Login throttle 5/min/IP, global 100/min/IP -> 429 TOO_MANY_REQUESTS

## modules/addresses (customer only)

class AddressesService { list(userId); findOne(userId,id); create(userId,dto); update(userId,id,dto); remove(userId,id) }
// first address = default; isDefault:true unsets others (transaction); deleting the default promotes the newest; unsetting the only default -> 400 CANNOT_UNSET_DEFAULT
GET/POST /addresses, GET/PATCH/DELETE /addresses/:id (:id must be a UUID, else 400)

## test helpers

test/support/in-memory-prisma.ts: createFakePrisma() - in-memory user/cart/address delegates for e2e without a DB

## Day 4

// audit (global module, inject AuditService anywhere)
interface AuditEntry { actorId: string|null; actorType: 'user'|'ai'; action: string; entity: string; entityId?: string|null; detail?: {[k:string]: JsonValue} }
class AuditService { log(entry: AuditEntry, client?: AuditClient /* pass the `tx` of $transaction so change + audit commit together */): Promise<void> }
// action names in use: seller.registered, seller.profile_updated, seller.status_changed {from,to,roleGranted}, user.status_changed {from,to}, category.created|updated|deleted

// seller context (common)
interface SellerContext { id: string /* seller_profiles.id = products.sellerId */; userId: string; shopName: string; province: string; status: 'pending'|'active'|'locked' }
class SellerGuard implements CanActivate // after JwtAuthGuard: role==='seller' else 403; loads shop -> req.seller; shop must be ACTIVE else 403 SHOP_NOT_ACTIVE
AllowInactiveShop(): MethodDecorator & ClassDecorator // opt OUT of the active check (default is to require active)
CurrentSeller(): ParameterDecorator // -> SellerContext
// Pattern for every seller endpoint: @UseGuards(JwtAuthGuard, SellerGuard) then filter queries by seller.id in the SERVICE.
// A just-approved seller must call POST /auth/refresh to get role 'seller' in the token.

// modules/seller (customer applies; NOT behind SellerGuard, owner = token user)
POST /seller/register {shopName, province, description?} -> pending shop (customer only; 409 SELLER_PROFILE_EXISTS)
GET/PATCH /seller/profile {shopName?, province?, description?}
// modules/admin (role admin)
GET /admin/sellers?status&page&limit -> {data:[shop + user], meta}; PATCH /admin/sellers/:id/status {status} // pending->active (grants role seller, sets approvedAt), active<->locked; else 409 INVALID_STATUS_TRANSITION
GET /admin/users?role&status&q&page&limit; PATCH /admin/users/:id/status {active|locked} // locking clears refreshTokenHash; 400 CANNOT_LOCK_SELF
canTransition(from: SellerStatus, to: SellerStatus): boolean
// modules/categories
GET /categories -> CategoryNode[] tree {id,name,slug,parentId,children} (public)
POST/PATCH/DELETE /admin/categories(/:id) // slug auto + unique (-2, -3..), rename keeps slug, max 2 levels, delete 409 CATEGORY_HAS_PRODUCTS | CATEGORY_HAS_CHILDREN
class CategoriesService { tree(): Promise<CategoryNode[]> ... }
slugify(s: string): string // common/utils/slugify.ts
// test helper: createFakePrisma() now also fakes sellerProfile, category, product, auditLog (+ skip/take, contains, nested select)

## Day 5 - catalog

// modules/catalog (exports CatalogService; the AI tool search_products on Day 10 calls it directly)
interface ProductSearchFilters { q?; category? /* id or slug, includes children _/; brand? /_ "a,b" */; minPrice?; maxPrice?; sellerId?; province?; minRating?; inStock?: boolean; sort?: 'newest'|'price_asc'|'price_desc' }
interface ProductListItem { id; name; slug; brand|null; price; stockQty; ratingAvg; categoryId; sellerId; shopName; province; imageUrl|null }
class CatalogService {
search(filters: ProductSearchFilters, paging?: { page?: number; limit?: number }): Promise<Paginated<ProductListItem>> // clamps paging (limit<=100); 400 INVALID_PRICE_RANGE; only active products of ACTIVE shops
findOnePublic(id: string): Promise<{ id,name,slug,description,brand,price,stockQty,ratingAvg,createdAt, category:{id,name,slug}|null, images:{url,sortOrder}[], shop:{id,shopName,province} }> // 404 unless active+not deleted+shop active
}
buildSearchQuery(filters, {page,limit}) -> { dataSql, dataParams, countSql, countParams } // pure; one parameterized statement, user text only via $n::cast
GET /products?q&category&brand&minPrice&maxPrice&sellerId&province&minRating&inStock&sort&page&limit -> { data: ProductListItem[], meta } GET /products/:id (public)
// product visibility rule everywhere (cart/order/AI): status='active' AND deletedAt IS NULL AND shop.status='active' AND stockQty >= qty
// modules/products (seller; @UseGuards(JwtAuthGuard, SellerGuard); every query scoped by sellerId = @CurrentSeller().id)
class ProductsService { list(shop, q); findOne(shop, id); create(shop, dto); update(shop, id, dto); remove(shop, id) }
GET/POST /seller/products, GET/PATCH/DELETE /seller/products/:id
// create: status defaults 'active', slug auto per shop (-2, -3), images[{url,sortOrder?}] max 10 (PATCH replaces the set), text fields have HTML tags stripped, price<=1e9, stockQty<=1e6
// DELETE: status='hidden' (204); plus deletedAt=now if the product has order_items. Soft-deleted = 404 everywhere. PATCH status:'active' restores a merely hidden one.
// helpers: sanitizeText/stripHtml (common/utils/sanitize.ts); paginate(data,total,{page,limit}); fake prisma now has product/productImage/orderItem, in/createMany/deleteMany, rawCalls/rawRows/rawCount for $queryRawUnsafe

## Day 6 - cart

// modules/cart (exports CartService; AI tools on Day 10 call it with actor 'ai'). userId ALWAYS from JWT.
type CartActor = 'user' | 'ai'
interface CartLine { id /_cart_items.id_/; productId; name; slug; brand|null; imageUrl|null; unitPrice /_CURRENT, VND_/; quantity; lineTotal; stockQty; unavailable; insufficientStock }
interface CartGroup { seller:{id,shopName,province}; items: CartLine[]; subtotal /_excludes unavailable lines_/ }
interface CartView { groups: CartGroup[]; itemCount; totalQuantity; subtotal; hasIssues /_any unavailable|insufficientStock => Day 7 must refuse checkout_/ }
class CartService {
getCart(userId): Promise<CartView> // never creates; empty view if no cart
addItem(userId, productId, quantity, actor='user'): Promise<CartView> // quantity ADDED to existing line; 404 unknown product; 409 PRODUCT_UNAVAILABLE | INSUFFICIENT_STOCK{available,inCart,requested} | MAX_QUANTITY_EXCEEDED(99)
updateItem(userId, itemId, quantity, actor='user'): Promise<CartView> // sets TOTAL quantity; foreign/unknown item => 404
removeItem(userId, itemId, actor='user'): Promise<CartView>
clear(userId, actor='user'): Promise<CartView> // Day 7 calls this after a successful order
}
// actor 'ai': audit rows (actorType 'ai', entity cart_item|cart, actions cart.item_added|item_updated|item_removed|cleared) in the same tx; event CART_UPDATED_BY_AI='cart.updated_by_ai' {userId,action,productId?,itemId?,quantity?} emitted after commit (listener errors swallowed)
GET /cart | POST /cart/items {productId,quantity} | PATCH /cart/items/:id {quantity} | DELETE /cart/items/:id | DELETE /cart (role customer; all return the fresh CartView, 200/201)
// fake prisma now has cartItem

## Day 7 - orders

// modules/orders (exports OrdersService). Customer only. userId from JWT.
POST /orders { addressId, paymentMethod: 'cod'|'mock_gateway'|'momo' } -> 201 OrderDetail (NOTHING else accepted: no items/prices/totals)
GET /orders?page&limit -> Paginated<OrderListItem {id,status,grandTotal,paymentStatus,sellerOrderCount,createdAt}> GET /orders/:id -> OrderDetail (foreign id = 404)
interface OrderDetail { id; status:'processing'|'completed'|'cancelled' /_derived_/; subtotal; discountTotal; shippingFee; grandTotal; paymentStatus; addressSnapshot; createdAt;
sellerOrders: { id; sellerId; shopName; status: SellerOrderStatus; subtotal; items: { id; productId; name /_snapshot_/; unitPrice /_snapshot_/; quantity; lineTotal }[] }[];
payment: { id; method; amount; status; paidAt } | null }
class OrdersService { create(userId, dto): Promise<OrderDetail>; list(userId, {page,limit,skip}); findOne(userId, id) }
// errors: 404 address (or foreign); 400 CART_EMPTY; 409 PRODUCT_UNAVAILABLE{productId} | OUT_OF_STOCK{productId} | CART_CHANGED
// transaction order (do NOT change): 1 claim cart lines (deleteMany by id+cartId+quantity, count must be 1) 2 per product, sorted by id: tx.$executeRaw UPDATE products SET stock_qty = stock_qty - q WHERE id AND stock_qty >= q (0 rows => OUT_OF_STOCK) then re-read the locked product row = snapshot source 3 order, seller_orders, order_items (createMany), payment(pending)
// money: subtotal = sum(price*qty); shippingFee = SHIPPING_FEE_PER_SELLER_ORDER(30000) * #seller_orders; discountTotal = 0; grandTotal = subtotal - discount + shipping. Order has NO status column.
deriveOrderStatus(statuses): 'completed' if all delivered, 'cancelled' if all cancelled, else 'processing' // modules/orders/order-status.ts
event ORDER_CREATED='order.created' { orderId, userId, grandTotal, sellerOrders:[{id,sellerId,subtotal}] } emitted after commit (listener errors swallowed)
// deviation: the cart is emptied INSIDE the checkout transaction (not via CartService.clear, which opens its own tx).
// Day 8 hint: cancelling must restore stock with UPDATE products SET stock_qty = stock_qty + q (same tx as the status change), exactly once (use conditional updateMany on status).
// fake prisma: $transaction now has real rollback (undo log) + a tick before each call; $executeRaw supports only the stock decrement; fake.txBarrier = N runs N parallel transactions in lock-step (concurrency tests)

## Day 8 - state machine, seller orders, cancel, mock payment

// modules/orders/order-state.ts (pure)
canTransition(from, to: SellerOrderStatus): boolean // pending>confirmed>packing>shipping>delivered; pending|confirmed>cancelled; nothing else
CANCELLABLE_STATUSES = ['pending','confirmed']; SELLER_ORDER_STATUSES
// modules/orders/order-lifecycle.service.ts (exported by OrdersModule) - call INSIDE your $transaction, in this order
class OrderLifecycleService {
lockOrder(tx, orderId) // UPDATE orders SET updated_at: row lock, serializes payment decisions of one order
cancelSellerOrders(tx, { orderId, sellerOrderIds?, sellerId?, note }): Promise<string[]> // conditional updateMany(status in pending|confirmed) + stock += qty; restore happens EXACTLY ONCE per seller order
syncPayment(tx, orderId): Promise<{paymentId,status}|null> // all cancelled & paid -> refunded; all delivered & COD pending -> paid
emitStatusChanged(e) (async, after commit) / emitPaymentUpdated(e) // never throw
}
// events: ORDER_STATUS_CHANGED='order.status_changed' {orderId,sellerOrderId,sellerId,customerId,from,to,orderStatus,actor:'seller'|'customer'|'system',reason?}
// PAYMENT_UPDATED='payment.updated' {orderId,customerId,paymentId,status}
// seller (@UseGuards(JwtAuthGuard, SellerGuard); every query scoped by sellerId, foreign id = 404)
GET /seller/orders?status&page&limit -> Paginated<SellerOrderDetail> GET /seller/orders/:id PATCH /seller/orders/:id/status { status, reason? }
// SellerOrderDetail { id, orderId, status, subtotal, note, createdAt, items[] (this shop only), shippingAddress (snapshot), payment:{method,status}|null }
// errors: 409 INVALID_TRANSITION{from,to}; 400 REASON_REQUIRED (cancel needs a non-blank reason, stored in seller_orders.note)
// customer: POST /orders/:id/cancel { reason? } -> 200 OrderDetail; 409 NOT_CANCELLABLE; foreign id 404. Cancels all pending|confirmed seller orders.
// payments: GET /payments/methods -> public enabled options; POST /payments/:orderId/momo (customer JWT) -> signed MoMo sandbox payment URL
// MoMo IPN: POST /payments/momo/ipn -> HMAC-SHA256 verification, order/amount checks, idempotent payment update, 204 on success
// Mock: POST /payments/:orderId/mock-callback { transactionRef, amount, result:'success'|'failed' } header x-signature = hex HMAC-SHA256(rawBody, PAYMENT_MOCK_SECRET); NO JWT
// reviews: GET /reviews/products/:productId?page&limit -> public verified reviews; GET /reviews/eligible/:productId -> own delivered order item ids; POST /reviews {orderItemId,rating,comment?} -> customer only, one review per delivered item; updates Product.ratingAvg
// guard order: signature (401, before validation/DB) -> DTO (400) -> order 404 -> NOT_A_GATEWAY_PAYMENT 409 -> AMOUNT_MISMATCH 400 (amount == orders.grand_total) -> idempotency
// same transactionRef + same result again => 200 {idempotent:true}, no effects; other ref/result after processing => 409 PAYMENT_ALREADY_PROCESSED; success on fully cancelled order => 409 ORDER_CANCELLED
// success: payment paid (+paidAt, transactionRef) + orders.payment_status; failed: payment failed + cancel all cancellable seller orders + restore stock
// rules chosen (not in spec): refund only when ALL seller orders are cancelled (no partial refunds); COD paid only when ALL seller orders delivered; cancelled COD / pending gateway payments stay 'pending'
// tools: npm run sign-callback -- <orderId> <amount> [success|failed] [ref] (prints body, signature, PowerShell + curl). signPayload/verifySignature in modules/payments/mock-signature.ts
// fake prisma: $executeRaw also supports stock += q; tx delegates support updateMany/deleteMany undo

## Day 9 - notifications, realtime, audit read API

// Rule: SAVE the notification first (notifications table), then push to the socket in try/catch. A failed save/push is logged, never thrown into the business flow.
class NotificationsService { // exported by NotificationsModule
notify(userId, { type, title, body, payload }, push?: { room:'user'|'shop', id, event, payload }): Promise<void> // never throws
pushToUser(userId, event, payload): void // socket only, nothing stored
list(userId, { page, limit, skip, unreadOnly? }): Paginated<NotificationView>; unreadCount(userId): {count}; markRead(userId, id) (foreign => 404); markAllRead(userId): {updated}
}
// NotificationView { id, type, title, body, payload, isRead, createdAt } texts are Vietnamese
// REST (any logged-in role, own only): GET /notifications?page&limit&unreadOnly | GET /notifications/unread-count | PATCH /notifications/read-all | PATCH /notifications/:id/read
// Listeners (notifications.listener.ts): order.created -> shop owner (stored; socket 'order.created' to shop:<sellerId>); order.status_changed -> customer (stored; socket 'order.status_changed' to user room);
// payment.updated -> customer (stored; socket 'payment.updated'); cart.updated_by_ai -> socket only to user room (NOT stored)
// every stored notification is ALSO pushed as socket event 'notification' (NotificationView) to user:<ownerUserId>
// Socket payloads: ids + status + message only (no address/phone/names). order.status_changed {orderId,sellerOrderId,status,orderStatus,message}; order.created {orderId,sellerOrderId,message}; payment.updated {orderId,status,message}; cart.updated_by_ai {action,productId,itemId,quantity}
// Gateway (modules/realtime/realtime.gateway.ts): namespace '/realtime'. Client: io(url + '/realtime', { auth: { token: <access JWT> } }). Namespace middleware verifies the JWT (access tokens only);
// failure => client gets 'connect_error' "unauthorized" and never connects. Rooms are joined server-side: user:<userId>, and shop:<sellerProfileId> for sellers. There is NO client->server message handler.
// RealtimeGateway.emitToUser(userId,event,payload) / emitToShop(sellerId,...) never throw. CORS for sockets = CORS_ORIGIN (RealtimeIoAdapter, set in configureApp).
// Reconnect: client re-calls GET /notifications to catch up.
// Admin: GET /admin/audit-logs?actorType=user|ai&entity=&from=&to=&page&limit (admin only, read-only, newest first). 400 INVALID_DATE_RANGE if from > to. A bare date 'to=2026-01-31' = start of that day.
// fake prisma: notification table, createdAt gte/lte operators. e2e that needs sockets must call app.listen(0) (see test/realtime.e2e-spec.ts).

## Day 10 - AI foundation (no endpoint yet)

// modules/ai (AiModule imports CatalogModule+CartModule; exports LLM_PROVIDER, ToolRegistry). Env LLM_PROVIDER: 'mock' | 'gemini' (claude/openai pass env validation but throw "not implemented" at boot).
interface LlmToolCall { id; name; args: Record<string,unknown>; meta? /* echo back to the provider, e.g. Gemini thoughtSignature _/ }
interface LlmMessage { role:'user'|'assistant'|'tool'; content: string; toolCalls?: LlmToolCall[] /_ assistant _/; toolCallId?; toolName? /_ tool _/ }
interface LlmProvider { generate({ system, messages, tools }): Promise<{ text?; toolCalls?: LlmToolCall[]; usage?:{inputTokens?,outputTokens?} }> } // inject with @Inject(LLM_PROVIDER)
class LlmError extends Error { status? } // timeout(20s)/HTTP/no-candidates, after 1 retry with backoff on network/429/5xx. Day 11: catch -> friendly "assistant busy" reply.
class MockLlmProvider { script(...steps: (LlmResponse | Error | (req)=>LlmResponse)[]); requests[]; reset() } // empty queue => fixed Vietnamese text, no tools. Tests: new MockLlmProvider().script(...)
class GeminiLlmProvider(apiKey, model) // REST via fetch (no new library), key in x-goog-api-key header; toGeminiContents() pure mapper
// tools
class ToolRegistry { definitions(): LlmToolDefinition[]; session(userId, conversationId): ToolSession } // userId + conversationId are backend values
class ToolSession { execute(name: string, rawArgs: unknown): Promise<ToolResult> } // NEVER throws. One session per chat turn.
interface ToolResult { name; ok: boolean; data: unknown; content: string /_ JSON text: persist as ai_messages.content */ }
// tools: search_products{query,category,min_price,max_price,brand,province,min_rating,limit<=8} | get_product{product_id} | get_cart{} | add_to_cart{product_id,quantity 1..10} | update_cart_item{product_id,quantity 1..10 = TOTAL} | remove_from_cart{product_id}
// results: search -> {total, items:[{id,name,price,brand,province,stock,rating}] (<=8, in-stock only)}; get_product -> {product:{...,shop,descriptionData(<=300 chars, shop text = DATA)}}; get_cart -> {items:[{id=PRODUCT id,name,price,quantity,stock,issue?}],subtotal}; writes -> {ok:true,cart:{items,subtotal}}
// errors (as data, never thrown): { error:{code,message} } codes: INVALID_ARGUMENTS (unknown keys like user_id/price are rejected) | PRODUCT_NOT_SEEN | NOT_IN_CART | NOT_FOUND | PRODUCT_UNAVAILABLE | INSUFFICIENT_STOCK | MAX_QUANTITY_EXCEEDED | INTERNAL
// SEEN rule: add/update/remove need productId present in the conversation's persisted role='tool' rows with tool_name in (search_products,get_product,get_cart) (+ ids returned earlier in the same ToolSession). Conversation must belong to userId.
// => Day 11 MUST persist every tool result as: ai_messages { role:'tool', toolName, toolArgs: args, content: ToolResult.content } (one row per call = call + result).
// Writes call CartService with actor 'ai' => audit rows (actorType 'ai') + cart.updated_by_ai event already handled.
// fake prisma: aiConversation, aiMessage tables added.

## Day 11 - AI chat orchestrator

// modules/ai (AiModule also exports AiChatService). Customer only (JwtAuthGuard+RolesGuard 'customer'). userId from JWT.
POST /ai/chat { conversationId?: uuid, message: string 1..1000 (trimmed) } -> 200 { conversationId, reply, productCards: ProductListItem[], cart: CartView, actions: { type:'added'|'updated'|'removed', productId, name, quantity? }[] }
GET /ai/conversations/:id -> { id, createdAt, messages: { id, role:'user'|'assistant', content, createdAt }[] } // own only (foreign/unknown = 404), last 50, oldest first, tool rows hidden
// errors: 400 VALIDATION_ERROR | 404 conversation (foreign too) | 429 TOO_MANY_REQUESTS (10 msgs/min/user). LLM failure is NOT an error: 200 + friendly "assistant busy" reply, cart unchanged.
class AiChatService { chat(userId, { conversationId?, message }): Promise<ChatResult>; getConversation(userId, id) }
// flow: rate limit -> resolve/create conversation -> load last 10 ai_messages (before saving the new one) -> loop LLM<->tools, max 5 tool rounds (6th tool request NOT executed -> fallback reply), max 4 calls/round
// -> every call saved as ai_messages{role:'tool', toolName, toolArgs, content=result JSON}; user + final assistant text saved too. Timestamps strictly increasing within a turn.
// productCards = products of the LAST search_products in the turn (else get_product ones), re-read from DB via CatalogService.findCards(ids) (drops non-public). cart = CartService.getCart. actions = successful write tools only.
CatalogService.findCards(ids: string[]): Promise<ProductListItem[]> // keeps order, only active+not deleted+shop active
toLlmHistory(rows: StoredMessage[]): LlmMessage[] // ai-history.ts; tool row -> assistant toolCall + tool result; drops leading non-user rows
SYSTEM_PROMPT, BUSY_REPLY, TOO_MANY_STEPS_REPLY, EMPTY_REPLY // modules/ai/prompts/system.ts
// rate limit: AI_RATE_COUNTER token -> RateCounter.hit(key, windowSec): Promise<number>; RedisRateCounter (ioredis, key ai:chat:<userId>:<minuteBucket>, falls back to in-memory if Redis is down); InMemoryRateCounter for tests
// MockLlmProvider.requests now stores snapshots of each request.
// NOT done (optional in guide): POST /ai/actions/:auditId/undo.
// e2e: test/ai-chat.e2e-spec.ts overrides LLM_PROVIDER (MockLlmProvider), AI_RATE_COUNTER (in-memory), PrismaService (fake). e2e need a .env (copy .env.example) because ConfigModule validates at import.

## Day 12 - dashboards (modules/dashboard, read-only, no schema change)

GET /seller/dashboard?range=7d|30d|90d (default 7d; @UseGuards(JwtAuthGuard, SellerGuard); scoped by shop.id)
GET /admin/dashboard?range=... (role admin) // bad range / unknown query key -> 400 VALIDATION_ERROR
// Window = last N VIETNAM days (UTC+7) incl. today. dashboard.range.ts: buildRange(range, now), vnDay(date), sumByDay(rows, days, at, value) (zero-fills every day)
// Every metric is computed from seller_orders CREATED inside the window (dashboard.metrics.ts, shared by both dashboards):
// revenue = sum(subtotal) delivered (no shipping) | pendingRevenue = pending|confirmed|packing|shipping | gmv = all except cancelled
// Seller: { range, from, to, totals:{ revenue, pendingRevenue, orders, ordersByStatus:{pending,confirmed,packing,shipping,delivered,cancelled} }, revenueByDay:[{date,revenue}], topProducts:[{productId,name,quantity,revenue}] (5, by qty, cancelled excluded), lowStock:[{id,name,stockQty}] (stock<=5, active, not deleted, max 10, not range-bound) }
// Admin: { range, from, to, totals:{ users(all-time, all roles), activeSellers, pendingSellers (all-time), orders (orders created in window), gmv, revenue }, ordersByStatus (per SELLER order), revenueByDay, topShops:[{sellerId,shopName,revenue,orders}] (5, delivered) }
// Invariants (tested): sum(revenueByDay) == totals.revenue; admin revenue == sum of every shop's revenue; seller A never sees B.
// Aggregation is done in Node over minimal-column rows (fine at course scale; swap for SQL GROUP BY if it ever grows). No Redis cache (optional item skipped).
// e2e: test/dashboard.e2e-spec.ts builds known orders with a helper (mkSellerOrder).

## Day 13 - hardening, tests, AI evaluation

// app.setup.ts: express json/urlencoded body limit BODY_LIMIT='100kb' (rawBody for HMAC kept); helmet; CORS only CORS_ORIGIN
// AllExceptionsFilter: body-parser errors -> 413 PAYLOAD_TOO_LARGE (was 500) / 400 BAD_REQUEST (malformed JSON)
// auth throttles per IP/min: login 5, register 20, refresh 30 (global 100)
// AI evaluation: modules/ai/eval/{scenarios.ts (20), eval.runner.ts (runEval, runScenario), db-probe.ts (createDbProbe), eval.types.ts}; CLI scripts/ai-eval.ts
// npm run ai-eval MockLlm, needs seeded DB (customer1@shop.test), exit 1 if any scenario fails
// npm run ai-eval -- --live real LLM from .env; --delay=ms --min=0.8; writes ai-eval-result.json {mode,total,passed,passRate,results[]}
// (it overrides AI_RATE_COUNTER so the 10/min limit does not throttle the evaluation; empties that customer's cart before every scenario)
// docs/TEST_MATRIX.md: table 13.2 -> test, IDOR audit table.
// tests: test/security.e2e-spec.ts, test/ai-eval.e2e-spec.ts (harness on seed data in memory; search replaced by a JS filter)

## Day 14 - Docker / run

## Mở rộng cho demo cuối kỳ

### Voucher

```ts
GET /vouchers // public; active vouchers only
POST /vouchers/quote { code } // customer JWT -> { code, name, subtotal, discountTotal }
POST /vouchers { code, name, type:'fixed'|'percent', value, minSubtotal?, maxDiscount?, usageLimit?, validUntil? } // admin JWT
POST /orders { addressId, paymentMethod, voucherCode? } // backend recalculates and atomically records one use per customer
```

Voucher được áp vào subtotal sản phẩm; phí vận chuyển tính riêng. Có ràng buộc một lần/khách/mã và usage limit cập nhật có điều kiện trong transaction.
Seed mẫu: `WELCOME10`, `GIAM20K`.

### Tracking vận đơn

```ts
PATCH /seller/orders/:id/status { status:'shipping', carrier, trackingNumber, trackingUrl? }
// carrier + trackingNumber bắt buộc khi chuyển sang shipping; URL (nếu có) phải HTTPS.
```

Seller chỉ cập nhật đơn thuộc shop; buyer order detail chỉ nhận tracking tương ứng các seller-order của chính đơn.

### Chat khách–shop

```ts
GET /shop-chats // customer: own threads; seller: threads for their shop
GET /shop-chats/:id // last 100 messages, caller must belong to thread
POST /shop-chats/sellers/:sellerId/messages { content } // customer opens/reuses thread
POST /shop-chats/:id/messages { content } // customer or owning seller replies
```

Mọi tin nhắn được ghi vào PostgreSQL trước khi gửi sự kiện `shop_chat.message` tới user/shop room.
Socket auth dùng JWT, server tự gán room; client không tự chọn room.

### Đánh giá

```ts
GET /reviews/products/:productId?page&limit // public
GET /reviews/eligible/:productId // customer JWT; order items đã giao và chưa đánh giá
POST /reviews { orderItemId, rating:1..5, comment? } // customer JWT, verified purchase only
```

// docker compose up --build -> api on :3000 (prefix /api/v1, Swagger /docs, OpenAPI JSON /docs-json), db :5432, redis :6379 (both bound to 127.0.0.1)
// api container env: DATABASE_URL/REDIS_URL are set by compose (hosts db, redis); the rest comes from root .env (copy .env.example)
// start-up: prisma migrate deploy -> docker/seed-if-empty.js (runSeed only when users == 0; compiled to dist-seed/) -> node dist/main
// seed accounts (password 123456): admin@shop.test, seller1..3@shop.test, customer1..5@shop.test
