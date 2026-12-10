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

## Ghi chú
- Không commit file .env; mỗi môi trường tự tạo từ .env.example và dùng secrets riêng.
- Tài khoản demo chỉ dùng local.
- Thanh toán hiện gồm COD và mock gateway; cần tích hợp cổng thanh toán thật theo yêu cầu đồ án.