# Triển khai PitchPro trên Render và MongoDB Atlas

Ứng dụng được cấu hình chạy frontend và API trên cùng một Render Web Service. MongoDB Atlas lưu dữ liệu; Cloudinary lưu ảnh cầu thủ và logo.

## 1. Chuẩn bị dịch vụ

1. Trên MongoDB Atlas, tạo cluster, tạo Database User có quyền đọc/ghi database `pitchpro`, và cấu hình Network Access để máy dùng chuyển dữ liệu cùng Render kết nối được. Render có địa chỉ IP outbound thay đổi theo dịch vụ; kiểm tra tài liệu Render trước khi chọn danh sách IP. Nếu dùng `0.0.0.0/0`, bảo vệ database bằng tài khoản riêng và mật khẩu mạnh.
2. Trong Atlas, chọn **Connect → Drivers**, lấy chuỗi `mongodb+srv://...` và chỉ định database `/pitchpro` trước dấu `?`. Mã hóa các ký tự đặc biệt trong username/password theo định dạng URI.
3. Trên Cloudinary, lấy Cloud name, API key và API secret từ trang quản lý tài khoản.

Không đưa chuỗi kết nối, mật khẩu hoặc API secret lên Git hay gửi qua chat. Mỗi môi trường nên dùng các secret JWT ngẫu nhiên riêng.

## 2. Chuyển dữ liệu đang có

1. Sao lưu MongoDB và thư mục `pitchpro-backend/uploads` trước khi chuyển. Dừng backend và không sửa dữ liệu cục bộ trong suốt quá trình sao chép.
2. Tạo `pitchpro-backend/.env.migration` dựa trên `.env.migration.example`, điền URI Atlas và thông tin Cloudinary. File này được Git bỏ qua. `.env` hiện tại phải tiếp tục trỏ tới MongoDB cục bộ.
3. Đảm bảo database đích Atlas **chưa có collection nào**. Chạy trong `pitchpro-backend`:

   ```powershell
   node src/scripts/migrateToAtlas.js
   ```

Script sao chép các collection, ID, chỉ mục và ảnh cục bộ được hồ sơ tham chiếu; không xóa hay sửa dữ liệu gốc. Các phiên đăng nhập cũ không được chuyển. Khi script lỗi sau khi đã ghi một phần, kiểm tra database đích trước khi chạy lại; script sẽ không ghi đè database đã có collection.

4. Kiểm tra số cầu thủ, trận, đội hình, buổi tập, ảnh và tài khoản trên bản Atlas trước khi dùng chính thức. Dữ liệu mới thay đổi ở máy cục bộ sau lần chuyển sẽ không tự đồng bộ lên Atlas.

## 3. Tạo Render service

Đưa bản code cần triển khai lên GitHub sau khi kiểm tra các thay đổi và bảo đảm không có file bí mật được theo dõi. Trong Render, tạo **Blueprint** từ repository và chọn đúng nhánh. `render.yaml` sẽ cài dependencies, build frontend và chạy backend. Nhập biến `MONGODB_URI` (URI Atlas), `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` trong màn hình cấu hình Render. Các JWT secret được Render tạo tự động. Không đặt `VITE_API_BASE_URL` khi dùng cấu hình cùng tên miền này.

Sau khi deploy, kiểm tra trang `/api/v1/health`, đăng nhập, tải lại một đường dẫn chi tiết và thử tạo dữ liệu/ảnh trên môi trường mới. Xác nhận ảnh cũ hiển thị. Chỉ thông báo website đã sẵn sàng sau khi các bước này thành công.

Render Free có thể ngủ sau thời gian không có truy cập. Ảnh không được lưu trên filesystem tạm của Render; upload production yêu cầu cấu hình Cloudinary. Nếu Render không chạy, các job thông báo sẽ chờ service khởi động lại.
