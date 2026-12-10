# Nền tảng TMĐT đa nhà bán hàng tích hợp AI — Backend (đề tài 25)

NestJS 11 + Prisma 6 + PostgreSQL 16 + Redis 7 + Socket.IO. Có thanh toán MoMo sandbox, voucher, đánh giá sau mua, vận chuyển, chat khách–shop và trợ lý AI tool-calling (mock hoặc Gemini).

## Yêu cầu

- Docker Desktop (Compose v2). Chạy local không Docker: Node 22, PostgreSQL 16, Redis 7.

## Chạy nhanh (3 lệnh)

```bash
git clone <repo-url> && cd <repo>
cp .env.example .env        # sửa JWT_SECRET, PAYMENT_MOCK_SECRET
docker compose up --build
```

Lần đầu container tự chạy migration và nạp dữ liệu mẫu (chỉ khi bảng `users` rỗng): 200 khách hàng,
khoảng 760 sản phẩm, 1.200 đơn hàng nhiều nhà bán, gần 4.800 dòng hàng, đánh giá và thanh toán giả lập.
Đây là dữ liệu tổng hợp cho demo; không trừ tồn kho và không tạo giao dịch tiền thật. Bộ mã mẫu: `WELCOME10`
(giảm 10%, tối đa 50.000đ, đơn từ 100.000đ) và `GIAM20K` (giảm 20.000đ, đơn từ 150.000đ).
Reset toàn bộ dữ liệu: `docker compose down -v`.

Nếu database đã có dữ liệu và muốn nạp thêm bộ demo mới, chạy tại thư mục `backend`:

```bash
docker compose exec api node dist-seed/seed.js
```

Lệnh seed có thể chạy lại; nó không xóa bảng. Chỉ dùng với database phát triển/đồ án vì các tài khoản,
danh mục và sản phẩm demo được đồng bộ về giá trị mẫu.

- Swagger: http://localhost:3000/docs
- Health: http://localhost:3000/api/v1/health
- Import Postman: _Import → Link_ → `http://localhost:3000/docs-json`

## Tài khoản mẫu (mật khẩu `123456`)

| Vai trò  | Email                                       |
| -------- | ------------------------------------------- |
| Admin    | admin@shop.test                             |
| Seller   | seller1@shop.test … seller3@shop.test       |
| Customer | customer1@shop.test … customer200@shop.test |

Thử luồng mua: đăng nhập `customer1` → `POST /auth/login` → bấm **Authorize** trong Swagger → thêm giỏ → `POST /orders` → gọi mock callback thanh toán (`npm run sign-callback` để tạo chữ ký) → đăng nhập seller để chuyển trạng thái đơn.

## Biến môi trường (file `.env` ở thư mục gốc)

| Biến                                                      | Ý nghĩa                                                            | Mặc định                                      |
| --------------------------------------------------------- | ------------------------------------------------------------------ | --------------------------------------------- |
| `JWT_SECRET`                                              | khóa ký JWT (bắt buộc)                                             | —                                             |
| `JWT_EXPIRES_IN`                                          | hạn access token                                                   | `15m`                                         |
| `PAYMENT_MOCK_SECRET`                                     | khóa HMAC cho callback thanh toán giả                              | —                                             |
| `CORS_ORIGIN`                                             | origin frontend, cách nhau bởi dấu phẩy                            | `http://localhost:5173,http://localhost:8080` |
| `LLM_PROVIDER`                                            | `mock` \| `gemini`                                                 | `mock`                                        |
| `LLM_API_KEY`, `LLM_MODEL`                                | bắt buộc khi `LLM_PROVIDER=gemini`                                 | rỗng                                          |
| `MOMO_ENABLED`                                            | bật lựa chọn MoMo sandbox trong checkout                           | `false`                                       |
| `MOMO_PARTNER_CODE`, `MOMO_ACCESS_KEY`, `MOMO_SECRET_KEY` | thông tin môi trường MoMo test                                     | rỗng                                          |
| `MOMO_API_URL`                                            | endpoint tạo giao dịch                                             | sandbox `/v2/gateway/api/create`              |
| `MOMO_REDIRECT_URL`, `MOMO_IPN_URL`                       | URL frontend trả về và callback backend public                     | —                                             |
| `DATABASE_URL`, `REDIS_URL`                               | compose tự đặt (host `db`, `redis`); chỉ cần khi chạy ngoài Docker | —                                             |

## Bật AI thật

Trợ lý AI đã có giao diện chat, endpoint `POST /api/v1/ai/chat`, lưu hội thoại, tìm sản phẩm từ PostgreSQL,
đọc chi tiết sản phẩm và thao tác giỏ hàng theo quyền của khách. Mặc định `LLM_PROVIDER=mock` để chạy demo
mà không cần khóa API.

Để gọi Gemini thật, tạo khóa ở https://aistudio.google.com/apikey và sửa file `backend/.env`:

```dotenv
LLM_PROVIDER=gemini
LLM_API_KEY=điền_khóa_trực_tiếp_trong_file_local
LLM_MODEL=điền_model_ID_đang_có_trong_Gemini_API
```

Khóa chỉ được đặt trong biến môi trường backend; không đưa vào frontend, GitHub hay ảnh chụp màn hình.
Sau đó chạy `docker compose up -d --build api`. Nếu LLM gặp lỗi, API giữ giỏ hàng nguyên vẹn và trả câu
phản hồi dự phòng. Tên model, quota và giá thay đổi theo thời điểm; kiểm tra danh sách model hiện hành.

## MoMo sandbox

MoMo được bật riêng bằng `MOMO_ENABLED=true` sau khi có Partner Code, Access Key và Secret Key từ tài khoản
MoMo for Business/Test. Checkout chỉ hiện MoMo khi biến này bật. Backend tạo payment URL, còn kết quả chỉ được
cập nhật sau khi xác minh chữ ký HMAC của IPN server-to-server. `MOMO_IPN_URL` phải là URL public mà MoMo truy cập
được; `localhost` không nhận được IPN từ MoMo. Chạy thử local cần dùng URL tunnel HTTPS hoặc triển khai API trước.
`MOMO_REDIRECT_URL` là trang frontend MoMo chuyển khách hàng về sau thanh toán.

## Voucher, đánh giá, vận chuyển, chat

- Admin tạo voucher tại `POST /api/v1/vouchers`; khách kiểm tra mã bằng `POST /api/v1/vouchers/quote`.
  Checkout gửi mã lại cho backend để kiểm tra lượt dùng và ghi redemption trong cùng transaction với đơn hàng.
- Người bán nhập hãng vận chuyển và mã tracking khi chuyển seller-order sang `shipping`; người mua thấy mã ở chi tiết đơn.
- Khách nhắn từ trang sản phẩm hoặc mục Tin nhắn; seller trả lời trong khu vực quản lý. Tin được lưu PostgreSQL,
  Socket.IO báo hai phía có tin mới; API luôn kiểm tra ownership theo JWT.
- Đánh giá chỉ được gửi cho sản phẩm thuộc order item đã giao của chính khách đó.

## Chạy test (trong `apps/api`)

```bash
cp ../../.env.example .env   # thêm DATABASE_URL, REDIS_URL cho test (xem apps/api/.env.example)
npm ci && npx prisma generate
npm test                     # unit
npm run test:e2e             # e2e (Prisma in-memory)
npm run ai-eval              # 20 kịch bản AI, cần DB đã seed
npm run ai-eval -- --live    # chạy với LLM thật
```

## Chạy dev không Docker

```bash
docker compose up -d db redis
cd apps/api && cp .env.example .env
npm ci && npx prisma migrate dev && npx prisma db seed && npm run start:dev
```

## Tạo migration (khi đổi schema — phải commit `apps/api/prisma/migrations/`)

```bash
cd apps/api
npx prisma migrate dev --name init   # lần đầu
npm run db:add-checks                # thêm CHECK + index tìm kiếm
npx prisma migrate dev               # áp dụng
```

## Cấu trúc

```
apps/api/src/modules/  auth users addresses categories products catalog cart
                       orders payments seller admin dashboard notifications
                       realtime audit health ai(llm, tools, eval, prompts)
apps/api/prisma/       schema, seed, sql/checks_and_search.sql
apps/api/docker/       entrypoint.sh, seed-if-empty.js
apps/api/test/         e2e (auth, cart, orders, ai, dashboard, security)
docs/                  INTERFACES.md, TEST_MATRIX.md, tài liệu thiết kế
```

## Hạn chế đã biết

- Thanh toán production chưa cấu hình; MoMo sandbox cần tài khoản test, khóa backend và IPN URL public.
- Tìm kiếm khớp chuỗi con không phân biệt dấu ("sạc" cũng khớp "sách").
- Dashboard tổng hợp trong Node, chưa có cache; throttler/rate limit đơn instance (Redis cho AI rate limit).
- AI chưa có Undo; provider `claude`/`openai` chưa cài đặt.
- E2E chạy trên Prisma in-memory; SQL thật (tìm kiếm, CHECK) chỉ kiểm khi chạy với PostgreSQL.
