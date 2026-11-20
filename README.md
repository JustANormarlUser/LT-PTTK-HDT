# Mini9 Court – Hệ thống quản lý và đặt sân cầu lông / pickleball

Đồ án môn học. Công nghệ: **SQL Server** + **Node.js (Express)** + giao diện **HTML / CSS / JavaScript thuần** (không cần build).

## 1. Hệ thống làm được gì (đúng 4 module trong đề cương)

| Module | Chức năng | File chính |
|---|---|---|
| **1. Tài khoản & phân quyền** | Đăng nhập 2 vai trò (Quản lý / Nhân viên), tài khoản nhân viên do quản lý cấp, đổi mật khẩu. Khách **không cần đăng nhập**, tra cứu lịch sử bằng số điện thoại hoặc email. Quản lý khách hàng, nhật ký thao tác. | `server/routes/module1-taikhoan.js` |
| **2. Sân & đặt sân** | Quản lý sân, loại sân, bảng giá cao điểm / thấp điểm. Lưới sân × giờ. Giữ chỗ tạm có hết hạn, chống đặt trùng (unique index + trigger + transaction). | `server/routes/module2-datsan.js`, `server/services/datSan.js` |
| **3. Thanh toán & thông báo** | Mã QR PayOS theo từng đơn, webhook tự đổi trạng thái đơn, **đặt cọc**, vé điện tử, email xác nhận, hoàn tiền khi hủy. Có chế độ demo giả lập chuyển khoản. | `server/routes/module3-thanhtoan.js`, `server/services/thanhToan.js`, `email.js` |
| **4. POS & thống kê** | Đặt sân tại quầy, nhận khách vãng lai, check-in, **gia hạn giờ chơi**, thu tiền, bán nước, thuê vợt, in hóa đơn. Dashboard doanh thu theo ngày / tháng, tỷ lệ lấp đầy, **biểu đồ giờ cao điểm**, xuất CSV. | `server/routes/module4-pos-thongke.js` |

## 2. Cài đặt và kết nối SQL Server (làm theo thứ tự)

Yêu cầu: **Node.js 18 trở lên**, **SQL Server 2016 trở lên** (bản Express miễn phí đủ dùng) và **SSMS** để chạy file SQL.

### Bước 1. Chuẩn bị SQL Server
1. Mở **SQL Server Configuration Manager** → *SQL Server Network Configuration* → *Protocols for ...* → bật **TCP/IP** → khởi động lại dịch vụ SQL Server.
2. Trong SSMS: chuột phải tên server → *Properties* → *Security* → chọn **SQL Server and Windows Authentication mode** → khởi động lại dịch vụ.
3. Cần một tài khoản SQL (user + mật khẩu) để ứng dụng đăng nhập. **Không bắt buộc phải là `sa`**: xem mục 2b để tự tạo tài khoản riêng bằng một file có sẵn. Ứng dụng chưa hỗ trợ Windows Authentication.
4. Dùng SQL Server Express (tên instance thường là `SQLEXPRESS`) thì bật thêm dịch vụ **SQL Server Browser**.

### Bước 2. Tạo cơ sở dữ liệu
Mở file `database/QuanLyDatSan.sql` trong SSMS rồi bấm **Execute**. File tự tạo database `QuanLyDatSan`, 14 bảng, dữ liệu mẫu (12 sân, bảng giá, sản phẩm, 3 tài khoản).
Chạy lại file sẽ **xóa và tạo lại** toàn bộ dữ liệu.

### Bước 3. Điền địa chỉ kết nối trong file `.env`
```bash
cp .env.example .env      # Windows: copy .env.example .env
```
Mở `.env` và sửa các dòng sau:

| Trường hợp | Điền như sau |
|---|---|
| SQL Server cài mặc định, cùng máy | `DB_SERVER=localhost`, `DB_INSTANCE=` (để trống), `DB_PORT=1433` |
| SQL Server **Express** | `DB_SERVER=localhost`, `DB_INSTANCE=SQLEXPRESS` (khi có instance, cổng được bỏ qua) |
| SQL Server ở máy khác | `DB_SERVER=192.168.x.x` (hoặc tên máy), mở cổng 1433 trên tường lửa |

Còn lại: `DB_NAME=QuanLyDatSan`, `DB_USER=sa`, `DB_PASSWORD=<mật khẩu của bạn>`, và `JWT_SECRET=` một chuỗi ngẫu nhiên từ 32 ký tự:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### Bước 4. Kiểm tra kết nối rồi chạy
```bash
npm install
npm run kiem-tra-db     # báo rõ kết nối được chưa, đủ bảng chưa, sai ở đâu
npm start               # mở http://localhost:3000
```
Lệnh `npm run kiem-tra-db` cho biết chính xác nguyên nhân khi lỗi. Các lỗi hay gặp:

| Thông báo | Nguyên nhân thường gặp |
|---|---|
| `Failed to connect ... ESOCKET / ECONNREFUSED / ETIMEOUT` | Chưa bật TCP/IP, dịch vụ SQL chưa chạy, sai `DB_SERVER`, SQL Express chưa điền `DB_INSTANCE` hoặc chưa bật SQL Server Browser, tường lửa chặn cổng 1433 |
| `Login failed for user` | Sai `DB_USER` / `DB_PASSWORD`, chưa bật chế độ đăng nhập hỗn hợp, hoặc tài khoản `sa` đang bị vô hiệu |
| `Cannot open database "QuanLyDatSan"` | Chưa chạy file `database/QuanLyDatSan.sql` |
| `JWT_SECRET chưa đặt hoặc quá ngắn` | Điền `JWT_SECRET` trong `.env` |

Máy chủ SQL và Node nên cùng múi giờ Việt Nam: mọi mốc thời gian (giữ chỗ, hết hạn, báo cáo) lấy theo đồng hồ SQL Server.

### Tài khoản mẫu (mật khẩu `123456`, hãy đổi sau khi đăng nhập)
`quanly` (Quản lý) · `nv.lan`, `nv.hung` (Nhân viên). Mở `http://localhost:3000`, bấm **Đăng nhập** ở góc dưới menu.

### 2b. Không có tài khoản `sa`: tạo tài khoản riêng cho ứng dụng
1. Mở SSMS, kết nối bằng **Windows Authentication** (cách đăng nhập mặc định, không cần mật khẩu).
2. Chạy `database/QuanLyDatSan.sql`, rồi chạy tiếp `database/tao-tai-khoan-sql.sql`. File thứ hai tạo tài khoản `mini9_app` chỉ có quyền trong database `QuanLyDatSan` (nhớ đổi mật khẩu ở dòng `@MAT_KHAU`).
3. Bật chế độ **SQL Server and Windows Authentication mode** (Bước 1, mục 2) rồi khởi động lại dịch vụ SQL Server.
4. Trong `.env`: `DB_USER=mini9_app` và `DB_PASSWORD=` đúng mật khẩu vừa đặt.

## 2c. Mở và chạy trong Visual Studio Code
1. Cài **Node.js 18+** và **Visual Studio Code**. Giải nén `mini9court.zip`.
2. VS Code: **File → Open Folder…** → chọn thư mục `mini9court` (thư mục chứa `package.json`).
3. Mở Terminal (**Ctrl + `**) và chạy `npm install`.
4. Chép `.env.example` thành `.env` rồi điền thông tin kết nối (Bước 3).
5. Bấm **F5** (hoặc vào *Run and Debug* → "Chạy Mini9 Court"). Cấu hình có sẵn trong `.vscode/launch.json`. Cũng có thể gõ `npm start` trong Terminal.
6. Mở trình duyệt vào `http://localhost:3000`. Dừng server bằng nút Stop (hoặc Ctrl + C).
7. Có thể chạy file SQL ngay trong VS Code thay cho SSMS: cài tiện ích **SQL Server (mssql)** (VS Code sẽ gợi ý), tạo kết nối rồi bấm *Execute*.

Nếu dùng **Visual Studio 2022** (không phải Code): cài workload *Node.js development*, **File → Open → Folder**, rồi chạy `npm install` và `npm start` trong *View → Terminal*.

## 3. Chế độ DEMO và bật PayOS thật

- **Chưa điền khóa PayOS** (mặc định): màn QR hiện mã minh họa và có nút **"Giả lập: khách đã chuyển khoản"**. Bấm nút là hệ thống đi đúng đường xử lý như webhook thật. Chưa điền `SMTP_HOST` thì nội dung email chỉ in ra màn hình console.
- **Bật PayOS thật:** điền `PAYOS_CLIENT_ID`, `PAYOS_API_KEY`, `PAYOS_CHECKSUM_KEY`, đặt `BASE_URL` là địa chỉ công khai có HTTPS, rồi khai báo webhook ở trang quản trị PayOS:
  `https://<tên-miền>/api/thanh-toan/webhook-payos`. Webhook luôn được kiểm tra chữ ký trước khi tin. Xem lịch sử webhook bằng:
  `SELECT TOP 50 * FROM NhatKyWebhook ORDER BY ma_nhat_ky DESC`

## 4. Cấu trúc thư mục

```
database/QuanLyDatSan.sql        toàn bộ cơ sở dữ liệu (14 bảng, trigger, hàm tính giá, view, dữ liệu mẫu)
database/tao-tai-khoan-sql.sql  tạo tài khoản SQL riêng cho ứng dụng (không cần sa)
.vscode/                         cấu hình bấm F5 chạy trong VS Code
server/
  config.js                      CÁC HẰNG SỐ CHỈNH TAY (tỷ lệ cọc, chính sách hoàn tiền, phút giữ chỗ...)
  index.js, ung-dung.js          khởi động máy chủ / dựng ứng dụng
  db.js, tien-ich.js, xac-thuc.js, crud.js
  routes/module1-taikhoan.js     Module 1
  routes/module2-datsan.js       Module 2
  routes/module3-thanhtoan.js    Module 3
  routes/module4-pos-thongke.js  Module 4
  services/datSan.js             THUẬT TOÁN: chia khung giờ, tính giá, giữ chỗ, kho, hủy / hoàn tiền, gia hạn
  services/thanhToan.js          PayOS, webhook, đồng bộ, chế độ demo
  services/email.js, viecNen.js, nhatKy.js
public/                          3 trang HTML cho 3 loại người dùng
  index.html                     KHÁCH (trang chủ, đặt sân, tra cứu đơn, đăng nhập)
  nhan-vien.html                 NHÂN VIÊN (sơ đồ sân, đặt tại quầy, đơn đặt, bán hàng, hoàn tiền)
  quan-ly.html                   QUẢN LÝ (thống kê, sân, bảng giá, sản phẩm, nhân viên, khách hàng, nhật ký)
  css/                           base · layout · components · ma-tran
  js/chung/                      dùng chung: api, giao-dien, dieu-huong, ma-tran, crud, tien-ich, tai-khoan
  js/khach/  js/nhan-vien/  js/quan-ly/     mỗi trang con một file JS
scripts/                         kiểm tra: kiem-tra-db.js, test-logic.js, test-api.js, test-giao-dien.js
```

**Phân vai:** HTML giữ cấu trúc (từng trang con là một `<section>`, hộp thoại là `<dialog>`, dòng lặp lại viết một lần trong `<template>`). JS chỉ xử lý: gọi API, điền dữ liệu, bắt sự kiện, kiểm tra nghiệp vụ. Trong HTML không có `onclick`: nút dùng `data-hanh-dong="ten"` rồi JS đăng ký `HANH_DONG['ten']`.

## 5. Muốn sửa X thì mở file nào

| Yêu cầu | Mở file |
|---|---|
| Đổi tỷ lệ cọc, chính sách hoàn tiền, số phút giữ chỗ | `server/config.js` |
| Đổi màu chủ đạo, font | đầu file `public/css/base.css` (biến `--accent`...) |
| Đổi cách tính giá, thêm quy tắc giá | hàm `fn_GiaGio` trong `database/QuanLyDatSan.sql` |
| Thêm cột vào bảng đơn của nhân viên | `nhan-vien.html` (tiêu đề cột + `<template id="mau-dong-don">`) và `js/nhan-vien/don-dat.js` |
| Thêm ô nhập vào form đặt sân của khách | `index.html` (dialog `hop-thong-tin-dat`), `js/khach/dat-san.js`, `server/routes/module2-datsan.js` |
| Sửa nội dung email / vé điện tử | `server/services/email.js`, `index.html` (dialog `hop-ve`) |
| Thêm nút vào chi tiết đơn của nhân viên | `nhan-vien.html` (dialog `hop-chi-tiet-don`), `js/nhan-vien/chi-tiet-don.js`, API trong `module4-pos-thongke.js` |
| Thêm một trang quản lý mới | thêm `<section class="trang" id="trang-xxx">` + một nút menu trong `quan-ly.html`, tạo `js/quan-ly/xxx.js` với `TRANG['xxx'] = { tai: ... }` |
| Thêm một bảng quản trị kiểu "xem / thêm / sửa" | khai báo trong `server/crud.js` (phía server) và dùng `khoiTaoCrud()` trong `js/chung/crud.js` (phía giao diện), ví dụ `js/quan-ly/san-pham.js` |
| Thêm cột vào một bảng dữ liệu | `database/QuanLyDatSan.sql` rồi sửa câu SQL tương ứng trong `server/` |

## 6. Vòng đời của một đơn

```
Đặt online:   HOLDING (giữ chỗ, chờ thanh toán)
                 ├─ khách trả cọc / trả đủ (webhook) ──────────► CONFIRMED (đã xác nhận, gửi vé qua email)
                 ├─ quá thời gian giữ chỗ ───────────────────► EXPIRED   (sân được nhả)
                 └─ khách hủy ──────────────────────────────► CANCELLED (sân được nhả)
Đặt tại quầy: tạo thẳng ở CONFIRMED (thu tiền sau)

CONFIRMED ──check-in──► CHECKED_IN (đang chơi) ──thanh toán đủ + "Hoàn thành"──► COMPLETED (sân trống)
CONFIRMED ──hủy──────► CANCELLED
Trong lúc CONFIRMED / CHECKED_IN: có thể gia hạn thêm giờ, thêm dịch vụ, thu tiền.
```

Trạng thái thanh toán đi riêng: `PENDING` → `PARTIAL` (đã cọc / trả một phần) → `PAID` → `REFUNDED`.

**Đặt cọc:** `TI_LE_COC_PHAN_TRAM = 30` nghĩa là khách chỉ phải chuyển 30% khi đặt online (không thấp hơn 2.000đ do PayOS yêu cầu); phần còn lại thu tại quầy. Đặt `0` thì khách trả đủ ngay.

**Hủy và hoàn tiền:** hủy trước giờ chơi `HOAN_100_TRUOC_GIO` giờ thì hoàn 100% số tiền đã trả, muộn hơn hoàn `HOAN_PHAN_TRAM_MUON`%. Hệ thống tạo một dòng "chờ hoàn" ở trang Hoàn tiền; nhân viên chuyển / đưa tiền cho khách rồi bấm "Đã hoàn tiền".

## 7. Các câu giảng viên có thể hỏi

**Hai người đặt cùng một sân cùng lúc thì sao?** Có ba lớp bảo vệ: (1) backend kiểm tra và tính giá trong một transaction; (2) unique index `UX_ChiTiet_ChongTrung` không cho hai dòng còn hiệu lực trùng sân + ngày + giờ bắt đầu; (3) trigger `trg_ChiTiet_ChongTrung` kiểm tra khoảng giờ chồng nhau, có khóa `UPDLOCK, HOLDLOCK` để hai giao dịch không lọt qua nhau. Người đến sau nhận thông báo "Sân đã được đặt".

**Giữ chỗ hết hạn hoạt động thế nào?** Đơn mới ở trạng thái `HOLDING` có `het_han_giu_cho`. Việc nền (`services/viecNen.js`) chạy mỗi phút, gọi thủ tục `sp_HetHanGiuCho` để chuyển đơn quá hạn sang `EXPIRED` và nhả sân (`con_hieu_luc = 0`). Lưới chỉ coi giữ chỗ quá hạn là sân trống ngay cả khi việc nền chưa kịp chạy.

**Tại sao nhả sân bằng cờ `con_hieu_luc` mà không xóa dòng?** Chỉ mục chống trùng chỉ tính các dòng còn hiệu lực, nên đặt cờ về 0 là nhả sân, đồng thời giữ lại lịch sử để báo cáo.

**Webhook gửi hai lần thì có ghi tiền hai lần không?** Không. Mỗi `orderCode` PayOS và mỗi mã giao dịch ngân hàng chỉ được ghi một lần (unique index trong bảng `ThanhToan`), và hàm xử lý kiểm tra trạng thái trước khi ghi. Mọi webhook đều được ghi vào `NhatKyWebhook`.

**Làm sao biết webhook là thật?** Mỗi webhook kèm chữ ký HMAC-SHA256 tạo bằng khóa bí mật chỉ quán và PayOS biết. Server tính lại chữ ký và so sánh (`kiemTraChuKyWebhook`); sai chữ ký thì từ chối.

**Phân quyền làm ở đâu?** Ở **server**, mỗi API kiểm tra token và vai trò (`xac-thuc.js`, hàm `yeuCauDangNhap`). Giao diện chỉ ẩn menu cho gọn; gọi thẳng API bằng tài khoản nhân viên vào chỗ của quản lý vẫn bị trả 403.

**Mật khẩu lưu thế nào?** Băm bcrypt, không lưu mật khẩu thô. Thông báo đăng nhập sai luôn là "Sai tên đăng nhập hoặc mật khẩu" để không lộ tên tài khoản nào tồn tại.

**Tại sao không có bảng Khách hàng?** Khách không cần đăng ký, nên danh tính của họ là số điện thoại / email trên đơn. Trang quản lý khách hàng là truy vấn gộp các đơn theo số điện thoại. Nhược điểm: đổi số thì thành khách mới.

**Tra cứu bằng SĐT có an toàn không?** Ai biết số điện thoại của người khác cũng xem được lịch đặt sân của họ. Đây là đánh đổi để khách không phải tạo tài khoản; có giới hạn số lần tra cứu để chống dò. Hướng nâng cấp: xác thực bằng mã OTP gửi qua email.

**Giá tính thế nào khi chơi vắt qua giờ cao điểm?** Mỗi đơn được chia thành các khung 30 phút (`ChiTietDonDat`), mỗi khung tra giá riêng bằng `fn_GiaGio`, nên đoạn 16:30–17:30 được tính nửa giờ giá thường, nửa giờ giá cao điểm.

## 8. Chạy kiểm tra

```bash
npm test              # logic thuần: chia khung giờ, tiền cọc, chữ ký webhook
npm run test:api      # dây nối API với database giả: đường dẫn, phân quyền 401/403, kiểm tra dữ liệu 400
npm run test:giao-dien  # chạy thử cả 3 trang HTML với API giả (bấm nút, gửi form)
npm run test:tat-ca   # chạy cả ba
```
Các bài này không cần SQL Server. Phần chạy thật với SQL Server kiểm tra bằng `npm run kiem-tra-db` và dùng thử trên trình duyệt.

## 9. Giới hạn đã biết và hướng phát triển

- Tra cứu lịch sử chỉ cần SĐT / email (chưa xác thực OTP).
- Ma trận đặt theo ô 1 giờ (CSDL lưu theo mốc 30 phút, nhân viên gia hạn được +30 phút). Bảo trì sân: đặt sân sang "Ngừng hoạt động".
- Hoàn tiền là quy trình có theo dõi nhưng nhân viên chuyển tiền thủ công (không gọi API ngân hàng). Tiền về sau khi đơn đã hết hạn thì hệ thống tự tạo yêu cầu hoàn.
- Việc nền chạy trong tiến trình Node: **chỉ chạy một bản server**.
- Hướng phát triển: mã khuyến mãi, đặt cố định hàng tuần, ca làm việc và chốt két, lịch sử kho, giá ngày lễ, nhắc lịch qua email / SMS, bảo trì sân theo khung giờ.
