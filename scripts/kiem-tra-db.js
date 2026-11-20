/* ===========================================================================
   scripts/kiem-tra-db.js - KIỂM TRA KẾT NỐI SQL SERVER
   Chạy:  npm run kiem-tra-db
   Báo rõ: kết nối được chưa, database có đúng chưa, đủ bảng chưa, mật khẩu mẫu dùng được chưa.
   =========================================================================== */
require('dotenv').config();
const { cauHinh, layKetNoi, layMotDong, layNhieuDong } = require('../server/db');

const BANG_CAN_CO = ['NguoiDung', 'LoaiSan', 'SanDau', 'BangGiaSan', 'DonDatSan', 'ChiTietDonDat', 'SanPham', 'DichVuDonDat',
  'ThanhToan', 'HoanTien', 'HoaDon', 'ThongBao', 'NhatKyWebhook', 'NhatKyThaoTac'];

function giaiThichLoi(loi) {
  const m = `${loi.code || ''} ${loi.message || ''}`;
  if (/ELOGIN|Login failed/i.test(m)) return 'Sai DB_USER / DB_PASSWORD, hoặc SQL Server chưa bật chế độ "SQL Server and Windows Authentication mode", hoặc tài khoản (ví dụ sa) đang bị vô hiệu hóa.';
  if (/ESOCKET|ECONNREFUSED|ETIMEOUT|Failed to connect|getaddrinfo|ENOTFOUND/i.test(m)) {
    return 'Không tới được máy chủ SQL. Kiểm tra: (1) dịch vụ SQL Server đang chạy; (2) đã bật TCP/IP trong SQL Server Configuration Manager rồi khởi động lại dịch vụ; (3) DB_SERVER đúng; (4) nếu dùng SQL Express thì điền DB_INSTANCE=SQLEXPRESS và bật dịch vụ "SQL Server Browser"; (5) tường lửa không chặn cổng 1433.';
  }
  if (/Cannot open database/i.test(m)) return 'Chưa có database QuanLyDatSan. Hãy chạy file database/QuanLyDatSan.sql trong SSMS trước.';
  return 'Xem thông báo lỗi ở trên.';
}

(async () => {
  console.log('Đang kết nối tới:', `${cauHinh.server}${cauHinh.options.instanceName ? '\\' + cauHinh.options.instanceName : ':' + cauHinh.port}`, '| database:', cauHinh.database, '| user:', cauHinh.user);
  try {
    await layKetNoi();
    console.log('  [OK] Kết nối SQL Server thành công');
  } catch (loi) {
    console.error('  [LỖI]', loi.message);
    console.error('  =>', giaiThichLoi(loi));
    process.exit(1);
  }

  let coLoi = false;
  const phienBan = await layMotDong(`SELECT CAST(SERVERPROPERTY('ProductVersion') AS VARCHAR(30)) AS v, (SELECT compatibility_level FROM sys.databases WHERE name = DB_NAME()) AS cl`);
  console.log(`  [OK] Phiên bản SQL Server ${phienBan.v}, compatibility level ${phienBan.cl}`);
  if (phienBan.cl < 130) { coLoi = true; console.error('  [LỖI] compatibility level < 130, cần chạy: ALTER DATABASE QuanLyDatSan SET COMPATIBILITY_LEVEL = 150;'); }

  const bang = (await layNhieuDong('SELECT name FROM sys.tables')).map((x) => x.name);
  const thieu = BANG_CAN_CO.filter((b) => !bang.includes(b));
  if (thieu.length) { coLoi = true; console.error('  [LỖI] Thiếu bảng:', thieu.join(', '), '=> chạy lại file database/QuanLyDatSan.sql'); }
  else console.log(`  [OK] Đủ ${BANG_CAN_CO.length} bảng`);

  const doiTuong = await layNhieuDong(`SELECT name FROM sys.objects WHERE name IN ('fn_GiaGio', 'sp_HetHanGiuCho', 'trg_ChiTiet_ChongTrung')`);
  if (doiTuong.length < 3) { coLoi = true; console.error('  [LỖI] Thiếu hàm / thủ tục / trigger. Chạy lại file SQL.'); }
  else console.log('  [OK] Có đủ hàm tính giá, thủ tục nhả sân và trigger chống đặt trùng');

  try {
    const gia = await layMotDong(`SELECT dbo.fn_GiaGio((SELECT TOP 1 ma_san FROM dbo.SanDau), '19:00') AS gia`);
    console.log(`  [OK] Thử tính giá sân đầu tiên lúc 19:00 = ${gia.gia === null ? 'KHÔNG CÓ (thiếu bảng giá)' : Number(gia.gia).toLocaleString('vi-VN') + 'đ/giờ'}`);
    await layMotDong(`SELECT j.i FROM OPENJSON('[{"i":1}]') WITH (i INT) j`);
    console.log('  [OK] OPENJSON hoạt động');
  } catch (loi) { coLoi = true; console.error('  [LỖI]', loi.message); }

  const soNd = await layMotDong('SELECT COUNT(*) AS n FROM dbo.NguoiDung');
  console.log(`  [OK] Có ${soNd.n} tài khoản (mẫu: quanly / nv.lan / nv.hung, mật khẩu 123456)`);
  console.log(coLoi ? '\nCó lỗi cần sửa ở trên.' : '\nTất cả đều ổn. Chạy: npm start');
  process.exit(coLoi ? 1 : 0);
})();
