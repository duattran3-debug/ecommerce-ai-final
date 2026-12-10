# ShopAI Web (frontend)

Giao diện SPA cho "Nền tảng TMĐT đa nhà bán hàng tích hợp AI" (Đề tài 25). React 18 + Vite + TypeScript, React Router, TanStack Query (dữ liệu máy chủ), Zustand (auth/toast), Axios, Socket.IO client, Bootstrap 5.

## Chạy
Backend phải chạy trước (`docker compose up --build` ở repo backend, API tại http://localhost:3000).

    cp .env.example .env     # VITE_API_URL, VITE_WS_URL
    npm install
    npm run dev              # http://localhost:5173 (đã nằm trong CORS_ORIGIN mẫu)

Kiểm tra: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`.
Docker: `docker build -t shopai-web .` (nginx, cổng 80; ánh xạ 8080 để khớp CORS mẫu: `-p 8080:80`).

Tài khoản demo (mật khẩu `123456`): `admin@shop.test`, `seller1..3@shop.test`, `customer1..5@shop.test`.

## Cấu trúc
    src/
      api/         một file / nhóm endpoint, chỉ gọi HTTP, trả dữ liệu đã bóc `data`
      lib/         http (gắn token, refresh single-flight), errors (code -> tiếng Việt), socket,
                   orderState, validation, format, labels, queryKeys
      store/       auth (phiên đăng nhập), toast
      hooks/       useCart, useRealtime
      components/  UI dùng chung: QueryState (loading/error/empty), Pagination, Modal, ...
      features/    auth, catalog, cart, orders, account, notifications, ai, seller, admin, dashboard
      app/         router, guards (RequireRole), layouts

## Quy tắc nghiệp vụ được thể hiện ở giao diện
| Quy tắc | Cách thực hiện |
|---|---|
| Backend quyết định giá/tồn/thanh toán | `POST /orders` chỉ gửi `addressId` + `paymentMethod`; mọi số tiền lấy từ phản hồi. Phí ship ở checkout chỉ là *dự kiến*. |
| BR-03 không đặt hàng ẩn/hết/shop khóa | Giỏ hiển thị `unavailable` / `insufficientStock`, khóa nút Thanh toán khi `hasIssues`. |
| BR-05 giá/tồn đổi trước khi đặt | Checkout đọc lại giỏ ngay trước khi đặt; nếu tổng tiền khác lúc khách xem thì dừng và yêu cầu xác nhận lại. |
| BR-06 máy trạng thái đơn | `lib/orderState.ts` chỉ hiện nút chuyển hợp lệ; hủy bắt buộc lý do. Backend vẫn là nơi quyết định (409 INVALID_TRANSITION). |
| BR-01/02 sở hữu dữ liệu | UI chỉ gọi endpoint theo vai trò; ID lạ được backend trả 404 và hiển thị thông báo lỗi. |
| BR-07 AI ghi audit | Admin xem tại "Nhật ký hoạt động" (lọc Trợ lý AI, dòng được tô màu). |
| RBAC | `RequireRole` chặn route theo vai trò; chỉ là lớp UI, không thay thế kiểm quyền backend. |
| XSS | Không dùng `dangerouslySetInnerHTML`; mô tả sản phẩm hiển thị dạng văn bản. |
| 3 trạng thái mỗi màn | `QueryState`: đang tải / lỗi có nút Thử lại / trống. |
| Realtime | Socket `/realtime` (token handshake, tự refresh khi bị từ chối); sự kiện làm mới cache đơn, thông báo, giỏ (đồng bộ nhiều tab); reconnect → tải lại thông báo. |
| Phiên | Access token trong bộ nhớ, refresh token trong localStorage, tự refresh khi 401 (một lần cho nhiều request song song). Sau khi admin duyệt shop, user bấm "Vào kênh người bán" để cấp token mang role `seller`. |

## Giới hạn đã biết (cần backend hỗ trợ)
1. **Thanh toán `mock_gateway`**: callback cần chữ ký HMAC bằng `PAYMENT_MOCK_SECRET`; bí mật này không được đưa vào trình duyệt nên frontend không tự "bấm thanh toán thành công". Đơn ở trạng thái chờ; demo bằng `npm run sign-callback` ở backend, trang đơn sẽ tự cập nhật qua socket. Muốn có trang cổng giả lập cần thêm endpoint dev-only ở backend.
2. **Hoàn tác thao tác AI**: backend chưa có `POST /ai/actions/:id/undo` (ghi chú Day 11) nên chưa có nút hoàn tác; giao diện chỉ hiện "AI đã thêm … vào giỏ" kèm liên kết giỏ hàng.
3. P2 (voucher, đánh giá, vận chuyển, chat khách–shop) chưa có ở backend nên chưa làm.
