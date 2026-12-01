/* ===========================================================================
   MODULE 4 - POS TẠI QUẦY VÀ THỐNG KÊ DOANH THU

   Quầy (nhân viên và quản lý đều dùng được), tiền tố /api/quay:
     GET  /so-do                  sơ đồ sân lúc này
     GET  /luoi                   lưới sân x giờ (kèm tên khách)
     GET  /dich-vu                danh sách dịch vụ để bán / cho thuê
     GET  /don, /don/:id, /don/ma/:soDon     tìm và xem đơn
     POST /don                    tạo đơn đặt sân tại quầy (có thể check-in luôn)
     POST /don/:id/check-in | /hoan-thanh | /gia-han | /thu-tien | /huy
     POST /don/:id/dich-vu        thêm dịch vụ;  DELETE .../dich-vu/:dv  xóa;  POST .../dich-vu/:dv/tra  trả đồ thuê
     POST /ban-hang               bán nước / hàng lẻ không cần đặt sân
     GET  /hoan-tien, POST /hoan-tien/:id/xac-nhan    danh sách chờ hoàn và xác nhận đã hoàn

   Quản lý (chỉ ADMIN), tiền tố /api/quan-ly:
     /san-pham (thêm / sửa), /khach-hang, /nhat-ky, /thong-ke, /thong-ke/xuat-csv
   =========================================================================== */
const express = require('express');
const { layNhieuDong, layMotDong, thucThi, giaoDich, LoiHttp } = require('../db');
const { baoVeLoi, loiNhap, soNguyen, chuoi, soDienThoai, emailHopLe, laNgayHopLe } = require('../tien-ich');
const { yeuCauDangNhap } = require('../xac-thuc');
const { taoCrud } = require('../crud');
const { ghiNhatKy } = require('../services/nhatKy');
const DAT_SAN = require('../services/datSan');
const { layLuoi } = require('./module2-datsan');

const quay = express.Router();
const quanLy = express.Router();
quay.use(yeuCauDangNhap(['STAFF', 'ADMIN']));
quanLy.use(yeuCauDangNhap(['ADMIN']));

// Nhân viên được xem mã khách hàng đầy đủ để đọc cho khách; API của khách thì không trả trường này
async function chiTiet(gd, id) {
    const don = await DAT_SAN.layDon(gd, 'd.ma_don = @id', { id });
    if (don) {
        const kh = await layMotDong(
            'SELECT k.ma_code FROM dbo.KhachHang k JOIN dbo.DonDatSan d ON d.ma_khach_hang = k.ma_khach_hang WHERE d.ma_don = @id', { id }, gd);
        don.ma_khach_day_du = kh ? kh.ma_code : null;
    }
    return don;
}
const maDonTuUrl = (req) => soNguyen(req.params.id, 'Mã đơn');
const CHUA_XONG = ['CANCELLED', 'EXPIRED', 'COMPLETED'];

/* ---------------------------------------------------------------------------
   SƠ ĐỒ SÂN VÀ LƯỚI
   --------------------------------------------------------------------------- */
quay.get('/so-do', baoVeLoi(async (req, res) => {
  res.json(await layNhieuDong(
    `SELECT v.ma_san, v.so_hieu_san, v.ten_san, v.mon, v.hang, v.trang_thai_hien_tai AS trang_thai, v.ma_don_hien_tai AS ma_don, v.so_don_hien_tai AS so_don,
            d.ten_khach, d.trang_thai_thanh_toan,
            (SELECT MAX(CONVERT(VARCHAR(5), ct.gio_ket_thuc, 108)) FROM dbo.ChiTietDonDat ct
             WHERE ct.ma_don = d.ma_don AND ct.ma_san = v.ma_san AND ct.ngay_choi = CAST(CAST(SYSDATETIMEOFFSET() AT TIME ZONE 'SE Asia Standard Time' AS DATETIME2(0)) AS DATE) AND ct.con_hieu_luc = 1) AS den_luc
     FROM dbo.vw_TrangThaiSanHienTai v LEFT JOIN dbo.DonDatSan d ON d.ma_don = v.ma_don_hien_tai ORDER BY v.so_hieu_san`));
}));

quay.get('/luoi', baoVeLoi(async (req, res) => {
  const mon = ['BADMINTON', 'PICKLEBALL'].includes(req.query.mon) ? req.query.mon : null;
  res.json(await layLuoi(req.query.ngay, mon, true));
}));

quay.get('/dich-vu', baoVeLoi(async (req, res) => res.json(await DAT_SAN.layDichVuKhaDung())));

/* ---------------------------------------------------------------------------
   TÌM VÀ XEM ĐƠN
   --------------------------------------------------------------------------- */
quay.get('/don', baoVeLoi(async (req, res) => {
  const tuKhoa = String(req.query.q || '').trim().slice(0, 60);
  const ngay = laNgayHopLe(req.query.ngay) ? req.query.ngay : null;
  const dsTrangThai = ['HOLDING', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED', 'CANCELLED', 'EXPIRED'];
  const trangThai = dsTrangThai.includes(req.query.trang_thai) ? req.query.trang_thai : null;
  res.json(await layNhieuDong(
    `SELECT TOP 100 ma_don, so_don, kenh_dat, loai_don, ten_khach, sdt_khach, trang_thai_don, trang_thai_thanh_toan, tong_tien, con_phai_thu,
            CONVERT(VARCHAR(16), bat_dau_som_nhat, 126) AS bat_dau, CONVERT(VARCHAR(16), ngay_tao, 126) AS ngay_tao
     FROM dbo.vw_DonDatTongHop
     WHERE (@q = '' OR so_don LIKE @lk OR ten_khach LIKE @lk OR sdt_khach LIKE @lk)
       AND (@tt IS NULL OR trang_thai_don = @tt)
       AND (@ngay IS NULL OR CAST(ngay_tao AS DATE) = CAST(@ngay AS DATE) OR CAST(bat_dau_som_nhat AS DATE) = CAST(@ngay AS DATE))
     ORDER BY ma_don DESC`, { q: tuKhoa, lk: `%${tuKhoa}%`, tt: trangThai, ngay }));
}));

quay.get('/don/ma/:soDon', baoVeLoi(async (req, res) => {
  const don = await DAT_SAN.layDon(null, 'd.so_don = @so', { so: String(req.params.soDon).trim().toUpperCase() });
  if (!don) throw new LoiHttp(404, 'Không tìm thấy đơn');
  res.json(don);
}));

quay.get('/don/:id', baoVeLoi(async (req, res) => {
  const don = await chiTiet(null, maDonTuUrl(req));
  if (!don) throw new LoiHttp(404, 'Không tìm thấy đơn');
  res.json(don);
}));

/* ---------------------------------------------------------------------------
   TẠO ĐƠN VÀ THAO TÁC TRÊN ĐƠN
   --------------------------------------------------------------------------- */
quay.post('/don', baoVeLoi(async (req, res) => {
  const b = req.body || {};
  const khach = {
    ten: chuoi(b.khach && b.khach.ten, 100, 'họ tên', false) || 'Khách vãng lai',
    sdt: soDienThoai(b.khach && b.khach.sdt, false),
    email: emailHopLe(b.khach && b.khach.email, false),
  };
  DAT_SAN.chiaKhungGio(b.khoang); // kiểm tra khung giờ ngay, chưa cần mở giao dịch nếu dữ liệu sai
  const dichVu = Array.isArray(b.dich_vu) ? b.dich_vu.filter((x) => Number(x.so_luong) > 0) : [];
  const don = await giaoDich(async (gd) => {
    const moi = await DAT_SAN.taoDon(gd, {
      kenh: 'POS', nhanVien: req.nguoiDung.id, khach, khoang: b.khoang, dichVu, trangThai: 'CONFIRMED', ghiChu: chuoi(b.ghi_chu, 500, 'ghi chú', false),
    });
    if (b.check_in) await DAT_SAN.checkIn(gd, moi.ma_don);
    return chiTiet(gd, moi.ma_don);
  });
  res.status(201).json(don);
}));

// Mỗi thao tác chạy trong một giao dịch rồi trả về đơn đã cập nhật để giao diện vẽ lại
function thaoTac(duongDan, hamLam) {
  quay.post(duongDan, baoVeLoi(async (req, res) => {
    const id = maDonTuUrl(req);
    res.json(await giaoDich(async (gd) => {
      await hamLam(gd, id, req);
      return chiTiet(gd, id);
    }));
  }));
}

thaoTac('/don/:id/check-in', (gd, id) => DAT_SAN.checkIn(gd, id));
thaoTac('/don/:id/hoan-thanh', (gd, id) => DAT_SAN.hoanThanhDon(gd, id));
thaoTac('/don/:id/gia-han', (gd, id, req) => DAT_SAN.giaHan(gd, id, req.body.phut));
thaoTac('/don/:id/thu-tien', (gd, id, req) => DAT_SAN.ghiNhanThanhToanQuay(gd, {
  maDon: id, phuongThuc: req.body.phuong_thuc, soTien: req.body.so_tien, tienKhachDua: req.body.tien_khach_dua, nhanVien: req.nguoiDung.id,
}));

thaoTac('/don/:id/dich-vu', async (gd, id, req) => {
  const don = await DAT_SAN.khoaDon(gd, id);
  if (CHUA_XONG.includes(don.tt_don)) throw new LoiHttp(409, 'Không thể thêm dịch vụ vào đơn ở trạng thái này');
  await DAT_SAN.themDichVu(gd, id, [{ ma_san_pham: req.body.ma_san_pham, so_luong: req.body.so_luong }]);
  await DAT_SAN.capNhatTongTien(gd, id);
});

thaoTac('/don/:id/dich-vu/:dv/tra', async (gd, id, req) => {
  await DAT_SAN.khoaDon(gd, id);
  await DAT_SAN.traDoThue(gd, id, soNguyen(req.params.dv, 'Dịch vụ'));
});

quay.delete('/don/:id/dich-vu/:dv', baoVeLoi(async (req, res) => {
  const id = maDonTuUrl(req);
  res.json(await giaoDich(async (gd) => {
    const don = await DAT_SAN.khoaDon(gd, id);
    if (CHUA_XONG.includes(don.tt_don)) throw new LoiHttp(409, 'Không thể sửa dịch vụ của đơn ở trạng thái này');
    await DAT_SAN.xoaDichVu(gd, id, soNguyen(req.params.dv, 'Dịch vụ'));
    await DAT_SAN.capNhatTongTien(gd, id);
    return chiTiet(gd, id);
  }));
}));

quay.post('/don/:id/huy', baoVeLoi(async (req, res) => {
  const id = maDonTuUrl(req);
  const lyDo = chuoi(req.body.ly_do, 200, 'lý do hủy');
  const ketQua = await giaoDich(async (gd) => {
    const r = await DAT_SAN.huyDon(gd, id, { nguoiHuy: req.nguoiDung.id, lyDo });
    return { ...r, don: await chiTiet(gd, id) };
  });
  await ghiNhatKy(req, 'HUY_DON', 'DonDatSan', id, null, { ly_do: lyDo, hoan_phan_tram: ketQua.hoan_phan_tram });
  res.json(ketQua);
}));

/* ---------------------------------------------------------------------------
   BÁN HÀNG LẺ (nước, cầu, khăn... không cần đặt sân): tạo đơn, thu tiền, hoàn thành trong một giao dịch
   --------------------------------------------------------------------------- */
quay.post('/ban-hang', baoVeLoi(async (req, res) => {
  const b = req.body || {};
  const hang = Array.isArray(b.hang) ? b.hang.filter((x) => Number(x.so_luong) > 0) : [];
  if (hang.length === 0) throw loiNhap('Giỏ hàng trống');
  const don = await giaoDich(async (gd) => {
    const moi = await DAT_SAN.taoDon(gd, {
      kenh: 'POS', nhanVien: req.nguoiDung.id, loai: 'BAN_DICH_VU', khach: { ten: chuoi(b.ten_khach, 100, 'tên khách', false) || 'Khách lẻ' },
      dichVu: hang, trangThai: 'CONFIRMED',
    });
    await DAT_SAN.ghiNhanThanhToanQuay(gd, { maDon: moi.ma_don, phuongThuc: b.phuong_thuc, soTien: null, tienKhachDua: b.tien_khach_dua, nhanVien: req.nguoiDung.id });
    await thucThi(`UPDATE dbo.DonDatSan SET trang_thai_don = 'COMPLETED', gio_ra_thuc_te = SYSDATETIME() WHERE ma_don = @id AND trang_thai_thanh_toan = 'PAID'`, { id: moi.ma_don }, gd);
    return chiTiet(gd, moi.ma_don);
  });
  res.status(201).json(don);
}));

/* ---------------------------------------------------------------------------
   HOÀN TIỀN (bản gọn): hủy đơn đã trả tiền -> có dòng "chờ hoàn" -> nhân viên hoàn tiền rồi bấm xác nhận
   --------------------------------------------------------------------------- */
quay.get('/hoan-tien', baoVeLoi(async (req, res) => {
  const trangThai = ['PENDING', 'DONE'].includes(req.query.trang_thai) ? req.query.trang_thai : null;
  res.json(await layNhieuDong(
    `SELECT TOP 100 h.ma_hoan_tien, h.ma_don, d.so_don, d.ten_khach, d.sdt_khach, h.so_tien, h.phuong_thuc, h.ly_do, h.trang_thai,
            CONVERT(VARCHAR(16), h.ngay_tao, 126) AS ngay_tao, CONVERT(VARCHAR(16), h.ngay_hoan, 126) AS ngay_hoan
     FROM dbo.HoanTien h JOIN dbo.DonDatSan d ON d.ma_don = h.ma_don
     WHERE (@tt IS NULL OR h.trang_thai = @tt) ORDER BY h.ma_hoan_tien DESC`, { tt: trangThai }));
}));

quay.post('/hoan-tien/:id/xac-nhan', baoVeLoi(async (req, res) => {
  const id = soNguyen(req.params.id);
  const hoan = await giaoDich((gd) => DAT_SAN.xacNhanDaHoanTien(gd, id, req.nguoiDung.id));
  await ghiNhatKy(req, 'HOAN_TIEN', 'HoanTien', id, null, { so_tien: hoan.so_tien });
  res.json({ ok: true });
}));

/* ---------------------------------------------------------------------------
   QUẢN LÝ: SẢN PHẨM DỊCH VỤ (thêm / sửa; sản phẩm không bán nữa thì tắt "đang kinh doanh")
   --------------------------------------------------------------------------- */
taoCrud(quanLy, '/san-pham', {
  bang: 'dbo.SanPham', khoa: 'ma_san_pham',
  danhSach: `SELECT ma_san_pham, ten_san_pham, loai_san_pham, don_vi_tinh, don_gia, so_luong_ton, dang_kinh_doanh
             FROM dbo.SanPham ORDER BY loai_san_pham DESC, ten_san_pham`,
  cot: {
    ten_san_pham: { kieu: 'chuoi', batBuoc: true, toiDa: 100, nhan: 'Tên sản phẩm' },
    loai_san_pham: { kieu: 'chon', giaTri: ['DO_UONG', 'THUE_DO', 'BAN_LE'], batBuoc: true, nhan: 'Loại' },
    don_vi_tinh: { kieu: 'chuoi', batBuoc: true, toiDa: 20, nhan: 'Đơn vị tính' },
    don_gia: { kieu: 'int', batBuoc: true, nhoNhat: 0, nhan: 'Đơn giá' },
    so_luong_ton: { kieu: 'int', nhoNhat: 0, khongChoNull: true, nhan: 'Số lượng tồn' },
    dang_kinh_doanh: { kieu: 'bool', nhan: 'Đang kinh doanh' },
  },
});

/* ---------------------------------------------------------------------------
   QUẢN LÝ: KHÁCH HÀNG và NHẬT KÝ
   Hệ thống không có bảng khách hàng riêng (khách không cần đăng ký), nên danh sách này
   được gộp từ các đơn theo số điện thoại.
   --------------------------------------------------------------------------- */
quanLy.get('/khach-hang', baoVeLoi(async (req, res) => {
  const tuKhoa = String(req.query.q || '').trim().slice(0, 60);
  res.json(await layNhieuDong(
    `SELECT TOP 200 sdt_khach AS sdt, MAX(ten_khach) AS ten, MAX(email_khach) AS email, COUNT(*) AS so_don,
            SUM(CASE WHEN trang_thai_don IN ('CONFIRMED', 'CHECKED_IN', 'COMPLETED') THEN 1 ELSE 0 END) AS don_hop_le,
            SUM(CASE WHEN trang_thai_don = 'CANCELLED' THEN 1 ELSE 0 END) AS so_huy,
            SUM(CASE WHEN trang_thai_don IN ('CONFIRMED', 'CHECKED_IN', 'COMPLETED') THEN tong_tien ELSE 0 END) AS tong_chi_tieu,
            CONVERT(VARCHAR(10), MAX(ngay_tao), 23) AS gan_nhat
     FROM dbo.DonDatSan WHERE sdt_khach IS NOT NULL AND (@q = '' OR sdt_khach LIKE @lk OR ten_khach LIKE @lk)
     GROUP BY sdt_khach ORDER BY MAX(ngay_tao) DESC`, { q: tuKhoa, lk: `%${tuKhoa}%` }));
}));

quanLy.get('/nhat-ky', baoVeLoi(async (req, res) => {
  res.json(await layNhieuDong(
    `SELECT TOP 200 a.ma_nhat_ky, a.hanh_dong, a.doi_tuong, a.ma_doi_tuong, a.gia_tri_cu, a.gia_tri_moi, n.ho_ten, a.dia_chi_ip, CONVERT(VARCHAR(19), a.ngay, 126) AS ngay
     FROM dbo.NhatKyThaoTac a LEFT JOIN dbo.NguoiDung n ON n.ma_nguoi_dung = a.ma_nguoi_dung ORDER BY a.ma_nhat_ky DESC`));
}));

/* ---------------------------------------------------------------------------
   THỐNG KÊ: doanh thu theo ngày / tháng, tỷ lệ lấp đầy, giờ cao điểm
   --------------------------------------------------------------------------- */
function layKhoangNgay(req) {
  const tu = req.query.tu;
  const den = req.query.den;
  if (!laNgayHopLe(tu) || !laNgayHopLe(den) || tu > den) throw loiNhap('Khoảng ngày không hợp lệ');
  if ((new Date(den) - new Date(tu)) / 86400000 > 800) throw loiNhap('Khoảng thời gian tối đa 800 ngày');
  return { tu, den };
}

async function tinhThongKe(req) {
  const { tu, den } = layKhoangNgay(req);
  const theoThang = req.query.nhom === 'thang';
  const nhom = theoThang ? `LEFT(CONVERT(VARCHAR(10), ngay, 23), 7)` : `CONVERT(VARCHAR(10), ngay, 23)`;
  const p = { tu, den };

  const [phutMoCua, theoThoiGian, theoPhuongThuc, hoanTien, soDon, phutDaDat, lapDay, gioCaoDiem] = await Promise.all([
    layMotDong(`SELECT ISNULL(SUM(DATEDIFF(MINUTE, gio_mo_cua, gio_dong_cua)), 0) AS phut FROM dbo.SanDau WHERE trang_thai = 'ACTIVE'`),
    layNhieuDong(`SELECT ${nhom} AS moc, SUM(doanh_thu) AS doanh_thu FROM dbo.vw_DoanhThuNgay WHERE ngay BETWEEN @tu AND @den GROUP BY ${nhom} ORDER BY moc`, p),
    layNhieuDong(`SELECT phuong_thuc, SUM(doanh_thu) AS doanh_thu FROM dbo.vw_DoanhThuNgay WHERE ngay BETWEEN @tu AND @den GROUP BY phuong_thuc`, p),
    layMotDong(`SELECT ISNULL(SUM(so_tien), 0) AS tien FROM dbo.HoanTien WHERE trang_thai = 'DONE' AND CAST(ngay_hoan AS DATE) BETWEEN @tu AND @den`, p),
    layMotDong(`SELECT COUNT(*) AS n FROM dbo.DonDatSan WHERE loai_don = 'DAT_SAN' AND trang_thai_don IN ('CONFIRMED', 'CHECKED_IN', 'COMPLETED') AND CAST(ngay_tao AS DATE) BETWEEN @tu AND @den`, p),
    layMotDong(`SELECT ISNULL(SUM(phut_da_dat), 0) AS phut FROM dbo.vw_TyLeLapDay WHERE ngay BETWEEN @tu AND @den`, p),
    layNhieuDong(`SELECT ${nhom} AS moc, SUM(phut_da_dat) AS phut FROM dbo.vw_TyLeLapDay WHERE ngay BETWEEN @tu AND @den GROUP BY ${nhom} ORDER BY moc`, p),
    layNhieuDong(
      `SELECT DATEPART(HOUR, ct.gio_bat_dau) AS gio, COUNT(*) / 2.0 AS so_gio_dat
       FROM dbo.ChiTietDonDat ct JOIN dbo.DonDatSan d ON d.ma_don = ct.ma_don
       WHERE ct.con_hieu_luc = 1 AND d.trang_thai_don IN ('CONFIRMED', 'CHECKED_IN', 'COMPLETED') AND ct.ngay_choi BETWEEN @tu AND @den
       GROUP BY DATEPART(HOUR, ct.gio_bat_dau) ORDER BY gio`, p),
  ]);

  const soNgay = Math.round((new Date(den) - new Date(tu)) / 86400000) + 1;
  const phutMoMoiNgay = Number(phutMoCua.phut);
  const doanhThu = theoPhuongThuc.reduce((a, x) => a + Number(x.doanh_thu), 0);
  const soNgayCuaMoc = (moc) => (theoThang ? new Date(Number(moc.slice(0, 4)), Number(moc.slice(5, 7)), 0).getDate() : 1);
  const lamTron = (v) => Math.round(v * 10) / 10;

  return {
    tu, den, nhom: theoThang ? 'thang' : 'ngay',
    tong_quan: {
      doanh_thu: doanhThu, hoan_tien: Number(hoanTien.tien), doanh_thu_thuan: doanhThu - Number(hoanTien.tien), so_don: soDon.n,
      gio_dat: Number(phutDaDat.phut) / 60, ty_le_lap_day: phutMoMoiNgay ? lamTron((100 * Number(phutDaDat.phut)) / (phutMoMoiNgay * soNgay)) : 0,
    },
    doanh_thu: theoThoiGian.map((x) => ({ moc: x.moc, gia_tri: Number(x.doanh_thu) })),
    lap_day: lapDay.map((x) => ({ moc: x.moc, gia_tri: phutMoMoiNgay ? lamTron((100 * Number(x.phut)) / (phutMoMoiNgay * soNgayCuaMoc(x.moc))) : 0 })),
    phuong_thuc: theoPhuongThuc.map((x) => ({ phuong_thuc: x.phuong_thuc, doanh_thu: Number(x.doanh_thu) })),
    gio_cao_diem: gioCaoDiem.map((x) => ({ gio: x.gio, so_gio_dat: Number(x.so_gio_dat) })),
  };
}

quanLy.get('/thong-ke', baoVeLoi(async (req, res) => res.json(await tinhThongKe(req))));

// Xuất CSV: thêm ký tự BOM đầu file để Excel hiển thị đúng tiếng Việt có dấu
quanLy.get('/thong-ke/xuat-csv', baoVeLoi(async (req, res) => {
  const tk = await tinhThongKe(req);
  const o = (v) => `"${String(v === undefined || v === null ? '' : v).replace(/"/g, '""')}"`;
  const dong = [[tk.nhom === 'thang' ? 'Tháng' : 'Ngày', 'Doanh thu'].map(o).join(',')];
  tk.doanh_thu.forEach((x) => dong.push([x.moc, x.gia_tri].map(o).join(',')));
  dong.push('', ['Phương thức', 'Doanh thu'].map(o).join(','));
  tk.phuong_thuc.forEach((x) => dong.push([x.phuong_thuc, x.doanh_thu].map(o).join(',')));
  dong.push('', ['Tổng doanh thu', tk.tong_quan.doanh_thu].map(o).join(','), ['Hoàn tiền', tk.tong_quan.hoan_tien].map(o).join(','), ['Doanh thu thuần', tk.tong_quan.doanh_thu_thuan].map(o).join(','));
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="doanh-thu_${tk.tu}_${tk.den}.csv"`);
  res.send('\uFEFF' + dong.join('\r\n'));
}));

module.exports = { quay, quanLy };
