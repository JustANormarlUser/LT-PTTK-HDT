/* ===========================================================================
   MODULE 2 - QUẢN LÝ SÂN VÀ ĐẶT SÂN TRỰC TUYẾN

   Phần khách (không cần đăng nhập):
     GET  /api/cau-hinh           thông tin quán và chính sách
     GET  /api/san                danh sách sân + trạng thái lúc này + giá
     GET  /api/luoi               lưới sân x giờ của một ngày
     GET  /api/dich-vu            dịch vụ khách chọn kèm (thuê vợt, nước...)
     POST /api/dat-san            giữ chỗ + tạo mã QR thanh toán
     GET  /api/dat-san/:soDon     xem vé (cần kèm số điện thoại)
     POST /api/dat-san/:soDon/huy khách tự hủy đơn

   Phần quản lý (cần đăng nhập ADMIN):
     /api/quan-ly/san, /api/quan-ly/loai-san, /api/quan-ly/bang-gia   (thêm / sửa / xóa)
   =========================================================================== */
const express = require('express');
const rateLimit = require('express-rate-limit');
const { layNhieuDong, layMotDong, giaoDich, LoiHttp } = require('../db');
const { baoVeLoi, loiNhap, laNgayHopLe, chuoi, soDienThoai, emailHopLe } = require('../tien-ich');
const { yeuCauDangNhap } = require('../xac-thuc');
const { taoCrud } = require('../crud');
const DAT_SAN = require('../services/datSan');
const THANH_TOAN = require('../services/thanhToan');
const CAU_HINH = require('../config');

const router = express.Router();
const gioiHanDatSan = rateLimit({
  windowMs: 10 * 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false,
  message: { thong_bao: 'Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút' },
});

/* ---------------------------------------------------------------------------
   PHẦN KHÁCH
   --------------------------------------------------------------------------- */
router.get('/cau-hinh', (req, res) => {
  res.json({
    ten_quan: CAU_HINH.TEN_QUAN, dia_chi: CAU_HINH.DIA_CHI, sdt: CAU_HINH.SDT_LIEN_HE, email: CAU_HINH.EMAIL_LIEN_HE,
    phut_giu_cho: CAU_HINH.THOI_GIAN_GIU_CHO_PHUT, ti_le_coc: CAU_HINH.TI_LE_COC_PHAN_TRAM,
    hoan_100_truoc_gio: CAU_HINH.HOAN_100_TRUOC_GIO, hoan_phan_tram_muon: CAU_HINH.HOAN_PHAN_TRAM_MUON,
    che_do_demo: !THANH_TOAN.dangDungPayosThat(),
  });
});

router.get('/san', baoVeLoi(async (req, res) => {
  res.json(await layNhieuDong(
    `SELECT v.ma_san, v.so_hieu_san, v.ten_san, v.ten_loai, v.mon, v.hang, v.trang_thai_hien_tai AS trang_thai,
            dbo.fn_GiaGio(v.ma_san, '09:00') AS gia_thap_diem, dbo.fn_GiaGio(v.ma_san, '19:00') AS gia_cao_diem
     FROM dbo.vw_TrangThaiSanHienTai v ORDER BY v.so_hieu_san`));
}));

// Bảng giá từng khung 30 phút của mọi sân. Giá không phụ thuộc ngày nên nhớ tạm 30 giây.
let nhoGia = { luc: 0, du_lieu: null };
async function layBangGiaTheoSan() {
  if (nhoGia.du_lieu && Date.now() - nhoGia.luc < 30000) return nhoGia.du_lieu;
  const dong = await layNhieuDong(
    `SELECT s.ma_san, CONVERT(VARCHAR(5), g.gio, 108) AS gio, dbo.fn_GiaGio(s.ma_san, g.gio) AS gia
     FROM dbo.SanDau s
     CROSS JOIN (SELECT DATEADD(MINUTE, 30 * n.n, CAST('00:00:00' AS TIME(0))) AS gio
                 FROM (SELECT TOP (48) ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) - 1 AS n FROM sys.all_objects) n) g
     WHERE s.trang_thai = 'ACTIVE' AND g.gio >= s.gio_mo_cua AND g.gio < s.gio_dong_cua`);
  const ketQua = new Map();
  for (const d of dong) {
    if (!ketQua.has(d.ma_san)) ketQua.set(d.ma_san, {});
    if (d.gia !== null) ketQua.get(d.ma_san)[d.gio] = Number(d.gia);
  }
  nhoGia = { luc: Date.now(), du_lieu: ketQua };
  return ketQua;
}

// Lưới sân x giờ của một ngày. nhanVien = true thì kèm tên khách và mã đơn (dùng cho màn quầy).
async function layLuoi(ngay, mon, nhanVien) {
  if (!laNgayHopLe(ngay)) throw loiNhap('Ngày không hợp lệ');
  const [dsSan, dsBan, bangGia, bayGio] = await Promise.all([
    layNhieuDong(
      `SELECT s.ma_san, s.so_hieu_san, s.ten_san, CONVERT(VARCHAR(5), s.gio_mo_cua, 108) AS mo, CONVERT(VARCHAR(5), s.gio_dong_cua, 108) AS dong,
              l.ten_loai, l.mon, l.hang
       FROM dbo.SanDau s JOIN dbo.LoaiSan l ON l.ma_loai = s.ma_loai
       WHERE s.trang_thai = 'ACTIVE' AND (@mon IS NULL OR l.mon = @mon) ORDER BY s.so_hieu_san`, { mon: mon || null }),
    layNhieuDong(
      `SELECT ma_don, ma_san, CONVERT(VARCHAR(5), gio_bat_dau, 108) AS tu, CONVERT(VARCHAR(5), gio_ket_thuc, 108) AS den,
              trang_thai_don, so_don, ten_khach
       FROM dbo.vw_LichDatSan WHERE ngay_choi = @ngay`, { ngay }),
    layBangGiaTheoSan(),
    DAT_SAN.layGioHienTai(),
  ]);

  const nhan = (tt) => (tt === 'HOLDING' ? 'dang-giu' : tt === 'CHECKED_IN' ? 'dang-choi' : 'da-dat');
  const san = dsSan.map((s) => ({
    ...s,
    gia: bangGia.get(s.ma_san) || {},
    ban: dsBan.filter((b) => b.ma_san === s.ma_san).map((b) => ({
      tu: b.tu, den: b.den, trang_thai: nhan(b.trang_thai_don),
      ...(nhanVien ? { ma_don: b.ma_don, so_don: b.so_don, ten_khach: b.ten_khach } : {}),
    })),
  }));
  return { ngay, bay_gio: bayGio, san };
}

router.get('/luoi', baoVeLoi(async (req, res) => {
  const mon = ['BADMINTON', 'PICKLEBALL'].includes(req.query.mon) ? req.query.mon : null;
  res.json(await layLuoi(req.query.ngay, mon, false));
}));

router.get('/dich-vu', baoVeLoi(async (req, res) => {
  const ds = await DAT_SAN.layDichVuKhaDung();
  res.json(ds.filter((p) => p.loai_san_pham !== 'BAN_LE' && p.kha_dung > 0));
}));

// Khách bấm "Giữ chỗ & thanh toán": tạo đơn HOLDING rồi lấy mã QR
router.post('/dat-san', gioiHanDatSan, baoVeLoi(async (req, res) => {
  const b = req.body || {};
  const khach = { ten: chuoi(b.khach && b.khach.ten, 100, 'họ tên'), sdt: soDienThoai(b.khach && b.khach.sdt), email: emailHopLe(b.khach && b.khach.email) };

  const dangCho = await layMotDong(`SELECT COUNT(*) AS n FROM dbo.DonDatSan WHERE sdt_khach = @sdt AND trang_thai_don = 'HOLDING'`, { sdt: khach.sdt });
  if (dangCho.n >= CAU_HINH.SO_DON_CHO_TOI_DA) {
    throw new LoiHttp(429, `Bạn đang có ${dangCho.n} đơn chờ thanh toán. Hãy thanh toán hoặc hủy bớt trước khi đặt thêm.`);
  }
  DAT_SAN.chiaKhungGio(b.khoang); // kiểm tra khung giờ ngay, chưa cần mở giao dịch nếu dữ liệu sai
  const dichVu = Array.isArray(b.dich_vu) ? b.dich_vu.filter((x) => Number(x.so_luong) > 0) : [];
  const don = await giaoDich((gd) => DAT_SAN.taoDon(gd, { kenh: 'ONLINE', khach, khoang: b.khoang, dichVu, trangThai: 'HOLDING' }));

  let thanhToan;
  try {
    thanhToan = await THANH_TOAN.batDauThanhToan(don.ma_don);
  } catch (loi) {
    await giaoDich((gd) => DAT_SAN.huyDon(gd, don.ma_don, { lyDo: 'Không tạo được thanh toán' })).catch(() => {});
    throw loi;
  }
  res.status(201).json({ don: await DAT_SAN.layDon(null, 'd.ma_don = @id', { id: don.ma_don }), thanh_toan: thanhToan });
}));

router.get('/dat-san/:soDon', baoVeLoi(async (req, res) => {
  res.json(await DAT_SAN.layDonChoKhach(req.params.soDon, { sdt: req.query.sdt }));
}));

router.post('/dat-san/:soDon/huy', gioiHanDatSan, baoVeLoi(async (req, res) => {
  const don = await DAT_SAN.layDonChoKhach(req.params.soDon, { sdt: req.body && req.body.sdt });
  const ketQua = await giaoDich((gd) => DAT_SAN.huyDon(gd, don.ma_don, { lyDo: chuoi(req.body.ly_do, 200, 'lý do', false) || 'Khách tự hủy' }));
  res.json({ ...ketQua, don: await DAT_SAN.layDon(null, 'd.ma_don = @id', { id: don.ma_don }) });
}));

/* ---------------------------------------------------------------------------
   PHẦN QUẢN LÝ: SÂN, LOẠI SÂN, BẢNG GIÁ
   --------------------------------------------------------------------------- */
const quanLy = express.Router();
quanLy.use(yeuCauDangNhap(['ADMIN']));

taoCrud(quanLy, '/san', {
  bang: 'dbo.SanDau', khoa: 'ma_san',
  danhSach: `SELECT s.ma_san, s.so_hieu_san, s.ten_san, s.ma_loai, l.ten_loai, s.trang_thai, CONVERT(VARCHAR(5), s.gio_mo_cua, 108) AS gio_mo_cua,
                    CONVERT(VARCHAR(5), s.gio_dong_cua, 108) AS gio_dong_cua, s.mo_ta
             FROM dbo.SanDau s JOIN dbo.LoaiSan l ON l.ma_loai = s.ma_loai ORDER BY s.so_hieu_san`,
  cot: {
    so_hieu_san: { kieu: 'chuoi', batBuoc: true, toiDa: 20, nhan: 'Số hiệu sân' },
    ten_san: { kieu: 'chuoi', batBuoc: true, toiDa: 100, nhan: 'Tên sân' },
    ma_loai: { kieu: 'int', batBuoc: true, nhan: 'Loại sân' },
    trang_thai: { kieu: 'chon', giaTri: ['ACTIVE', 'INACTIVE'], batBuoc: true, nhan: 'Trạng thái' },
    gio_mo_cua: { kieu: 'gio', batBuoc: true, nhan: 'Giờ mở cửa' },
    gio_dong_cua: { kieu: 'gio', batBuoc: true, nhan: 'Giờ đóng cửa' },
    mo_ta: { kieu: 'chuoi', toiDa: 255, nhan: 'Mô tả' },
  },
});

taoCrud(quanLy, '/loai-san', {
  bang: 'dbo.LoaiSan', khoa: 'ma_loai', choXoa: true,
  danhSach: 'SELECT ma_loai, ten_loai, mon, hang FROM dbo.LoaiSan ORDER BY ma_loai',
  cot: {
    ten_loai: { kieu: 'chuoi', batBuoc: true, toiDa: 100, nhan: 'Tên loại' },
    mon: { kieu: 'chon', giaTri: ['BADMINTON', 'PICKLEBALL'], batBuoc: true, nhan: 'Môn' },
    hang: { kieu: 'chon', giaTri: ['THUONG', 'VIP'], batBuoc: true, nhan: 'Hạng' },
  },
});

// Hai dòng giá của cùng một loại sân không được chồng giờ: khoảng [a1,a2) và [b1,b2) chồng nhau khi a1 < b2 và a2 > b1
async function kiemTraKhongChongGia(giaTri, maDangSua) {
  const cu = maDangSua ? await layMotDong(
    `SELECT ma_loai, CONVERT(VARCHAR(8), gio_bat_dau, 108) AS gio_bat_dau, CONVERT(VARCHAR(8), gio_ket_thuc, 108) AS gio_ket_thuc FROM dbo.BangGiaSan WHERE ma_bang_gia = @id`, { id: maDangSua }) : {};
  const du = { ...cu, ...giaTri };
  if (du.gio_ket_thuc <= du.gio_bat_dau) throw loiNhap('Giờ kết thúc phải sau giờ bắt đầu');
  const chong = await layMotDong(
    `SELECT COUNT(*) AS n FROM dbo.BangGiaSan
     WHERE ma_loai = @loai AND ma_bang_gia <> @id AND @bd < gio_ket_thuc AND @kt > gio_bat_dau`,
    { loai: du.ma_loai, id: maDangSua ? Number(maDangSua) : 0, bd: du.gio_bat_dau, kt: du.gio_ket_thuc });
  if (chong.n > 0) throw new LoiHttp(409, 'Khung giờ này bị chồng với một dòng giá khác của cùng loại sân');
  return giaTri;
}

taoCrud(quanLy, '/bang-gia', {
  bang: 'dbo.BangGiaSan', khoa: 'ma_bang_gia', choXoa: true, truocKhiLuu: kiemTraKhongChongGia,
  danhSach: `SELECT b.ma_bang_gia, b.ma_loai, l.ten_loai, b.khung_gio, CONVERT(VARCHAR(5), b.gio_bat_dau, 108) AS gio_bat_dau,
                    CONVERT(VARCHAR(5), b.gio_ket_thuc, 108) AS gio_ket_thuc, b.gia_moi_gio
             FROM dbo.BangGiaSan b JOIN dbo.LoaiSan l ON l.ma_loai = b.ma_loai ORDER BY l.ma_loai, b.gio_bat_dau`,
  cot: {
    ma_loai: { kieu: 'int', batBuoc: true, nhan: 'Loại sân' },
    khung_gio: { kieu: 'chon', giaTri: ['PEAK', 'OFFPEAK'], batBuoc: true, nhan: 'Khung giờ' },
    gio_bat_dau: { kieu: 'gio', batBuoc: true, nhan: 'Từ giờ' },
    gio_ket_thuc: { kieu: 'gio', batBuoc: true, nhan: 'Đến giờ' },
    gia_moi_gio: { kieu: 'int', batBuoc: true, nhoNhat: 1000, nhan: 'Giá mỗi giờ' },
  },
});

module.exports = { router, quanLy, layLuoi };
