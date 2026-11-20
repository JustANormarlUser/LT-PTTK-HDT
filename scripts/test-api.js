/* ===========================================================================
   Kiểm tra "dây nối" của API với database GIẢ (không cần SQL Server): đường dẫn đúng chưa,
   phân quyền 401 / 403 đúng chưa, kiểm tra dữ liệu đầu vào (400) đúng chưa. Chạy: npm run test:api
   (Các câu SQL thật chỉ chạy được trên SQL Server: dùng  npm run kiem-tra-db  để kiểm tra.)
   =========================================================================== */
process.env.JWT_SECRET = 'x'.repeat(40);
process.env.PAYOS_CHECKSUM_KEY = 'khoa-kiem-thu';
const jwt = require('jsonwebtoken');
const db = require('../server/db');

let vaiTroHienTai = 'ADMIN';
db.layNhieuDong = async () => [];
db.thucThi = async () => 1;
db.layMotDong = async (cauSql) => {
  if (/FROM dbo\.NguoiDung WHERE ma_nguoi_dung = @id AND dang_hoat_dong = 1/.test(cauSql)) return { id: 1, ten_dang_nhap: 'a', ho_ten: 'A', vai_tro: vaiTroHienTai };
  if (/COUNT\(\*\) AS n FROM dbo\.DonDatSan/.test(cauSql)) return { n: 0 };
  return null;
};
const app = require('../server/ung-dung');

let soKiemTra = 0;
const loi = [];
const kiemTra = (dieuKien, ten) => { soKiemTra++; console.log((dieuKien ? '  ✓ ' : '  ✗ ') + ten); if (!dieuKien) loi.push(ten); };

(async () => {
  const server = app.listen(0);
  const goc = `http://localhost:${server.address().port}`;
  const token = jwt.sign({ id: 1 }, process.env.JWT_SECRET, { expiresIn: '1h' });
  const goi = async (phuongThuc, duongDan, body, coToken = false) => {
    const r = await fetch(goc + duongDan, {
      method: phuongThuc,
      headers: { 'Content-Type': 'application/json', ...(coToken ? { Authorization: 'Bearer ' + token } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { ma: r.status, dl: await r.json().catch(() => null), tieuDe: r.headers };
  };

  let r = await goi('GET', '/api/cau-hinh');
  kiemTra(r.ma === 200 && r.dl.ten_quan && r.dl.ti_le_coc !== undefined && r.dl.che_do_demo === true, 'GET /api/cau-hinh trả cấu hình quán');
  r = await goi('GET', '/api/khong-co-api');
  kiemTra(r.ma === 404, 'API không tồn tại trả 404');

  r = await goi('GET', '/api/quan-ly/san');
  kiemTra(r.ma === 401, 'quản lý: không có token -> 401');
  r = await goi('GET', '/api/quay/so-do');
  kiemTra(r.ma === 401, 'quầy: không có token -> 401');
  vaiTroHienTai = 'STAFF';
  r = await goi('GET', '/api/quan-ly/san', null, true);
  kiemTra(r.ma === 403, 'nhân viên gọi API quản lý -> 403');
  r = await goi('GET', '/api/quan-ly/nhan-vien', null, true);
  kiemTra(r.ma === 403, 'nhân viên không xem được danh sách tài khoản -> 403');
  r = await goi('GET', '/api/quay/so-do', null, true);
  kiemTra(r.ma === 200 && Array.isArray(r.dl), 'nhân viên gọi API quầy -> 200');
  vaiTroHienTai = 'ADMIN';
  r = await goi('GET', '/api/quan-ly/san', null, true);
  kiemTra(r.ma === 200, 'quản lý gọi API quản lý -> 200');
  r = await goi('GET', '/api/quan-ly/thong-ke?tu=2026-02-30&den=2026-03-01', null, true);
  kiemTra(r.ma === 400, 'thống kê với ngày sai -> 400');
  r = await goi('GET', '/api/quan-ly/thong-ke/xuat-csv?tu=2026-03-02&den=2026-03-01', null, true);
  kiemTra(r.ma === 400, 'thống kê với khoảng ngày ngược -> 400');

  r = await goi('POST', '/api/tai-khoan/dang-nhap', {});
  kiemTra(r.ma === 400 && r.dl.thong_bao, 'đăng nhập thiếu dữ liệu -> 400');
  r = await goi('GET', '/api/tai-khoan/toi', null, true);
  kiemTra(r.ma === 200 && r.dl.nguoi_dung.vai_tro === 'ADMIN', 'GET /tai-khoan/toi trả người dùng hiện tại');
  r = await goi('POST', '/api/tai-khoan/doi-mat-khau', { mat_khau_cu: 'x', mat_khau_moi: 'ngan' }, true);
  kiemTra(r.ma === 400, 'đổi mật khẩu quá ngắn -> 400');
  r = await goi('POST', '/api/quan-ly/nhan-vien', { ten_dang_nhap: 'a b', ho_ten: 'X' }, true);
  kiemTra(r.ma === 400, 'tên đăng nhập chứa dấu cách -> 400');

  r = await goi('GET', '/api/luoi?ngay=hom-nay');
  kiemTra(r.ma === 400, 'lưới với ngày sai -> 400');
  r = await goi('POST', '/api/dat-san', { khach: { ten: 'A', sdt: '123', email: 'a@b.c' }, khoang: [] });
  kiemTra(r.ma === 400 && /điện thoại/.test(r.dl.thong_bao), 'đặt sân với số điện thoại sai -> 400');
  r = await goi('POST', '/api/dat-san', { khach: { ten: 'A', sdt: '0912345678', email: 'khong-phai-email' }, khoang: [] });
  kiemTra(r.ma === 400 && /Email/i.test(r.dl.thong_bao), 'đặt sân với email sai -> 400');
  r = await goi('POST', '/api/dat-san', { khach: { ten: 'A', sdt: '0912345678', email: 'a@b.vn' }, khoang: [] });
  kiemTra(r.ma === 400, 'đặt sân không chọn khung giờ nào -> 400');
  r = await goi('GET', '/api/dat-san/MN1?sdt=0912345678');
  kiemTra(r.ma === 404, 'xem vé của đơn không tồn tại -> 404');
  r = await goi('GET', '/api/tra-cuu');
  kiemTra(r.ma === 400, 'tra cứu không có thông tin liên hệ -> 400');
  r = await goi('GET', '/api/tra-cuu?lien_he=abc');
  kiemTra(r.ma === 400, 'tra cứu với thông tin không phải SĐT / email -> 400');
  r = await goi('GET', '/api/tra-cuu?lien_he=0912345678');
  kiemTra(r.ma === 200 && Array.isArray(r.dl), 'tra cứu bằng SĐT hợp lệ -> 200');
  r = await goi('POST', '/api/thanh-toan/webhook-payos', { code: '00', data: { orderCode: 1, amount: 1 }, signature: 'sai' });
  kiemTra(r.ma === 400, 'webhook sai chữ ký -> 400');
  r = await goi('POST', '/api/quay/don', { khoang: [] }, true);
  kiemTra(r.ma === 400, 'tạo đơn tại quầy không có khung giờ -> 400');
  r = await goi('POST', '/api/quay/ban-hang', { hang: [] }, true);
  kiemTra(r.ma === 400, 'bán hàng với giỏ trống -> 400');
  r = await goi('POST', '/api/quan-ly/bang-gia', { ma_loai: 1, khung_gio: 'KHAC', gio_bat_dau: '05:00', gio_ket_thuc: '17:00', gia_moi_gio: 40000 }, true);
  kiemTra(r.ma === 400, 'bảng giá với khung giờ không hợp lệ -> 400');
  r = await goi('POST', '/api/quan-ly/san', { so_hieu_san: 'S99' }, true);
  kiemTra(r.ma === 400, 'thêm sân thiếu trường bắt buộc -> 400');

  const trang = await fetch(goc + '/index.html');
  const csp = trang.headers.get('content-security-policy') || '';
  kiemTra(trang.status === 200 && /script-src 'self'/.test(csp) && /script-src-attr 'none'/.test(csp), 'index.html phục vụ được, CSP chặn script nhúng');
  for (const f of ['nhan-vien.html', 'quan-ly.html', 'css/base.css', 'js/chung/api.js']) {
    kiemTra((await fetch(`${goc}/${f}`)).status === 200, `phục vụ được ${f}`);
  }

  server.close();
  console.log(`\n${soKiemTra} kiểm tra.`);
  console.log(loi.length ? '\nLỖI:\n- ' + loi.join('\n- ') : 'Không có lỗi.');
  process.exit(loi.length ? 1 : 0);
})();
