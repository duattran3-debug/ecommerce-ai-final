# Hướng dẫn làm tiếp frontend — Đồ án 25

Repo chuẩn: `ecommerce-ai-final/`. Phạm vi: hoàn thiện giao diện và tích hợp frontend hiện có với backend, không tạo ứng dụng rời.

Tài liệu này hướng dẫn nhóm tiếp tục hoàn thiện frontend của nền tảng thương mại điện tử đa nhà bán tích hợp AI. Mã nguồn chuẩn nằm trong thư mục ecommerce-ai-final. Frontend hiện đã có nhiều màn hình và luồng nghiệp vụ; nhiệm vụ là chạy bản hiện tại, đối chiếu yêu cầu, thống nhất thiết kế, hoàn thiện giao diện và kiểm tra tích hợp. Không bắt đầu một ứng dụng rời rồi bỏ phần mã đang có.

## 1. Gói mã nguồn và mục tiêu bàn giao

Giải nén gói và mở thư mục ecommerce-ai-final. Đây là một repo đầy đủ gồm frontend, backend và tài liệu. Tài liệu quan trọng nhất là backend/docs/INTERFACES.md (hợp đồng API), backend/docs/TEST_MATRIX.md (ca nghiệp vụ cần giữ), frontend/README.md (cấu trúc giao diện) và README.md ở thư mục gốc (cách chạy toàn dự án). Tài liệu thiết kế hệ thống nằm trong backend/docs nếu cần đọc nghiệp vụ tổng thể.

Gói gửi đội không kèm .git, node_modules, dist hoặc .env thật. .env.example được giữ lại. Gói ZIP bàn giao cũ có tên ecommerce-ai-frontend-handoff-20261209-224548.zip chỉ chứa backend và ghi rõ chưa có frontend; đừng dùng gói cũ làm nguồn chính.

## 2. Cài phần mềm và môi trường

| Thành phần | Cần dùng | Ghi chú |
| --- | --- | --- |
| Windows 10/11 | Máy phát triển của nhóm | Các lệnh dưới đây viết cho PowerShell trên Windows. |
| Docker Desktop + Docker Compose v2 | Bắt buộc để chạy backend, PostgreSQL và Redis | Mở Docker Desktop và chờ trạng thái Engine running. Không cần cài PostgreSQL hoặc Redis riêng. |
| Node.js 22 LTS và npm | Bắt buộc cho frontend; backend cũng dùng Node 22 trong Docker | npm đi kèm Node.js. Dùng npm ci theo package-lock.json. |
| VS Code hoặc IDE tương đương | Để sửa mã nguồn | Mở thư mục ecommerce-ai-final; làm việc trong frontend/src. |
| Chrome, Edge hoặc Firefox hiện đại | Để xem và kiểm tra giao diện | Frontend chạy local tại localhost:5173. |
| Git, Postman/Insomnia | Tùy chọn | Git hữu ích nếu nhóm nhận repo qua Git. Swagger có sẵn nên Postman không bắt buộc. |

### Ngôn ngữ và công nghệ trong dự án

| Phần | Ngôn ngữ / công nghệ | Dùng để |
| --- | --- | --- |
| Frontend | TypeScript, React 18, Vite 6 | Giao diện SPA và công cụ phát triển local. |
| Điều hướng và dữ liệu | React Router 6, TanStack Query 5, Zustand 5 | Route theo vai trò, dữ liệu máy chủ, trạng thái phiên và thông báo. |
| Kết nối dịch vụ | Axios, Socket.IO Client | REST API, làm mới token và cập nhật realtime. |
| Giao diện nền | Bootstrap 5.3, CSS | Lưới responsive và kiểu dáng; có thể xây design system trên nền hiện có. |
| Backend | TypeScript, NestJS 11, Prisma 6 | API, nghiệp vụ, xác thực và truy cập dữ liệu. |
| Dịch vụ dữ liệu | PostgreSQL 16, Redis 7 | Cơ sở dữ liệu và bộ đếm giới hạn AI; chạy trong Docker Compose. |

## 3. Chạy dự án lần đầu

Chạy hai phần bằng hai cửa sổ terminal riêng. Backend phải khỏe trước khi frontend tải dữ liệu thật.

### Terminal 1: backend, database và Redis

```powershell
cd ecommerce-ai-final/backend
Copy-Item .env.example .env
docker compose up --build
```

Chỉ chạy lệnh Copy-Item khi máy chưa có backend/.env. File .env là cấu hình riêng của máy; không commit hoặc gửi file này. Cấu hình mẫu dùng AI mock, MoMo tắt và dữ liệu tổng hợp. Lần chạy đầu Docker tải image, cài thư viện, áp dụng migration và có thể nạp dữ liệu demo.

Chờ container db và redis báo healthy, api báo healthy. Kiểm tra API bằng http://localhost:3000/api/v1/health; kết quả bình thường là status=ok và db=up. Mở Swagger tại http://localhost:3000/docs để xem endpoint và schema.

### Terminal 2: frontend

```powershell
cd ecommerce-ai-final/frontend
Copy-Item .env.example .env
npm ci
npm run dev
```

Chỉ sao chép .env.example nếu frontend/.env chưa tồn tại. Vite sẽ in địa chỉ local, mặc định http://localhost:5173. Mở địa chỉ đó bằng trình duyệt. VITE_API_URL mặc định đã gồm /api/v1; VITE_WS_URL trỏ tới backend Socket.IO. Nếu đổi cổng frontend, thêm origin mới vào CORS_ORIGIN trong backend/.env rồi khởi động lại API.

### Tắt hoặc khởi động lại

Để dừng frontend, nhấn Ctrl+C ở terminal chạy Vite. Để dừng các container, mở terminal backend và chạy docker compose down. Lệnh này giữ dữ liệu database. Không chạy docker compose down -v trừ khi muốn xóa hẳn volume và toàn bộ dữ liệu demo.

## 4. Tài khoản demo và chế độ AI

Mật khẩu chung cho tài khoản seed là 123456. Dùng customer1@shop.test để thử mua hàng và trợ lý AI, seller1@shop.test để thử giao diện người bán, admin@shop.test để thử quản trị. Tài khoản demo chỉ dùng local.

AI hiện chạy LLM_PROVIDER=mock theo backend/.env.example. Vì vậy chat trả lời mẫu; nó không phải mô hình Gemini đang sinh câu trả lời tự do. Endpoint AI chỉ cho vai trò customer, nên hãy đăng nhập tài khoản customer khi kiểm tra. Muốn dùng Gemini thật, người quản trị môi trường phải tự đặt LLM_PROVIDER=gemini, LLM_API_KEY và LLM_MODEL trong backend/.env rồi dựng lại API. Không đưa API key vào frontend, repo, ảnh chụp hoặc tin nhắn nhóm.

MoMo đang tắt mặc định và chỉ dùng sandbox sau khi có tài khoản test, khóa và URL IPN công khai. mock_gateway cần backend ký callback; frontend không được tự xác nhận thanh toán. Vận chuyển hiện chỉ lưu hãng vận chuyển và mã tracking do seller nhập; chưa tích hợp hãng giao hàng thật. Chưa có chức năng hoàn tác thao tác AI.

## 5. Bản đồ mã nguồn frontend

| Đường dẫn tương đối | Vai trò trong ứng dụng |
| --- | --- |
| frontend/src/app/router.tsx | Danh sách route và trang theo nhóm khách, seller, admin. |
| frontend/src/features/ | Các màn hình nghiệp vụ: auth, catalog, cart, orders, account, AI, seller, admin, notifications, chats. |
| frontend/src/api/ | Các hàm gọi API theo miền nghiệp vụ. Giữ lớp này gọn; không đặt logic giao diện ở đây. |
| frontend/src/lib/http.ts, config.ts, tokens.ts | Axios client, base URL, access/refresh token và xử lý phiên hết hạn. |
| frontend/src/lib/orderState.ts, errors.ts, labels.ts | Luật trạng thái đơn, chuyển lỗi backend sang thông báo và nhãn tiếng Việt. |
| frontend/src/components/ | Thành phần dùng chung như modal, pagination, trạng thái truy vấn, product card và badge. |
| frontend/src/hooks/ và store/ | Logic cart/realtime và trạng thái auth/toast dùng chung. |
| frontend/src/styles.css | Kiểu bổ sung hiện có. Tập trung hệ thống màu, chữ, khoảng cách và breakpoint tại đây hoặc trong cấu trúc CSS nhóm thống nhất. |

## 6. Các màn hình cần rà soát và hoàn thiện

| Vai trò | Màn hình / luồng phải kiểm tra |
| --- | --- |
| Khách chưa đăng nhập | Trang chủ; danh sách và lọc sản phẩm; chi tiết sản phẩm và đánh giá; đăng ký; đăng nhập. |
| Khách hàng | Giỏ; địa chỉ; checkout; danh sách/chi tiết đơn; thông báo; chat với shop; tài khoản; đăng ký bán hàng; widget AI. |
| Người bán | Dashboard; hồ sơ shop; danh sách/tạo/sửa sản phẩm; danh sách đơn và cập nhật trạng thái/tracking; chat. |
| Quản trị viên | Dashboard; duyệt người bán; quản lý người dùng; danh mục; nhật ký audit. |

Bắt đầu bằng cách đăng nhập từng vai trò và ghi lại: trang nào đã đủ chức năng, chỗ nào còn lỗi, chỗ nào chỉ cần redesign. Đừng viết lại một màn hình trước khi xác định API, route và component hiện có. Giữ route trong router.tsx trừ khi có lý do UX rõ ràng; nếu đổi, cập nhật liên kết, điều hướng sau đăng nhập và guard.

## 7. Quy tắc nghiệp vụ frontend phải giữ

- **Giá và tồn kho: **Backend là nguồn chính thức. Frontend không tự tính lại giá cuối hoặc khẳng định tồn còn; checkout đọc lại cart trước khi tạo đơn. Phí ship trên UI chỉ là ước tính.
- **Checkout: **POST /orders chỉ gửi addressId và paymentMethod theo hợp đồng hiện có; không gửi giá hoặc danh sách sản phẩm do trình duyệt tự quyết. Nếu tổng tiền thay đổi, yêu cầu khách xem lại.
- **Giỏ hàng: **Hiện rõ sản phẩm ẩn/ngừng bán hoặc thiếu tồn; khóa checkout khi có vấn đề. Không âm thầm loại dòng hàng hoặc đổi số lượng.
- **Trạng thái đơn: **Chỉ đưa ra hành động hợp lệ theo state machine trong lib/orderState.ts. Hủy đơn cần lý do. Backend vẫn xác nhận chuyển trạng thái cuối cùng.
- **Vai trò và dữ liệu riêng tư: **Ẩn/chặn route theo customer, seller, admin nhưng xem đó là trải nghiệm UI; backend mới là lớp phân quyền. Không hiển thị đơn, địa chỉ, chat hay thông tin của tài khoản khác.
- **Đánh giá: **Chỉ hiển thị form đánh giá khi backend cho biết khách đủ điều kiện, gắn với sản phẩm đã mua và đơn đã giao.
- **Đăng nhập: **Dùng auth store, tokens và interceptor hiện tại. Access token nằm trong bộ nhớ, refresh token do client hiện tại quản lý; 401 chỉ refresh một lần cho các request song song.
- **Realtime: **Kết nối namespace /realtime bằng access token ở handshake. Không gửi lệnh nghiệp vụ hoặc tự chọn room qua socket. Khi reconnect, tải lại notifications.
- **AI và an toàn nội dung: **Dùng API AI hiện có; giới hạn tin nhắn 1.000 ký tự. Hiển thị lỗi lịch sự; không render nội dung do người dùng/AI sinh bằng dangerouslySetInnerHTML.
- **Mọi màn dữ liệu: **Thiết kế đủ loading, error có nút thử lại, empty state và success feedback. Form phải khóa gửi lặp và hiển thị lỗi theo trường khi backend trả validation.

## 8. Thứ tự làm việc và tiêu chí hoàn thành

1. **Chạy baseline: **Mở các màn hình hiện có bằng tài khoản demo; xác nhận API health và ghi lại lỗi thật trước khi sửa.
2. **Chốt thiết kế: **Đề xuất một bộ màu, typography, spacing, button/input/card/modal, navigation và breakpoint; áp dụng nhất quán cho desktop, tablet và mobile.
3. **Hoàn thiện theo luồng: **Ưu tiên xem sản phẩm → chi tiết → giỏ → checkout → đơn hàng; sau đó seller và admin. Làm component dùng lại trước khi nhân bản kiểu dáng.
4. **Tích hợp sớm: **Dùng dữ liệu API thật sau khi backend chạy. Nếu cần fixture để thiết kế, để tách biệt và xóa hoặc gắn nhãn rõ trước khi bàn giao; không để fixture giả làm dữ liệu production.
5. **Rà soát và bàn giao: **Chạy các lệnh kiểm tra, kiểm tra màn hình nhỏ, ghi rõ file đã đổi, điểm còn thiếu và cách xem từng role.

Hoàn tất khi các luồng chính hoạt động với backend thật; route theo role đúng; không có lỗi TypeScript/lint/test/build; giao diện không vỡ ở mobile; tất cả trang dữ liệu có loading/error/empty; không có secret trong frontend; README cập nhật hướng dẫn cài/chạy; nhóm bàn giao ảnh chụp desktop và mobile.

### Lệnh kiểm tra frontend trước khi gửi lại

```powershell
npm run typecheck
npm run lint
npm test
npm run build
```

## 9. Phạm vi nộp lại

- **Mã nguồn: **commit hoặc gửi lại thư mục frontend/ trong repo ecommerce-ai-final; không tạo một thư mục web/web thứ hai.
- **README frontend: **cập nhật biến môi trường, lệnh chạy, route/role và các giới hạn còn lại.
- **Bằng chứng giao diện: **ảnh chụp trang chủ, sản phẩm, checkout, seller, admin ở desktop và mobile; kèm tài khoản demo tương ứng.
- **Báo cáo ngắn: **các chức năng đã hoàn thành, lệnh kiểm tra và kết quả, vấn đề còn lại, mọi API/backend cần thay đổi.

Nếu nhóm gặp lỗi API, trước hết so URL trong VITE_API_URL, trạng thái /api/v1/health, CORS_ORIGIN và Swagger. Nếu backend thiếu endpoint hoặc trả dữ liệu khác tài liệu, ghi rõ route, request, response và ảnh lỗi rồi thống nhất với người phụ trách backend; không tự đoán schema.
