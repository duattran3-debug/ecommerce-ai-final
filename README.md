# E-commerce AI — nhóm 3 thành viên

Nền tảng TMĐT đa nhà bán hàng tích hợp AI. Repository gồm backend NestJS và frontend React/Vite.

## Chạy backend

Tại thư mục backend, tạo file .env từ .env.example rồi chạy Docker Compose:

    cd backend
    Copy-Item .env.example .env
    docker compose up --build

API: http://localhost:3000/api/v1  
Swagger: http://localhost:3000/docs

Trong Command Prompt (CMD), dùng lệnh copy .env.example .env thay cho Copy-Item.
Lần đầu, database tự nạp dữ liệu demo: 200 khách hàng, khoảng 760 sản phẩm,
1.200 đơn hàng, gần 4.800 dòng hàng, đánh giá mẫu và dữ liệu thanh toán giả lập. Mọi dữ liệu
đều là dữ liệu tổng hợp; đơn hàng mẫu không trừ tồn kho và không thu tiền thật.

## Chạy frontend

Mở terminal thứ hai tại thư mục frontend:

    cd frontend
    Copy-Item .env.example .env
    npm ci
    npm run dev

Frontend mặc định dùng API tại http://localhost:3000. Nếu dùng CMD, lệnh sao chép mẫu env là copy .env.example .env.

## Tài liệu

- Backend: backend/README.md
- Danh sách API và realtime: backend/docs/INTERFACES.md
- Ma trận kiểm thử: backend/docs/TEST_MATRIX.md
- Frontend: frontend/README.md

Các module demo gồm quản lý sản phẩm/tồn kho, giỏ và đơn đa nhà bán, COD/mock/MoMo sandbox, voucher,
đánh giá đơn đã giao, tracking mã vận đơn, chat khách–shop realtime, thông báo/dashboard và trợ lý AI.
Kết nối hãng vận chuyển thật, thanh toán MoMo production và triển khai cloud cần tài khoản/credentials tương ứng.

## Tạo link demo trên Render

Repository có `render.yaml` để tạo frontend, API, PostgreSQL và Redis cùng lúc. Đưa mã lên GitHub, vào Render
chọn **New → Blueprint**, kết nối repository này và triển khai. Sau khi hai dịch vụ web báo Live, mở URL của
`ecommerce-ai-web`; API health ở `/api/v1/health`, Swagger ở `/docs`. Lần khởi động đầu, API tự chạy migration
và seed dữ liệu demo nếu database chưa có tài khoản.

Blueprint bật AI mock để demo không cần khóa. Muốn dùng Gemini, đặt `LLM_PROVIDER=gemini`, `LLM_API_KEY` và
`LLM_MODEL` trong Environment của dịch vụ API trên Render rồi redeploy. Không đưa khóa vào GitHub.

Blueprint tắt MoMo (`MOMO_ENABLED=false`). Khi có thông tin MoMo sandbox, bật biến này và nhập `MOMO_PARTNER_CODE`,
`MOMO_ACCESS_KEY`, `MOMO_SECRET_KEY` trong Environment dịch vụ API. Tài khoản MoMo phải chấp nhận URL callback
IPN public; chỉ kiểm thử sandbox, không dùng khóa merchant production cho bản demo.

Render gói miễn phí phù hợp để giảng viên thử demo, không phải nơi lưu dữ liệu đồ án lâu dài: dịch vụ có thể ngủ
khi ít truy cập và PostgreSQL miễn phí có thời hạn. Dùng dữ liệu tổng hợp; tải bản sao lưu trước khi hết hạn hoặc
chọn dịch vụ lưu trữ có backup nếu cần giữ dữ liệu ổn định.

## Ghi chú

- Không commit file .env; mỗi môi trường tự tạo từ .env.example và dùng secrets riêng.
- Tài khoản demo chỉ dùng local.
- Thanh toán có COD, mock gateway và tùy chọn MoMo sandbox; giao dịch production cần thông tin merchant production.
- AI đã có giao diện, API, tool tìm sản phẩm/giỏ hàng và adapter Gemini. Mặc định `LLM_PROVIDER=mock`;
  xem `backend/README.md` để bật Gemini bằng secret ở backend.

## Bàn giao phần giao diện

- Mã nguồn giao diện nằm trong `frontend/`.
- Hướng dẫn môi trường, cách chạy, cấu trúc mã nguồn, phạm vi và tiêu chí bàn giao: `HUONG_DAN_LAM_TIEP_FRONTEND.md` (có thêm bản Word cùng tên).
- Hợp đồng API: `backend/docs/INTERFACES.md`; ma trận ca nghiệp vụ: `backend/docs/TEST_MATRIX.md`.
- Cài Node.js 22 và Docker Desktop Compose v2. Chạy backend trong `backend/`, sau đó chạy frontend trong `frontend/`; xem hướng dẫn bàn giao để biết lệnh và tài khoản demo.
- Không commit `.env`, API key hoặc thông tin đăng nhập thật. Dùng `.env.example` làm mẫu cấu hình local.
