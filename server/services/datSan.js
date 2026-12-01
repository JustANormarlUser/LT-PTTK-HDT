/* ===========================================================================
   server/services/datSan.js - THUẬT TOÁN ĐẶT SÂN (phần lõi của hệ thống)

   Các hàm có tham số "gd" chạy TRONG một giao dịch (transaction): hoặc thành công hết,
   hoặc có lỗi thì quay lại như chưa làm gì.

   Mục lục:
     1. Khung giờ: chia khung 30 phút, kiểm tra, tính giá
     2. Tổng tiền và trạng thái thanh toán
     3. Dịch vụ kèm theo và kho
     4. Tạo đơn, xem chi tiết đơn
     5. Thao tác của nhân viên: check-in, hoàn thành, gia hạn, thu tiền
     6. Hủy đơn, hoàn tiền, nhả sân hết hạn
   =========================================================================== */
const { sql, layNhieuDong, layMotDong, thucThi, giaoDich, LoiHttp } = require('../db');
const QRCode = require('qrcode');
const { MAU, laNgayHopLe, congNgay } = require('../tien-ich');
const CAU_HINH = require('../config');
const KHACH = require('./khachHang');

const loiNhap = (thongBao) => new LoiHttp(400, thongBao);
const loiXungDot = (thongBao, them) => new LoiHttp(409, thongBao, them);
const bu0 = (n) => String(n).padStart(2, '0');
const phutTuGio = (gio) => Number(gio.split(':')[0]) * 60 + Number(gio.split(':')[1]);
const gioTuPhut = (phut) => `${bu0(Math.floor(phut / 60))}:${bu0(phut % 60)}`;

/* ===========================================================================
   1. KHUNG GIỜ
   =========================================================================== */

// Khách chọn các khoảng như 18:00-20:00, ta chia thành các khung 30 phút (18:00, 18:30, 19:00, 19:30).
// Mỗi khung 30 phút là một dòng ChiTietDonDat, nhờ đó giá được tính đúng cả khi đoạn chơi vắt qua giờ cao điểm.
function chiaKhungGio(danhSachKhoang) {
  if (!Array.isArray(danhSachKhoang) || danhSachKhoang.length === 0) throw loiNhap('Chưa chọn khung giờ nào');
  const ketQua = [];
  const daCo = new Set();

  for (const k of danhSachKhoang) {
    const maSan = Number(k.ma_san);
    if (!Number.isInteger(maSan) || !laNgayHopLe(k.ngay) || !MAU.gio.test(k.tu || '') || !MAU.gio.test(k.den || '')) {
      throw loiNhap('Khung giờ không hợp lệ');
    }
    const tu = phutTuGio(k.tu);
    const den = phutTuGio(k.den);
    if (tu % 30 !== 0 || den % 30 !== 0 || den <= tu) {
      throw loiNhap('Khung giờ phải theo mốc 30 phút và giờ kết thúc sau giờ bắt đầu');
    }
    for (let phut = tu; phut < den; phut += 30) {
      const khoa = `${maSan}|${k.ngay}|${phut}`;
      if (daCo.has(khoa)) throw loiNhap('Có khung giờ bị trùng trong cùng một đơn');
      daCo.add(khoa);
      ketQua.push({ ma_san: maSan, ngay: k.ngay, gio_bat_dau: gioTuPhut(phut), gio_ket_thuc: gioTuPhut(phut + 30) });
    }
  }
  if (ketQua.length > CAU_HINH.SO_GIO_TOI_DA_MOI_DON * 2) {
    throw loiNhap(`Một đơn đặt tối đa ${CAU_HINH.SO_GIO_TOI_DA_MOI_DON} giờ`);
  }
  return ketQua;
}

// Gộp các khung 30 phút liền nhau của cùng một sân thành khoảng dài để hiển thị (18:00-18:30 + 18:30-19:00 => 18:00-19:00)
function gopKhung(danhSach) {
  const daSapXep = [...danhSach].sort((a, b) => a.ngay.localeCompare(b.ngay) || a.ma_san - b.ma_san || a.tu.localeCompare(b.tu));
  const ketQua = [];
  for (const k of daSapXep) {
    const cuoi = ketQua[ketQua.length - 1];
    if (cuoi && cuoi.ma_san === k.ma_san && cuoi.ngay === k.ngay && cuoi.den === k.tu) {
      cuoi.den = k.den;
      cuoi.thanh_tien += Number(k.thanh_tien || 0);
    } else {
      ketQua.push({ ma_san: k.ma_san, ten_san: k.ten_san, ngay: k.ngay, tu: k.tu, den: k.den, thanh_tien: Number(k.thanh_tien || 0) });
    }
  }
  return ketQua;
}

// Giờ hiện tại theo đồng hồ của SQL Server (mọi mốc thời gian đều lấy từ SQL để thống nhất)
const layGioHienTai = async (gd) => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date()).map((x) => [x.type, x.value])
  );
  return { ngay: `${p.year}-${p.month}-${p.day}`, gio: `${p.hour}:${p.minute}` };
};

async function kiemTraKhongQuaKhu(gd, khung, kenh) {
  const bayGio = await layGioHienTai(gd);
  const mocBayGio = `${bayGio.ngay} ${bayGio.gio}`;
  const ngayToiDa = congNgay(bayGio.ngay, CAU_HINH.DAT_TRUOC_TOI_DA_NGAY);

  for (const k of khung) {
    if (k.ngay > ngayToiDa) throw loiNhap(`Chỉ nhận đặt trước tối đa ${CAU_HINH.DAT_TRUOC_TOI_DA_NGAY} ngày`);
    // Khách online: giờ bắt đầu phải chưa qua. Quầy: chỉ cần chưa kết thúc (khách vãng lai vào giữa giờ)
    const moc = `${k.ngay} ${kenh === 'POS' ? k.gio_ket_thuc : k.gio_bat_dau}`;
    const daQua = kenh === 'POS' ? moc <= mocBayGio : moc < mocBayGio;
    if (daQua) throw loiNhap('Không thể đặt khung giờ đã qua');
  }
}

// Sân phải tồn tại, đang hoạt động và khung giờ nằm trong giờ mở cửa
async function kiemTraSanVaGio(gd, khung) {
  const dsSan = [...new Set(khung.map((k) => k.ma_san))];
  const san = await layNhieuDong(
    `SELECT ma_san, ten_san, trang_thai, CONVERT(VARCHAR(5), gio_mo_cua, 108) AS mo, CONVERT(VARCHAR(5), gio_dong_cua, 108) AS dong
     FROM dbo.SanDau WHERE ma_san IN (${dsSan.join(',')})`, {}, gd);
  const theoMa = new Map(san.map((s) => [s.ma_san, s]));

  for (const k of khung) {
    const s = theoMa.get(k.ma_san);
    if (!s) throw loiNhap('Sân không tồn tại');
    if (s.trang_thai !== 'ACTIVE') throw loiXungDot(`${s.ten_san} đang ngừng hoạt động`);
    if (k.gio_bat_dau < s.mo || k.gio_ket_thuc > s.dong) throw loiNhap(`${s.ten_san} chỉ mở từ ${s.mo} đến ${s.dong}`);
  }
}

// Tra giá từng khung bằng hàm fn_GiaGio trong SQL. Gửi cả danh sách một lần bằng JSON (OPENJSON).
async function tinhGiaKhung(gd, khung) {
  const json = JSON.stringify(khung.map((k, i) => ({ i, ma_san: k.ma_san, gio: k.gio_bat_dau })));
  const ketQua = await layNhieuDong(
    `SELECT j.i, dbo.fn_GiaGio(j.ma_san, j.gio) AS gia
     FROM OPENJSON(@json) WITH (i INT '$.i', ma_san INT '$.ma_san', gio TIME(0) '$.gio') AS j`,
    { json }, gd);
  const giaTheoViTri = new Map(ketQua.map((x) => [x.i, x.gia]));

  return khung.map((k, i) => {
    const gia = giaTheoViTri.get(i);
    if (gia === null || gia === undefined) throw loiNhap(`Chưa có bảng giá cho khung ${k.gio_bat_dau}. Vui lòng liên hệ quán.`);
    return { ...k, gia: Number(gia) };
  });
}

async function themKhungGio(gd, maDon, khungCoGia) {
  await thucThi(
    `INSERT INTO dbo.ChiTietDonDat (ma_don, ma_san, ngay_choi, gio_bat_dau, gio_ket_thuc, don_gia_gio)
     SELECT @ma_don, ma_san, ngay, gio_bat_dau, gio_ket_thuc, gia
     FROM OPENJSON(@json) WITH (ma_san INT, ngay DATE, gio_bat_dau TIME(0), gio_ket_thuc TIME(0), gia DECIMAL(12,0))`,
    { ma_don: maDon, json: JSON.stringify(khungCoGia) }, gd);
}

/* ===========================================================================
   2. TỔNG TIỀN VÀ TRẠNG THÁI THANH TOÁN
   =========================================================================== */

async function tinhTongTien(gd, maDon) {
  const d = await layMotDong(
    `SELECT ISNULL((SELECT SUM(thanh_tien) FROM dbo.ChiTietDonDat WHERE ma_don = @id AND con_hieu_luc = 1), 0) AS san,
            ISNULL((SELECT SUM(thanh_tien) FROM dbo.DichVuDonDat WHERE ma_don = @id), 0) AS dich_vu`,
    { id: maDon }, gd);
  return { san: Number(d.san), dichVu: Number(d.dich_vu), tong: Number(d.san) + Number(d.dich_vu) };
}

async function guiThongBao(gd, maDon, loai) {
  await thucThi('INSERT INTO dbo.ThongBao (ma_don, loai_su_kien) VALUES (@id, @loai)', { id: maDon, loai }, gd);
}

// Cập nhật tổng tiền của đơn rồi tính lại trạng thái thanh toán
async function capNhatTongTien(gd, maDon) {
  const { tong } = await tinhTongTien(gd, maDon);
  await thucThi('UPDATE dbo.DonDatSan SET tong_tien = @tong WHERE ma_don = @id', { tong, id: maDon }, gd);
  await capNhatTrangThaiThanhToan(gd, maDon);
}

// So sánh số tiền đã thu (trừ hoàn tiền) với tổng tiền để biết PENDING / PARTIAL / PAID / REFUNDED.
// Đơn đang HOLDING mà đã có tiền (cọc hoặc đủ) thì chuyển sang CONFIRMED và gửi email vé.
async function capNhatTrangThaiThanhToan(gd, maDon) {
  const d = await layMotDong(
    `SELECT d.tong_tien, d.trang_thai_don AS tt_don,
            ISNULL((SELECT SUM(so_tien) FROM dbo.ThanhToan WHERE ma_don = d.ma_don AND trang_thai = 'SUCCESS'), 0) AS da_thu,
            ISNULL((SELECT SUM(so_tien) FROM dbo.HoanTien WHERE ma_don = d.ma_don AND trang_thai = 'DONE'), 0) AS da_hoan
     FROM dbo.DonDatSan d WHERE d.ma_don = @id`, { id: maDon }, gd);
  if (d.tt_don === 'COMPLETED') return;

  const daThu = Number(d.da_thu);
  const daHoan = Number(d.da_hoan);
  const conLai = daThu - daHoan;
  const tong = Number(d.tong_tien);

  let trangThai = 'PENDING';
  if (daThu > 0 && daHoan >= daThu) trangThai = 'REFUNDED';
  else if (tong > 0 && conLai >= tong) trangThai = 'PAID';
  else if (conLai > 0) trangThai = 'PARTIAL';

  const xacNhanNgay = d.tt_don === 'HOLDING' && conLai > 0;
  await thucThi(
    `UPDATE dbo.DonDatSan SET trang_thai_thanh_toan = @tt
     ${xacNhanNgay ? ", trang_thai_don = 'CONFIRMED', het_han_giu_cho = NULL" : ''}
     WHERE ma_don = @id`, { tt: trangThai, id: maDon }, gd);

  if (xacNhanNgay) await guiThongBao(gd, maDon, 'XAC_NHAN');
  if (trangThai === 'PAID' && !['CANCELLED', 'EXPIRED'].includes(d.tt_don)) await taoHoaDon(gd, maDon);
}

// Mỗi đơn có một hóa đơn, lập khi thanh toán đủ. Nếu đơn thêm dịch vụ rồi trả tiếp thì cập nhật số tiền.
async function taoHoaDon(gd, maDon) {
  const tien = await tinhTongTien(gd, maDon);
  const daCo = await layMotDong('SELECT ma_hoa_don FROM dbo.HoaDon WHERE ma_don = @id', { id: maDon }, gd);
  if (daCo) {
    await thucThi('UPDATE dbo.HoaDon SET tien_san = @san, tien_dich_vu = @dv WHERE ma_hoa_don = @h',
      { san: tien.san, dv: tien.dichVu, h: daCo.ma_hoa_don }, gd);
    return;
  }
  const so = await layMotDong(`SELECT NEXT VALUE FOR dbo.sq_HoaDon AS n, CONVERT(VARCHAR(6), SYSDATETIME(), 12) AS ngay`, {}, gd);
  await thucThi('INSERT INTO dbo.HoaDon (ma_don, so_hoa_don, tien_san, tien_dich_vu) VALUES (@id, @so, @san, @dv)',
    { id: maDon, so: `HD${so.ngay}-${String(so.n).padStart(5, '0')}`, san: tien.san, dv: tien.dichVu }, gd);
}

/* ===========================================================================
   3. DỊCH VỤ KÈM THEO VÀ KHO
   =========================================================================== */

// Thêm dịch vụ vào đơn. Đồ thuê: chỉ kiểm tra còn đủ. Đồ bán: trừ kho ngay.
async function themDichVu(gd, maDon, danhSach) {
  const gop = new Map();
  for (const it of danhSach || []) {
    const id = Number(it.ma_san_pham);
    const sl = Number(it.so_luong);
    if (!Number.isInteger(id) || !Number.isInteger(sl) || sl <= 0 || sl > 200) throw loiNhap('Dịch vụ không hợp lệ');
    gop.set(id, (gop.get(id) || 0) + sl);
  }

  for (const [id, soLuong] of gop) {
    // UPDLOCK khóa dòng sản phẩm để hai người không cùng lấy món cuối cùng
    const sp = await layMotDong(
      `SELECT ten_san_pham, loai_san_pham, don_gia, so_luong_ton FROM dbo.SanPham WITH (UPDLOCK, ROWLOCK)
       WHERE ma_san_pham = @id AND dang_kinh_doanh = 1`, { id }, gd);
    if (!sp) throw new LoiHttp(404, 'Sản phẩm không tồn tại hoặc đã ngừng kinh doanh');

    if (sp.loai_san_pham === 'THUE_DO') {
      const dangThue = await layMotDong(
        `SELECT ISNULL(SUM(dv.so_luong - dv.so_luong_da_tra), 0) AS dang
         FROM dbo.DichVuDonDat dv JOIN dbo.DonDatSan d ON d.ma_don = dv.ma_don
         WHERE dv.ma_san_pham = @id AND d.trang_thai_don IN ('HOLDING', 'CONFIRMED', 'CHECKED_IN')`, { id }, gd);
      const conLai = sp.so_luong_ton - Number(dangThue.dang);
      if (conLai < soLuong) throw loiXungDot(`Không đủ "${sp.ten_san_pham}" để cho thuê (còn ${Math.max(0, conLai)})`);
    } else {
      const daTru = await thucThi(
        'UPDATE dbo.SanPham SET so_luong_ton = so_luong_ton - @sl WHERE ma_san_pham = @id AND so_luong_ton >= @sl',
        { id, sl: soLuong }, gd);
      if (!daTru) throw loiXungDot(`"${sp.ten_san_pham}" không đủ tồn kho (còn ${sp.so_luong_ton})`);
    }

    await thucThi('INSERT INTO dbo.DichVuDonDat (ma_don, ma_san_pham, so_luong, don_gia) VALUES (@don, @id, @sl, @gia)',
      { don: maDon, id, sl: soLuong, gia: sp.don_gia }, gd);
  }
}

async function xoaDichVu(gd, maDon, maDichVuDon) {
  const dv = await layMotDong(
    `SELECT dv.ma_san_pham, dv.so_luong, p.loai_san_pham FROM dbo.DichVuDonDat dv
     JOIN dbo.SanPham p ON p.ma_san_pham = dv.ma_san_pham WHERE dv.ma_dich_vu_don = @dv AND dv.ma_don = @don`,
    { dv: maDichVuDon, don: maDon }, gd);
  if (!dv) throw new LoiHttp(404, 'Không tìm thấy dịch vụ trong đơn');
  if (dv.loai_san_pham !== 'THUE_DO') {
    await thucThi('UPDATE dbo.SanPham SET so_luong_ton = so_luong_ton + @sl WHERE ma_san_pham = @id', { sl: dv.so_luong, id: dv.ma_san_pham }, gd);
  }
  await thucThi('DELETE FROM dbo.DichVuDonDat WHERE ma_dich_vu_don = @dv', { dv: maDichVuDon }, gd);
}

async function traDoThue(gd, maDon, maDichVuDon) {
  const dv = await layMotDong(
    `SELECT dv.so_luong, dv.so_luong_da_tra, p.loai_san_pham FROM dbo.DichVuDonDat dv
     JOIN dbo.SanPham p ON p.ma_san_pham = dv.ma_san_pham WHERE dv.ma_dich_vu_don = @dv AND dv.ma_don = @don`,
    { dv: maDichVuDon, don: maDon }, gd);
  if (!dv) throw new LoiHttp(404, 'Không tìm thấy dịch vụ trong đơn');
  if (dv.loai_san_pham !== 'THUE_DO') throw loiNhap('Chỉ đồ cho thuê mới có thao tác trả đồ');
  await thucThi('UPDATE dbo.DichVuDonDat SET so_luong_da_tra = so_luong WHERE ma_dich_vu_don = @dv', { dv: maDichVuDon }, gd);
}

// Đơn hủy / hết hạn: trả lại kho cho các món đã bán (đồ thuê không trừ kho nên không cần)
async function hoanKhoDon(gd, maDon) {
  await thucThi(
    `UPDATE sp SET sp.so_luong_ton = sp.so_luong_ton + x.sl
     FROM dbo.SanPham sp
     JOIN (SELECT dv.ma_san_pham, SUM(dv.so_luong) AS sl
           FROM dbo.DichVuDonDat dv JOIN dbo.SanPham p ON p.ma_san_pham = dv.ma_san_pham
           WHERE dv.ma_don = @id AND p.loai_san_pham <> 'THUE_DO' GROUP BY dv.ma_san_pham) x
       ON x.ma_san_pham = sp.ma_san_pham`, { id: maDon }, gd);
}

/* ===========================================================================
   4. TẠO ĐƠN VÀ XEM CHI TIẾT
   =========================================================================== */

// Tiền khách phải trả ngay khi đặt online: cọc theo tỷ lệ cấu hình, hoặc đủ tổng tiền nếu không thu cọc
function tinhTienCoc(tongTien) {
  const tiLe = CAU_HINH.TI_LE_COC_PHAN_TRAM;
  if (!tiLe || tiLe >= 100) return tongTien;
  const coc = Math.ceil((tongTien * tiLe) / 100);
  return Math.min(tongTien, Math.max(CAU_HINH.TIEN_THANH_TOAN_TOI_THIEU, coc));
}

// Tạo đơn. thongTin: { kenh, nhanVien, khach, khoang, dichVu, trangThai, loai, ghiChu }
async function taoDon(gd, thongTin) {
  const laBanHang = thongTin.loai === 'BAN_DICH_VU';
  let khungCoGia = [];
  if (!laBanHang) {
    const khung = chiaKhungGio(thongTin.khoang);
    await kiemTraKhongQuaKhu(gd, khung, thongTin.kenh);
    await kiemTraSanVaGio(gd, khung);
    khungCoGia = await tinhGiaKhung(gd, khung);
  }
    // Gắn đơn vào khách hàng (tạo mã khách hàng nếu đây là số điện thoại mới)
    const khachHang = await KHACH.timHoacTaoKhach(gd, thongTin.khach);

  const so = await layMotDong(`SELECT NEXT VALUE FOR dbo.sq_SoDon AS n, CONVERT(VARCHAR(6), SYSDATETIME(), 12) AS ngay`, {}, gd);
  const soDon = `MN${so.ngay}-${String(so.n).padStart(5, '0')}`;
  const giuCho = thongTin.trangThai === 'HOLDING' ? CAU_HINH.THOI_GIAN_GIU_CHO_PHUT : 0;

  const don = await layMotDong(
      `INSERT INTO dbo.DonDatSan (so_don, ma_nhan_vien_tao, kenh_dat, loai_don, ten_khach, sdt_khach, email_khach,
                                ma_khach_hang, trang_thai_don, het_han_giu_cho, ghi_chu)
     OUTPUT inserted.ma_don
     VALUES (@so, @nv, @kenh, @loai, @ten, @sdt, @email, @kh, @tt,
             CASE WHEN @giu > 0 THEN DATEADD(MINUTE, @giu, SYSDATETIME()) END, @ghi)`,
    {
      so: soDon, nv: thongTin.nhanVien || null, kenh: thongTin.kenh, loai: thongTin.loai || 'DAT_SAN',
        ten: thongTin.khach.ten || null, sdt: thongTin.khach.sdt || null, email: thongTin.khach.email || null,
        kh: khachHang ? khachHang.ma_khach_hang : null,
      tt: thongTin.trangThai, giu: giuCho, ghi: thongTin.ghiChu || null,
    }, gd);

  // Nhả trước các giữ chỗ đã quá hạn để ô đó đặt được ngay
  if (khungCoGia.length > 0) await nhaSanHetHan(gd);
  // Chèn các khung giờ: trigger + unique index sẽ chặn nếu có người đặt trùng
  if (khungCoGia.length > 0) await themKhungGio(gd, don.ma_don, khungCoGia);
  if (thongTin.dichVu && thongTin.dichVu.length > 0) await themDichVu(gd, don.ma_don, thongTin.dichVu);

  await capNhatTongTien(gd, don.ma_don);
  const tong = (await tinhTongTien(gd, don.ma_don)).tong;
  const coc = thongTin.kenh === 'ONLINE' ? tinhTienCoc(tong) : 0;
  await thucThi('UPDATE dbo.DonDatSan SET tien_coc = @coc WHERE ma_don = @id', { coc, id: don.ma_don }, gd);
  return { ma_don: don.ma_don, so_don: soDon };
}

async function chinhSachHuy(gd, maDon) {
  const r = await layMotDong(
        `SELECT DATEDIFF(MINUTE, CAST(SYSDATETIMEOFFSET() AT TIME ZONE 'SE Asia Standard Time' AS DATETIME2(0)), MIN(DATEADD(SECOND, DATEDIFF(SECOND, CAST('00:00:00' AS TIME(0)), gio_bat_dau), CAST(ngay_choi AS DATETIME2(0))))) AS phut
     FROM dbo.ChiTietDonDat WHERE ma_don = @id AND con_hieu_luc = 1`, { id: maDon }, gd);
  const phut = r && r.phut !== null ? r.phut : 0;
  const hoan = phut >= CAU_HINH.HOAN_100_TRUOC_GIO * 60 ? 100 : CAU_HINH.HOAN_PHAN_TRAM_MUON;
  return { phut_den_gio_choi: phut, hoan_phan_tram: hoan, moc_gio: CAU_HINH.HOAN_100_TRUOC_GIO };
}

// Lấy đầy đủ thông tin một đơn. dieuKien là phần WHERE, ví dụ 'd.ma_don = @id'
async function layDon(gd, dieuKien, thamSo) {
  const don = await layMotDong(
    `SELECT d.ma_don, d.so_don, d.kenh_dat, d.loai_don, d.ten_khach, d.sdt_khach, d.email_khach, d.trang_thai_don, d.trang_thai_thanh_toan,
            d.tong_tien, d.tien_coc, d.ghi_chu, d.ly_do_huy,
            CASE WHEN kh.ma_code IS NOT NULL AND d.email_khach = kh.email THEN kh.ma_code END AS ma_khach,
            CONVERT(VARCHAR(19), d.ngay_tao, 126) AS ngay_tao, CONVERT(VARCHAR(19), d.het_han_giu_cho, 126) AS het_han,
            CONVERT(VARCHAR(19), d.gio_vao_thuc_te, 126) AS gio_vao, CONVERT(VARCHAR(19), d.gio_ra_thuc_te, 126) AS gio_ra,
            ISNULL(thu.t, 0) - ISNULL(hoan.t, 0) AS da_thanh_toan,
            d.tong_tien - (ISNULL(thu.t, 0) - ISNULL(hoan.t, 0)) AS con_phai_thu,
            ISNULL(cho.t, 0) AS hoan_dang_cho
     FROM dbo.DonDatSan d
          LEFT JOIN dbo.KhachHang kh ON kh.ma_khach_hang = d.ma_khach_hang
     OUTER APPLY (SELECT SUM(so_tien) AS t FROM dbo.ThanhToan WHERE ma_don = d.ma_don AND trang_thai = 'SUCCESS') thu
     OUTER APPLY (SELECT SUM(so_tien) AS t FROM dbo.HoanTien WHERE ma_don = d.ma_don AND trang_thai = 'DONE') hoan
     OUTER APPLY (SELECT SUM(so_tien) AS t FROM dbo.HoanTien WHERE ma_don = d.ma_don AND trang_thai = 'PENDING') cho
     WHERE ${dieuKien}`, thamSo, gd);
  if (!don) return null;

  const id = don.ma_don;
  const khung = await layNhieuDong(
    `SELECT ct.ma_san, s.ten_san, CONVERT(VARCHAR(10), ct.ngay_choi, 23) AS ngay, CONVERT(VARCHAR(5), ct.gio_bat_dau, 108) AS tu,
            CONVERT(VARCHAR(5), ct.gio_ket_thuc, 108) AS den, ct.thanh_tien, ct.con_hieu_luc
     FROM dbo.ChiTietDonDat ct JOIN dbo.SanDau s ON s.ma_san = ct.ma_san WHERE ct.ma_don = @id`, { id }, gd);
  don.lich = gopKhung(khung.filter((k) => k.con_hieu_luc));
  don.lich_da_huy = gopKhung(khung.filter((k) => !k.con_hieu_luc));
  don.dich_vu = await layNhieuDong(
    `SELECT dv.ma_dich_vu_don, p.ten_san_pham, p.loai_san_pham, p.don_vi_tinh, dv.so_luong, dv.don_gia, dv.thanh_tien, dv.so_luong_da_tra
     FROM dbo.DichVuDonDat dv JOIN dbo.SanPham p ON p.ma_san_pham = dv.ma_san_pham WHERE dv.ma_don = @id ORDER BY dv.ma_dich_vu_don`, { id }, gd);
  don.thanh_toan = await layNhieuDong(
    `SELECT ma_thanh_toan, phuong_thuc, muc_dich, so_tien, tien_khach_dua, tien_thoi, trang_thai, CONVERT(VARCHAR(19), ngay_thanh_toan, 126) AS ngay
     FROM dbo.ThanhToan WHERE ma_don = @id ORDER BY ma_thanh_toan`, { id }, gd);
  don.hoan_tien = await layNhieuDong('SELECT ma_hoan_tien, so_tien, phuong_thuc, ly_do, trang_thai FROM dbo.HoanTien WHERE ma_don = @id ORDER BY ma_hoan_tien', { id }, gd);
  don.hoa_don = (await layMotDong(
    `SELECT so_hoa_don, tien_san, tien_dich_vu, tong_cong, CONVERT(VARCHAR(19), ngay_lap, 126) AS ngay_lap FROM dbo.HoaDon WHERE ma_don = @id`, { id }, gd)) || null;
  don.chinh_sach_huy = ['HOLDING', 'CONFIRMED'].includes(don.trang_thai_don) ? await chinhSachHuy(gd, id) : null;
  return don;
}

// Khóa dòng đơn để hai nhân viên không thao tác chồng lên nhau
async function khoaDon(gd, maDon) {
  const d = await layMotDong(
    `SELECT ma_don, so_don, trang_thai_don AS tt_don, trang_thai_thanh_toan AS tt_thanh_toan, loai_don
     FROM dbo.DonDatSan WITH (UPDLOCK, ROWLOCK) WHERE ma_don = @id`, { id: maDon }, gd);
  if (!d) throw new LoiHttp(404, 'Không tìm thấy đơn');
  return d;
}

/* ===========================================================================
   5. THAO TÁC CỦA NHÂN VIÊN
   =========================================================================== */

async function checkIn(gd, maDon) {
  const d = await khoaDon(gd, maDon);
  if (d.tt_don !== 'CONFIRMED') throw loiXungDot('Chỉ đơn đã xác nhận mới check-in được');
  const homNay = await layMotDong(
    `SELECT COUNT(*) AS n FROM dbo.ChiTietDonDat WHERE ma_don = @id AND con_hieu_luc = 1 AND ngay_choi = CAST(CAST(SYSDATETIMEOFFSET() AT TIME ZONE 'SE Asia Standard Time' AS DATETIME2(0)) AS DATE)`, { id: maDon }, gd);
  if (!homNay.n) throw loiXungDot('Đơn này không có lịch chơi trong hôm nay');
  await thucThi(`UPDATE dbo.DonDatSan SET trang_thai_don = 'CHECKED_IN', gio_vao_thuc_te = SYSDATETIME() WHERE ma_don = @id`, { id: maDon }, gd);
}

// Khách chơi xong: phải thanh toán đủ rồi mới hoàn thành đơn
async function hoanThanhDon(gd, maDon) {
  const d = await khoaDon(gd, maDon);
  if (d.tt_don !== 'CHECKED_IN') throw loiXungDot('Chỉ đơn đang chơi mới hoàn thành được');
  const don = await layDon(gd, 'd.ma_don = @id', { id: maDon });
  if (Number(don.con_phai_thu) > 0) throw loiXungDot(`Khách còn phải thanh toán ${Number(don.con_phai_thu).toLocaleString('vi-VN')}đ`, { con_phai_thu: don.con_phai_thu });
  await thucThi(`UPDATE dbo.DonDatSan SET trang_thai_don = 'COMPLETED', gio_ra_thuc_te = SYSDATETIME() WHERE ma_don = @id`, { id: maDon }, gd);
}

// Gia hạn: thêm các khung 30 phút liền sau khung cuối. Nếu sân đã có người đặt tiếp theo, trigger sẽ từ chối.
async function giaHan(gd, maDon, soPhut) {
  const d = await khoaDon(gd, maDon);
  if (!['CONFIRMED', 'CHECKED_IN'].includes(d.tt_don)) throw loiXungDot('Không thể gia hạn đơn ở trạng thái này');
  if (![30, 60, 90, 120].includes(Number(soPhut))) throw loiNhap('Thời gian gia hạn không hợp lệ');

  const cuoi = await layMotDong(
    `SELECT TOP 1 ma_san, CONVERT(VARCHAR(10), ngay_choi, 23) AS ngay, CONVERT(VARCHAR(5), gio_ket_thuc, 108) AS den
     FROM dbo.ChiTietDonDat WHERE ma_don = @id AND con_hieu_luc = 1 ORDER BY ngay_choi DESC, gio_ket_thuc DESC`, { id: maDon }, gd);
  if (!cuoi) throw loiNhap('Đơn không có khung giờ nào');
  const batDau = phutTuGio(cuoi.den);
  if (batDau + Number(soPhut) >= 1440) throw loiNhap('Không thể gia hạn quá nửa đêm');

  const khung = chiaKhungGio([{ ma_san: cuoi.ma_san, ngay: cuoi.ngay, tu: cuoi.den, den: gioTuPhut(batDau + Number(soPhut)) }]);
  await kiemTraSanVaGio(gd, khung);
  await themKhungGio(gd, maDon, await tinhGiaKhung(gd, khung));
  await capNhatTongTien(gd, maDon);
}

// Nhân viên thu tiền mặt / chuyển khoản tại quầy
async function ghiNhanThanhToanQuay(gd, { maDon, phuongThuc, soTien, tienKhachDua, nhanVien }) {
  const d = await khoaDon(gd, maDon);
  if (['CANCELLED', 'EXPIRED', 'COMPLETED', 'HOLDING'].includes(d.tt_don)) throw loiXungDot('Không thể thu tiền đơn ở trạng thái này');
  if (!['CASH', 'TRANSFER'].includes(phuongThuc)) throw loiNhap('Phương thức thanh toán không hợp lệ');

  const don = await layDon(gd, 'd.ma_don = @id', { id: maDon });
  const conLai = Number(don.con_phai_thu);
  if (conLai <= 0) throw loiXungDot('Đơn đã được thanh toán đủ');

  const tien = soTien === null || soTien === undefined || soTien === '' ? conLai : Number(soTien);
  if (!Number.isInteger(tien) || tien <= 0 || tien > conLai) throw loiNhap(`Số tiền thu phải từ 1 đến ${conLai.toLocaleString('vi-VN')}đ`);

  let khachDua = null;
  if (phuongThuc === 'CASH') {
    khachDua = tienKhachDua === null || tienKhachDua === undefined || tienKhachDua === '' ? tien : Number(tienKhachDua);
    if (!Number.isInteger(khachDua) || khachDua < tien) throw loiNhap('Tiền khách đưa chưa đủ');
  }
  await thucThi(
    `INSERT INTO dbo.ThanhToan (ma_don, phuong_thuc, muc_dich, so_tien, tien_khach_dua, trang_thai, ngay_thanh_toan, ma_nhan_vien_thu)
     VALUES (@id, @pt, @md, @tien, @dua, 'SUCCESS', SYSDATETIME(), @nv)`,
    { id: maDon, pt: phuongThuc, md: tien < conLai ? 'COC' : 'THANH_TOAN', tien, dua: khachDua, nv: nhanVien }, gd);
  await capNhatTrangThaiThanhToan(gd, maDon);
}

/* ===========================================================================
   6. HỦY ĐƠN, HOÀN TIỀN, NHẢ SÂN HẾT HẠN
   =========================================================================== */

// Tạo các dòng "chờ hoàn" bằng phần trăm của số tiền đã thu, chia theo từng lần thanh toán
async function taoYeuCauHoanTien(gd, maDon, phanTram, lyDo) {
  const dsThu = await layNhieuDong(
    `SELECT p.ma_thanh_toan, p.phuong_thuc,
            p.so_tien - ISNULL((SELECT SUM(h.so_tien) FROM dbo.HoanTien h WHERE h.ma_thanh_toan = p.ma_thanh_toan), 0) AS con
     FROM dbo.ThanhToan p WHERE p.ma_don = @id AND p.trang_thai = 'SUCCESS' ORDER BY p.ma_thanh_toan DESC`, { id: maDon }, gd);

  const tongDaThu = dsThu.reduce((a, p) => a + Number(p.con), 0);
  let canHoan = Math.floor((tongDaThu * phanTram) / 100);
  let daTao = 0;
  for (const p of dsThu) {
    if (canHoan <= 0) break;
    const soTien = Math.min(canHoan, Number(p.con));
    if (soTien <= 0) continue;
    await thucThi('INSERT INTO dbo.HoanTien (ma_thanh_toan, ma_don, so_tien, phuong_thuc, ly_do) VALUES (@tt, @id, @tien, @pt, @ly)',
      { tt: p.ma_thanh_toan, id: maDon, tien: soTien, pt: p.phuong_thuc, ly: lyDo }, gd);
    canHoan -= soTien;
    daTao += soTien;
  }
  return daTao;
}

// Hủy đơn: đổi trạng thái, NHẢ SÂN (con_hieu_luc = 0), trả kho, rồi tạo yêu cầu hoàn tiền theo chính sách
async function huyDon(gd, maDon, { nguoiHuy, lyDo }) {
  const d = await khoaDon(gd, maDon);
  if (!['HOLDING', 'CONFIRMED'].includes(d.tt_don)) throw loiXungDot('Đơn ở trạng thái này không thể hủy (đã vào sân, hoàn thành hoặc đã hủy)');

  const chinhSach = await chinhSachHuy(gd, maDon); // tính TRƯỚC khi nhả khung giờ
  await thucThi(
    `UPDATE dbo.DonDatSan SET trang_thai_don = 'CANCELLED', huy_luc = SYSDATETIME(), ly_do_huy = @ly, ma_nguoi_huy = @nguoi, het_han_giu_cho = NULL
     WHERE ma_don = @id`, { id: maDon, ly: lyDo || null, nguoi: nguoiHuy || null }, gd);
  await thucThi('UPDATE dbo.ChiTietDonDat SET con_hieu_luc = 0 WHERE ma_don = @id AND con_hieu_luc = 1', { id: maDon }, gd);
  await thucThi(`UPDATE dbo.ThanhToan SET trang_thai = 'CANCELLED' WHERE ma_don = @id AND trang_thai = 'PENDING'`, { id: maDon }, gd);
  await hoanKhoDon(gd, maDon);

  const soTienHoan = await taoYeuCauHoanTien(gd, maDon, chinhSach.hoan_phan_tram, `Hủy đơn${lyDo ? ': ' + lyDo : ''} (hoàn ${chinhSach.hoan_phan_tram}%)`);
  await guiThongBao(gd, maDon, 'HUY_DON');
  await capNhatTrangThaiThanhToan(gd, maDon);
  return { hoan_phan_tram: chinhSach.hoan_phan_tram, so_tien_hoan: soTienHoan };
}

// Nhân viên xác nhận đã chuyển / đưa tiền hoàn lại cho khách
async function xacNhanDaHoanTien(gd, maHoanTien, nguoiXuLy) {
  const h = await layMotDong('SELECT ma_don, ma_thanh_toan, so_tien FROM dbo.HoanTien WHERE ma_hoan_tien = @id', { id: maHoanTien }, gd);
  if (!h) throw new LoiHttp(404, 'Không tìm thấy yêu cầu hoàn tiền');
  const daDoi = await thucThi(
    `UPDATE dbo.HoanTien SET trang_thai = 'DONE', ngay_hoan = SYSDATETIME(), ma_nguoi_xu_ly = @nguoi
     WHERE ma_hoan_tien = @id AND trang_thai = 'PENDING'`, { id: maHoanTien, nguoi: nguoiXuLy }, gd);
  if (!daDoi) throw loiXungDot('Yêu cầu này đã được xử lý');
  await thucThi(
    `UPDATE p SET p.trang_thai = 'REFUNDED' FROM dbo.ThanhToan p
     WHERE p.ma_thanh_toan = @tt AND p.so_tien <= (SELECT ISNULL(SUM(so_tien), 0) FROM dbo.HoanTien WHERE ma_thanh_toan = p.ma_thanh_toan AND trang_thai = 'DONE')`,
    { tt: h.ma_thanh_toan }, gd);
  await capNhatTrangThaiThanhToan(gd, h.ma_don);
  return h;
}

// Nhả sân cho các đơn HOLDING quá hạn: thủ tục SQL đổi trạng thái và nhả khung giờ, ở đây trả kho và hủy QR đang chờ.
// Được gọi (1) mỗi phút bởi việc nền và (2) ngay trước khi tạo đơn mới, để ô vừa hết hạn đặt được liền,
// không phải đợi đến lần quét kế tiếp.
async function nhaSanHetHan(gd) {
  const ketQua = await new sql.Request(gd).execute('dbo.sp_HetHanGiuCho');
  const dsDon = (ketQua.recordset || []).map((x) => Number(x.ma_don));
  for (const maDon of dsDon) await hoanKhoDon(gd, maDon);
  if (dsDon.length > 0) {
    await thucThi(`UPDATE dbo.ThanhToan SET trang_thai = 'CANCELLED' WHERE trang_thai = 'PENDING' AND ma_don IN (${dsDon.join(',')})`, {}, gd);
  }
  return dsDon.length;
}

const hetHanGiuCho = () => giaoDich(nhaSanHetHan);

/* ===========================================================================
   7. HÀM HỖ TRỢ CHO KHÁCH VÀ QUẦY
   =========================================================================== */

// Danh sách dịch vụ kèm số lượng còn khả dụng (đồ thuê trừ phần đang cho thuê chưa trả)
const layDichVuKhaDung = () => layNhieuDong(
  `SELECT p.ma_san_pham, p.ten_san_pham, p.loai_san_pham, p.don_vi_tinh, p.don_gia, p.so_luong_ton,
          p.so_luong_ton - ISNULL(th.dang_thue, 0) AS kha_dung
   FROM dbo.SanPham p
   OUTER APPLY (
       SELECT SUM(dv.so_luong - dv.so_luong_da_tra) AS dang_thue
       FROM dbo.DichVuDonDat dv JOIN dbo.DonDatSan d ON d.ma_don = dv.ma_don
       WHERE dv.ma_san_pham = p.ma_san_pham AND p.loai_san_pham = 'THUE_DO'
         AND d.trang_thai_don IN ('HOLDING', 'CONFIRMED', 'CHECKED_IN')
   ) th
   WHERE p.dang_kinh_doanh = 1
   ORDER BY p.loai_san_pham DESC, p.ten_san_pham`);

// Gắn mã QR check-in (chứa số đơn) vào đơn đã xác nhận để hiện trên vé
async function themQrCheckIn(don) {
  if (['CONFIRMED', 'CHECKED_IN', 'COMPLETED'].includes(don.trang_thai_don)) {
    don.qr_check_in = await QRCode.toDataURL(don.so_don, { margin: 1, width: 220 });
  }
  return don;
}

// Khách không đăng nhập nên chứng minh là chủ đơn bằng số điện thoại hoặc email trên đơn
async function layDonChoKhach(soDon, { sdt, lienHe }) {
  const don = await layDon(null, 'd.so_don = @so', { so: soDon });
  const sdtChuan = sdt ? String(sdt).replace(/\D/g, '') : null;
  const dungSdt = sdtChuan && don && don.sdt_khach === sdtChuan;
  const dungLienHe = lienHe && don && (don.sdt_khach === lienHe || don.email_khach === lienHe);
  if (!don || (!dungSdt && !dungLienHe)) throw new LoiHttp(404, 'Không tìm thấy đơn');
  return themQrCheckIn(don);
}

// Khách tra cứu bằng MÃ KHÁCH HÀNG: đơn phải thuộc đúng khách có mã đó
async function layDonTheoMaKhach(soDon, maKhach) {
    const khach = await KHACH.layKhachTheoMa(maKhach);
    const don = khach && await layDon(null, 'd.so_don = @so AND d.ma_khach_hang = @kh', { so: soDon, kh: khach.ma_khach_hang });
    if (!don) throw new LoiHttp(404, 'Không tìm thấy đơn');
    return themQrCheckIn(don);
}

module.exports = {
  chiaKhungGio, gopKhung, phutTuGio, gioTuPhut, layGioHienTai,
  tinhTongTien, capNhatTongTien, capNhatTrangThaiThanhToan, guiThongBao, tinhTienCoc,
  themDichVu, xoaDichVu, traDoThue,
  taoDon, layDon, khoaDon, chinhSachHuy,
  checkIn, hoanThanhDon, giaHan, ghiNhanThanhToanQuay,
  taoYeuCauHoanTien, huyDon, xacNhanDaHoanTien, hetHanGiuCho,
    layDichVuKhaDung, themQrCheckIn, layDonChoKhach, layDonTheoMaKhach,
};
