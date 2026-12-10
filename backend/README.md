# Nền tảng TMĐT đa nhà bán hàng tích hợp AI — Backend (đề tài 25)

NestJS 11 + Prisma 6 + PostgreSQL 16 + Redis 7 + Socket.IO. Trợ lý AI dùng tool-calling (mock hoặc Gemini).

## Yêu cầu
- Docker Desktop (Compose v2). Chạy local không Docker: Node 22, PostgreSQL 16, Redis 7.

## Chạy nhanh (3 lệnh)
```bash
git clone <repo-url> && cd <repo>
cp .env.example .env        # sửa JWT_SECRET, PAYMENT_MOCK_SECRET
docker compose up --build
```
Lần đầu container tự chạy migration và nạp dữ liệu mẫu (chỉ khi bảng `users` rỗng).
Reset toàn bộ dữ liệu: `docker compose down -v`.

- Swagger: http://localhost:3000/docs
- Health: http://localhost:3000/api/v1/health
- Import Postman: *Import → Link* → `http://localhost:3000/docs-json`

## Tài khoản mẫu (mật khẩu `123456`)
| Vai trò | Email |
|---|---|
| Admin | admin@shop.test |
| Seller | seller1@shop.test … seller3@shop.test |
| Customer | customer1@shop.test … customer5@shop.test |

Thử luồng mua: đăng nhập `customer1` → `POST /auth/login` → bấm **Authorize** trong Swagger → thêm giỏ → `POST /orders` → gọi mock callback thanh toán (`npm run sign-callback` để tạo chữ ký) → đăng nhập seller để chuyển trạng thái đơn.

## Biến môi trường (file `.env` ở thư mục gốc)
| Biến | Ý nghĩa | Mặc định |
|---|---|---|
| `JWT_SECRET` | khóa ký JWT (bắt buộc) | — |
| `JWT_EXPIRES_IN` | hạn access token | `15m` |
| `PAYMENT_MOCK_SECRET` | khóa HMAC cho callback thanh toán giả | — |
| `CORS_ORIGIN` | origin frontend, cách nhau bởi dấu phẩy | `http://localhost:5173,http://localhost:8080` |
| `LLM_PROVIDER` | `mock` \| `gemini` | `mock` |
| `LLM_API_KEY`, `LLM_MODEL` | bắt buộc khi `LLM_PROVIDER=gemini` | rỗng |
| `DATABASE_URL`, `REDIS_URL` | compose tự đặt (host `db`, `redis`); chỉ cần khi chạy ngoài Docker | — |

## Bật AI thật
Lấy key tại https://aistudio.google.com/apikey, rồi trong `.env`: `LLM_PROVIDER=gemini`, `LLM_API_KEY=...`, `LLM_MODEL=<tên model Gemini>`; chạy lại `docker compose up -d --build api`. Để mock thì giữ `LLM_PROVIDER=mock` (không cần key). Nếu LLM lỗi, API vẫn trả 200 với câu trả lời "đang bận".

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
- Thanh toán là giả lập (callback ký HMAC), chưa có cổng thật.
- Tìm kiếm khớp chuỗi con không phân biệt dấu ("sạc" cũng khớp "sách").
- Dashboard tổng hợp trong Node, chưa có cache; throttler/rate limit đơn instance (Redis cho AI rate limit).
- AI chưa có Undo; provider `claude`/`openai` chưa cài đặt.
- E2E chạy trên Prisma in-memory; SQL thật (tìm kiếm, CHECK) chỉ kiểm khi chạy với PostgreSQL.
