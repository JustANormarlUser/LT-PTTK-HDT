/* ===========================================================================
   MODULE 1 - TÀI KHOẢN VÀ PHÂN QUYỀN

   Đăng nhập và đổi mật khẩu:
     POST /api/tai-khoan/dang-nhap       đăng nhập (nhân viên / quản lý)
     GET  /api/tai-khoan/toi             thông tin người đang đăng nhập
     POST /api/tai-khoan/doi-mat-khau    đổi mật khẩu của chính mình
   Quản lý cấp tài khoản nhân viên (chỉ ADMIN):
     GET/POST /api/quan-ly/nhan-vien, PUT /api/quan-ly/nhan-vien/:id, POST .../:id/dat-lai-mat-khau
   Khách xem lịch sử đặt sân, KHÔNG cần đăng nhập, chỉ cần số điện thoại hoặc email:
     GET  /api/tra-cuu?lien_he=...
     GET  /api/tra-cuu/don/:soDon?lien_he=...
     POST /api/tra-cuu/don/:soDon/huy

   Hai vai trò: ADMIN (quản lý, dùng được cả màn quầy) và STAFF (nhân viên quầy).
   =========================================================================== */
const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');
const { layNhieuDong, layMotDong, thucThi, giaoDich, LoiHttp } = require('../db');
const { baoVeLoi, loiNhap, MAU, soNguyen, chuoi, soDienThoai, emailHopLe } = require('../tien-ich');
const { dangNhap, yeuCauDangNhap, doiMatKhau } = require('../xac-thuc');
const { ghiNhatKy } = require('../services/nhatKy');
const DAT_SAN = require('../services/datSan');
const KHACH = require('../services/khachHang');
const EMAIL = require('../services/email');

const taiKhoan = express.Router();
const quanLy = express.Router();
const traCuu = express.Router();

/* ---------------------------------------------------------------------------
   ĐĂNG NHẬP
   --------------------------------------------------------------------------- */
const gioiHanDangNhap = rateLimit({
  windowMs: 15 * 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false,
  message: { thong_bao: 'Quá nhiều lần đăng nhập, hãy thử lại sau 15 phút' },
});

taiKhoan.post('/dang-nhap', gioiHanDangNhap, baoVeLoi(async (req, res) => {
  const { ten_dang_nhap: ten, mat_khau: matKhau } = req.body || {};
  if (!ten || !matKhau) throw loiNhap('Nhập tên đăng nhập và mật khẩu');
  res.json(await dangNhap(ten, matKhau));
}));

taiKhoan.get('/toi', yeuCauDangNhap(), baoVeLoi(async (req, res) => res.json({ nguoi_dung: req.nguoiDung })));

taiKhoan.post('/doi-mat-khau', yeuCauDangNhap(), baoVeLoi(async (req, res) => {
  await doiMatKhau(req.nguoiDung.id, req.body.mat_khau_cu, req.body.mat_khau_moi);
  await ghiNhatKy(req, 'DOI_MAT_KHAU', 'NguoiDung', req.nguoiDung.id, null, null);
  res.json({ ok: true });
}));

/* ---------------------------------------------------------------------------
   QUẢN LÝ NHÂN VIÊN (chỉ ADMIN)
   --------------------------------------------------------------------------- */
quanLy.use(yeuCauDangNhap(['ADMIN']));
const taoMatKhauTam = () => crypto.randomBytes(5).toString('hex') + 'A1';

quanLy.get('/nhan-vien', baoVeLoi(async (req, res) => {
  res.json(await layNhieuDong(
    `SELECT ma_nguoi_dung, ten_dang_nhap, ho_ten, email, so_dien_thoai, vai_tro, dang_hoat_dong
     FROM dbo.NguoiDung ORDER BY vai_tro, ho_ten`));
}));

quanLy.post('/nhan-vien', baoVeLoi(async (req, res) => {
  const b = req.body || {};
  const ten = chuoi(b.ten_dang_nhap, 50, 'tên đăng nhập');
  if (!/^[a-zA-Z0-9._]{3,50}$/.test(ten)) throw loiNhap('Tên đăng nhập chỉ gồm chữ, số, dấu chấm, gạch dưới (3-50 ký tự)');
  const vaiTro = ['STAFF', 'ADMIN'].includes(b.vai_tro) ? b.vai_tro : 'STAFF';
  const matKhauTam = taoMatKhauTam();

  const dong = await layMotDong(
    `INSERT INTO dbo.NguoiDung (ten_dang_nhap, mat_khau_bam, ho_ten, email, so_dien_thoai, vai_tro)
     OUTPUT inserted.ma_nguoi_dung AS id VALUES (@ten, @bam, @hoten, @email, @sdt, @vt)`,
    {
      ten, bam: await bcrypt.hash(matKhauTam, 10), hoten: chuoi(b.ho_ten, 100, 'họ tên'),
      email: emailHopLe(b.email, false), sdt: soDienThoai(b.so_dien_thoai, false), vt: vaiTro,
    });
  await ghiNhatKy(req, 'TAO', 'NguoiDung', dong.id, null, { ten_dang_nhap: ten, vai_tro: vaiTro });
  res.status(201).json({ id: dong.id, ten_dang_nhap: ten, mat_khau_tam: matKhauTam });
}));

quanLy.put('/nhan-vien/:id', baoVeLoi(async (req, res) => {
  const id = soNguyen(req.params.id);
  const b = req.body || {};
  const cu = await layMotDong('SELECT ho_ten, email, so_dien_thoai, vai_tro, dang_hoat_dong FROM dbo.NguoiDung WHERE ma_nguoi_dung = @id', { id });
  if (!cu) throw new LoiHttp(404, 'Không tìm thấy tài khoản');

  const vaiTro = ['STAFF', 'ADMIN'].includes(b.vai_tro) ? b.vai_tro : cu.vai_tro;
  const hoatDong = b.dang_hoat_dong === undefined ? cu.dang_hoat_dong : (b.dang_hoat_dong ? 1 : 0);
  if (id === req.nguoiDung.id && (vaiTro !== 'ADMIN' || !hoatDong)) throw new LoiHttp(409, 'Bạn không thể tự hạ quyền hoặc khóa chính mình');

  await thucThi(
    `UPDATE dbo.NguoiDung SET ho_ten = @hoten, email = @email, so_dien_thoai = @sdt, vai_tro = @vt, dang_hoat_dong = @hd WHERE ma_nguoi_dung = @id`,
    {
      id, hoten: chuoi(b.ho_ten === undefined ? cu.ho_ten : b.ho_ten, 100, 'họ tên'),
      email: emailHopLe(b.email === undefined ? cu.email : b.email, false),
      sdt: soDienThoai(b.so_dien_thoai === undefined ? cu.so_dien_thoai : b.so_dien_thoai, false), vt: vaiTro, hd: hoatDong,
    });
  await ghiNhatKy(req, 'SUA', 'NguoiDung', id, cu, { vai_tro: vaiTro, dang_hoat_dong: hoatDong });
  res.json({ ok: true });
}));

quanLy.post('/nhan-vien/:id/dat-lai-mat-khau', baoVeLoi(async (req, res) => {
  const id = soNguyen(req.params.id);
  const matKhauTam = taoMatKhauTam();
  const n = await thucThi('UPDATE dbo.NguoiDung SET mat_khau_bam = @bam WHERE ma_nguoi_dung = @id', { bam: await bcrypt.hash(matKhauTam, 10), id });
  if (!n) throw new LoiHttp(404, 'Không tìm thấy tài khoản');
  await ghiNhatKy(req, 'DAT_LAI_MAT_KHAU', 'NguoiDung', id, null, null);
  res.json({ mat_khau_tam: matKhauTam });
}));

/* ---------------------------------------------------------------------------
   KHÁCH TRA CỨU LỊCH SỬ BẰNG SỐ ĐIỆN THOẠI HOẶC EMAIL (không cần đăng nhập)
   Lưu ý bảo mật: ai biết số điện thoại / email của người khác cũng xem được lịch của họ.
   Đây là đánh đổi để khách không phải tạo tài khoản. Có giới hạn số lần tra cứu để chống dò.
   --------------------------------------------------------------------------- */
const gioiHanTraCuu = rateLimit({
  windowMs: 10 * 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false,
  message: { thong_bao: 'Bạn tra cứu quá nhiều lần, vui lòng thử lại sau ít phút' },
});

function chuanHoaLienHe(giaTri) {
  const s = String(giaTri || '').trim().toLowerCase();
  if (MAU.email.test(s)) return s;
  const sdt = s.replace(/[\s.\-]/g, '');
  if (MAU.sdt.test(sdt)) return sdt;
  throw loiNhap('Nhập số điện thoại hoặc email đã dùng khi đặt sân');
}

traCuu.use(gioiHanTraCuu);

const layMaKhach = (giaTri) => {
    const ma = KHACH.chuanHoaMa(giaTri);
    if (!ma) throw loiNhap('Mã khách hàng không đúng định dạng (ví dụ KH-7K3P9QXM)');
    return ma;
};

// Xem danh sách đơn của một khách bằng mã khách hàng
traCuu.get('/', baoVeLoi(async (req, res) => {
    const khach = await KHACH.layKhachTheoMa(layMaKhach(req.query.ma_khach));
    if (!khach) throw new LoiHttp(404, 'Mã khách hàng không đúng');

    const dsDon = await layNhieuDong(
        `SELECT TOP 50 v.ma_don, v.so_don, v.trang_thai_don, v.trang_thai_thanh_toan, v.tong_tien, v.da_thanh_toan, CONVERT(VARCHAR(19), v.ngay_tao, 126) AS ngay_tao
     FROM dbo.vw_DonDatTongHop v JOIN dbo.DonDatSan d ON d.ma_don = v.ma_don
     WHERE d.ma_khach_hang = @kh AND v.loai_don = 'DAT_SAN' ORDER BY v.ma_don DESC`, { kh: khach.ma_khach_hang });
    if (dsDon.length === 0) return res.json([]);

    const khung = await layNhieuDong(
        `SELECT ct.ma_don, ct.ma_san, s.ten_san, CONVERT(VARCHAR(10), ct.ngay_choi, 23) AS ngay, CONVERT(VARCHAR(5), ct.gio_bat_dau, 108) AS tu,
            CONVERT(VARCHAR(5), ct.gio_ket_thuc, 108) AS den, ct.thanh_tien, ct.con_hieu_luc
     FROM dbo.ChiTietDonDat ct JOIN dbo.SanDau s ON s.ma_san = ct.ma_san WHERE ct.ma_don IN (${dsDon.map((d) => Number(d.ma_don)).join(',')})`);

    res.json(dsDon.map((don) => {
        const cuaDon = khung.filter((k) => k.ma_don === don.ma_don);
        const conHieuLuc = cuaDon.filter((k) => k.con_hieu_luc);
        return { ...don, lich: DAT_SAN.gopKhung(conHieuLuc.length ? conHieuLuc : cuaDon) };
    }));
}));

traCuu.get('/don/:soDon', baoVeLoi(async (req, res) => {
    res.json(await DAT_SAN.layDonTheoMaKhach(req.params.soDon, layMaKhach(req.query.ma_khach)));
}));

traCuu.post('/don/:soDon/huy', baoVeLoi(async (req, res) => {
    const don = await DAT_SAN.layDonTheoMaKhach(req.params.soDon, layMaKhach(req.body && req.body.ma_khach));
    const ketQua = await giaoDich((gd) => DAT_SAN.huyDon(gd, don.ma_don, { lyDo: 'Khách tự hủy' }));
    res.json({ ...ketQua, don: await DAT_SAN.layDon(null, 'd.ma_don = @id', { id: don.ma_don }) });
}));

// Quên mã: nhập số điện thoại hoặc email đã đăng ký, hệ thống GỬI mã về email đăng ký.
// Luôn trả cùng một thông báo dù có khách hay không, để không lộ ai đã đăng ký.
const gioiHanQuenMa = rateLimit({
    windowMs: 15 * 60 * 1000, max: 5, standardHeaders: true, legacyHeaders: false,
    message: { thong_bao: 'Bạn yêu cầu quá nhiều lần, vui lòng thử lại sau 15 phút' },
});

traCuu.post('/quen-ma', gioiHanQuenMa, baoVeLoi(async (req, res) => {
    const lienHe = chuanHoaLienHe(req.body && req.body.lien_he);
    const khach = await KHACH.layKhachTheoLienHe(lienHe);
    if (khach && khach.email) {
        await EMAIL.guiEmail({
            den: khach.email,
            tieuDe: 'Mã khách hàng của bạn',
            html: `<p>Mã khách hàng của bạn là <b style="font-size:22px;letter-spacing:2px">${khach.ma_code}</b>.</p>` +
                '<p>Dùng mã này ở mục "Tra cứu đơn" để xem lại lịch sử đặt sân. Không chia sẻ mã cho người khác.</p>',
        });
    }
    // Chỉ khi chưa cấu hình email và không phải môi trường thật: hiện mã ngay để chạy thử (demo)
    const demo = !EMAIL.coSmtp && process.env.NODE_ENV !== 'production';
    res.json({
        ok: true,
        thong_bao: 'Nếu thông tin trùng với khách đã đăng ký, mã khách hàng đã được gửi tới email đăng ký.',
        ...(demo && khach ? { ma_demo: khach.ma_code } : {}),
    });
}));

module.exports = { taiKhoan, quanLy, traCuu };
