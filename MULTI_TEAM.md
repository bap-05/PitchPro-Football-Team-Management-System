# Sử dụng PitchPro cho nhiều đội bóng

Một tài khoản đăng nhập có thể tham gia nhiều đội, với vai trò và hồ sơ cầu thủ khác nhau ở mỗi đội. Dữ liệu nghiệp vụ được lấy theo đội đang chọn và quyền thành viên được kiểm tra lại ở từng yêu cầu API.

## Phân quyền ADMIN hệ thống và MANAGER của đội

| Chức năng | ADMIN hệ thống | MANAGER | PLAYER |
| --- | --- | --- | --- |
| Tạo / xóa đội | Có | Không | Không |
| Xem và chọn đội | Tất cả đội còn sử dụng | Đội được phân công | Đội có tư cách thành viên |
| Sửa tên, sân, múi giờ, logo | Tất cả đội | Đội mình | Không |
| Quản lý tài khoản | Tất cả tài khoản tại `/system` | Tài khoản PLAYER trong đội mình | Không |
| Cấp quyền ADMIN / phân công MANAGER | Có | Không | Không |
| Nhật ký | Toàn hệ thống và theo đội | Chỉ đội mình | Không |

- ADMIN mở **Quản trị → Quản lý đội** để xem, tạo, chọn và xóa đội; tab này thay cho form cấu hình Đội bóng cũ. **Tài khoản** quản lý toàn bộ tài khoản và phân công MANAGER, **Nhật ký thay đổi** hiển thị nhật ký hệ thống. Trang `/system` vẫn dùng được khi chưa có đội nào để chọn. Tài khoản MANAGER mới cần được **Phân công đội** để truy cập dữ liệu đội.
- MANAGER mở **Quản trị → Đội bóng** để sửa tên, logo, sân nhà và múi giờ của đội mình; tab **Tài khoản** quản lý cầu thủ trong đội. Không thể tự nâng quyền hoặc chỉnh tài khoản MANAGER/ADMIN. Họ tên/email của tài khoản PLAYER chỉ thuộc một đội có thể được sửa tại đây; tài khoản dùng chung nhiều đội phải do ADMIN hệ thống chỉnh để tránh ảnh hưởng đội khác.
- Quyền ADMIN toàn hệ thống nằm ở `User.systemRole`, độc lập với `TeamMembership.role`. Gán thành viên, mời vào đội hoặc gửi trường `role: ADMIN` vào API của đội không cấp được quyền ADMIN hệ thống. Giá trị ADMIN cũ trong membership được hiểu là MANAGER khi tài khoản không có quyền hệ thống.
- Xóa đội là xóa khỏi sử dụng: ghi `deletedAt`, khóa thành viên, thu hồi lời mời và chặn API của đội kể cả với ADMIN. Dữ liệu lịch sử được giữ trong DB. Xóa tài khoản ghi trạng thái `DELETED`, thu hồi phiên đăng nhập và gỡ tư cách thành viên, giữ liên kết lịch sử; tài khoản đó không thể đăng nhập nữa.
- Trang quản lý đội chỉ tạo tài khoản MANAGER/PLAYER; việc tạo hoặc cấp quyền ADMIN chỉ thực hiện tại Quản trị hệ thống. ADMIN không thể tự khóa/xóa/hạ quyền chính mình; hệ thống giữ ít nhất một ADMIN hoạt động.

Khi nâng cấp database cũ chưa có `systemRole`, chạy một lần trước khi dùng phiên bản mới:

```powershell
npm run migrate:roles:check --prefix pitchpro-backend
npm run migrate:roles --prefix pitchpro-backend
```

Script chỉ xét tài khoản cũ **chưa có trường systemRole**, sao lưu thông tin quyền vào `.tenant-backups/system-roles-*`, nâng ADMIN cũ thành ADMIN hệ thống và gán USER cho tài khoản khác trong transaction. Chạy lại không nâng quyền tài khoản mới hoặc cấp lại quyền đã bị thu hồi.

## Thao tác trên giao diện

1. Đăng nhập, chọn **Chọn đội** trên thanh đầu trang.
2. Với tài khoản ADMIN hệ thống, bấm **Tạo đội mới**, nhập tên đội, sân nhà và múi giờ; hệ thống tạo sẵn mẫu chiến thuật 4-3-3. Sau đó mở **Quản trị hệ thống → Phân công đội** để gán MANAGER.
3. Vào **Quản trị → Mùa giải** để tạo và kích hoạt mùa giải, sau đó thêm cầu thủ, trận đấu và buổi tập.
4. Chuyển đội bằng ô **Chọn đội bóng** trên thanh đầu trang hoặc trang **Chọn đội**. Đội đã chọn được ghi nhớ trong phiên trình duyệt. Dữ liệu và biểu mẫu của đội cũ được xóa khỏi màn hình khi chuyển.
5. Trong **Quản trị → Tài khoản**, dùng **Tạo tài khoản** cho người chưa có tài khoản. Mật khẩu tạm thời là `Abc12345678`; người dùng phải đổi mật khẩu trước khi sử dụng.
6. Dùng **Mời thành viên** cho người đã có tài khoản. Người nhận đăng nhập, mở **Chọn đội**, rồi chấp nhận hoặc từ chối lời mời. Lời mời hiển thị trong ứng dụng, không gửi email, và hết hạn sau 7 ngày. Quản trị viên có thể thu hồi lời mời đang chờ.
7. **Sửa quyền**, **Khóa/Mở khóa** và **Gỡ khỏi đội** chỉ thay đổi thành viên của đội đang chọn. Gỡ thành viên giữ nguyên tài khoản đăng nhập, quyền ở đội khác và lịch sử nghiệp vụ. Không được tự gỡ/khóa/đổi quyền của mình hoặc loại bỏ quản trị viên hoạt động cuối cùng.
8. Đặt lại mật khẩu chỉ áp dụng cho tài khoản do đội tạo và chỉ thuộc đội đó. Tài khoản dùng chung nhiều đội hoặc tài khoản được mời phải tự đổi mật khẩu trong menu tài khoản.

## Cách ly dữ liệu

- Mọi API nghiệp vụ yêu cầu `Authorization: Bearer …` và `X-Team-Id`. Backend kiểm tra thành viên đang hoạt động; không tin vai trò, teamId hoặc playerId gửi trong nội dung yêu cầu.
- `TeamMembership` là nguồn phân quyền theo đội cho người dùng thường. `User.systemRole: ADMIN` cho phép quản trị mọi đội còn sử dụng; trường `User.role` riêng lẻ không cấp quyền hệ thống.
- Cầu thủ có `teamId`; mùa giải, trận đấu, chiến thuật được giới hạn theo đội. Đội hình, diễn biến, chỉ số, lịch tập và điểm danh được truy cập qua trận/mùa giải đã kiểm tra quyền sở hữu.
- Tài khoản hiển thị trong quản trị là các thành viên của đội. Nhật ký, thông báo, phân trang, số chưa đọc và thao tác đánh dấu đã đọc đều có điều kiện đội.
- Hàng đợi thông báo lưu đội phát sinh và kiểm tra lại quyền người nhận khi gửi. Thành viên đã bị khóa/gỡ không nhận thông báo đang chờ của đội đó.
- Phản hồi API đến muộn từ đội cũ không được đưa vào trạng thái giao diện của đội mới. Chuyển đội bị chặn trong khi có thao tác ghi đang xử lý.

## Nâng cấp dữ liệu cũ và chạy ứng dụng

Database Atlas đang cấu hình đã được chuyển bằng script bên dưới. Bản sao trước khi chuyển nằm trong `pitchpro-backend/.tenant-backups/`; thư mục này bị loại khỏi Git và chứa dữ liệu nhạy cảm.

Khi nâng cấp một database đơn đội khác, dừng phiên bản cũ trước khi chuyển:

```powershell
cd pitchpro-backend
npm run migrate:teams:check
npm run migrate:teams
npm start
```

Script kiểm tra quyền sở hữu, sao lưu, cập nhật trong transaction và giữ nguyên ID. Nó không tự đoán dữ liệu thuộc đội nào nếu database cũ đã có nhiều đội. Chạy lại sau khi chuyển thành công một đội sẽ không tạo dữ liệu trùng. Backend kiểm tra dữ liệu đã được chuyển trước khi mở cổng phục vụ.

Frontend khi phát triển:

```powershell
npm run dev --prefix pitchpro-frontend
```

Trên Render, cần triển khai cùng phiên bản backend và frontend; thay đổi trên workspace không tự cập nhật dịch vụ Render. Dùng build command trong `DEPLOY.md`, giữ nguyên các biến môi trường Atlas và Cloudinary đang dùng.

## Kiểm thử

Kiểm thử dùng database có tên ngẫu nhiên `pitchpro_test_<hex>` rồi dọn đúng database đó. Nên dùng MongoDB replica set riêng trên máy cho các lệnh sau:

```powershell
cd pitchpro-backend
$env:MONGODB_URI='mongodb://127.0.0.1:27180/pitchpro_tenant_test?replicaSet=tenantTestRs'
npm test

$env:TEST_MONGODB_URI=$env:MONGODB_URI
npm run test:teams:browser
```

Kiểm thử trình duyệt tự chạy backend trên cổng 5012 và Vite trên 5182; cần để trống hai cổng. Trên Windows mặc định dùng Chrome tại `C:/Program Files/Google/Chrome/Application/chrome.exe`; có thể đặt `CHROME_PATH` để đổi đường dẫn. Ảnh kiểm tra nằm trong `.tenant-artifacts/`, không đưa lên Git.

Các trường hợp kiểm tra gồm tạo/chọn đội, quyền khác nhau ở hai đội, truy cập bằng ID đội khác, mời và chấp nhận, tạo tài khoản, đổi quyền, khóa/gỡ thành viên, thông báo/nhật ký, phân trang và số chưa đọc, worker thử lại, migration không mất dữ liệu, tải lại trang và giao diện điện thoại.
