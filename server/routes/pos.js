const express = require('express');
const { rows, one, exec, tx, HttpError } = require('../db');
const { h, bad, int, text, phone, email, isDate, RE } = require('../util');
const { auth } = require('../auth');
const B = require('../services/booking');
const P = require('../services/payment');
const S = require('../settings');
const { getGrid } = require('./public');

const r = express.Router();
r.use(auth());

const openShift = (uid, t) => one(`SELECT ma_ca FROM dbo.CaLamViec WHERE ma_nhan_vien = @u AND dong_luc IS NULL`, { u: uid }, t);
const needShift = h(async (req, res, next) => {
  const s = await openShift(req.user.id);
  if (!s) throw new HttpError(409, 'Bạn cần mở ca làm việc trước khi thực hiện thao tác này', { code: 'NO_SHIFT' });
  req.ca = s.ma_ca;
  next();
});
const detail = (t, id) => B.getOrder(t, 'd.ma_don = @id', { id });
const oid = (req) => int(req.params.id, 'Mã đơn');
const audit = (req, hanh_dong, doi_tuong, ma, cu, moi) => exec(
  `INSERT INTO dbo.NhatKyThaoTac (ma_nguoi_dung, hanh_dong, doi_tuong, ma_doi_tuong, gia_tri_cu, gia_tri_moi, dia_chi_ip) VALUES (@u, @a, @d, @m, @c, @n, @ip)`,
  { u: req.user.id, a: hanh_dong, d: doi_tuong, m: String(ma), c: cu ? JSON.stringify(cu) : null, n: moi ? JSON.stringify(moi) : null, ip: req.ip });

/* ------------------------------------------------------------ ca làm việc */
const shiftView = (id) => one(
  `SELECT ma_ca, ma_nhan_vien, ho_ten, CONVERT(VARCHAR(19), mo_luc, 126) AS mo_luc, CONVERT(VARCHAR(19), dong_luc, 126) AS dong_luc, tien_dau_ca,
          thu_tien_mat, thu_chuyen_khoan_qr, hoan_tien_mat, tien_mat_ly_thuyet, tien_mat_dem_cuoi_ca, chenh_lech FROM dbo.vw_ChotCa WHERE ma_ca = @id`, { id });

r.get('/shift', h(async (req, res) => {
  const s = await openShift(req.user.id);
  res.json(s ? await shiftView(s.ma_ca) : null);
}));
r.post('/shift/open', h(async (req, res) => {
  const tien = int(req.body?.tien_dau_ca ?? 0, 'Tiền đầu ca');
  if (tien < 0) throw bad('Tiền đầu ca không hợp lệ');
  if (await openShift(req.user.id)) throw new HttpError(409, 'Bạn đang có một ca chưa chốt');
  const x = await one('INSERT INTO dbo.CaLamViec (ma_nhan_vien, tien_dau_ca) OUTPUT inserted.ma_ca VALUES (@u, @t)', { u: req.user.id, t: tien });
  res.status(201).json(await shiftView(x.ma_ca));
}));
r.post('/shift/close', h(async (req, res) => {
  const s = await openShift(req.user.id);
  if (!s) throw new HttpError(409, 'Bạn chưa mở ca');
  const dem = int(req.body?.tien_mat_dem, 'Tiền mặt đã đếm');
  if (dem < 0) throw bad('Tiền mặt đã đếm không hợp lệ');
  const wait = await one(`SELECT COUNT(*) AS n FROM dbo.ThanhToan WHERE ma_ca = @c AND trang_thai = 'PENDING'`, { c: s.ma_ca });
  if (wait.n) throw new HttpError(409, 'Còn giao dịch QR đang chờ thanh toán trong ca. Hãy hủy hoặc chờ hoàn tất trước khi chốt ca.');
  await exec('UPDATE dbo.CaLamViec SET dong_luc = SYSDATETIME(), tien_mat_dem_cuoi_ca = @d, ghi_chu = @g WHERE ma_ca = @c',
    { d: dem, g: text(req.body?.ghi_chu, 255, 'ghi chú', false), c: s.ma_ca });
  res.json(await shiftView(s.ma_ca));
}));

/* ------------------------------------------------------------ sơ đồ sân & bảng điều khiển */
r.get('/floor', h(async (req, res) => {
  res.json(await rows(
    `SELECT v.ma_san, v.so_hieu_san, v.ten_san, v.ten_loai, v.mon, v.hang, v.trang_thai_hien_tai AS st, v.so_don_hien_tai AS so_don,
            CONVERT(VARCHAR(5), v.gio_dat_ke_tiep, 108) AS ke_tiep, d.ma_don, d.ten_khach, d.sdt_khach, d.trang_thai_thanh_toan AS pay, d.phai_thu,
            (SELECT MAX(CONVERT(VARCHAR(5), ct.gio_ket_thuc, 108)) FROM dbo.ChiTietDonDat ct
             WHERE ct.ma_don = d.ma_don AND ct.ma_san = v.ma_san AND ct.ngay_choi = CAST(SYSDATETIME() AS DATE) AND ct.con_hieu_luc = 1) AS den_luc
     FROM dbo.vw_TrangThaiSanHienTai v LEFT JOIN dbo.DonDatSan d ON d.so_don = v.so_don_hien_tai ORDER BY v.thu_tu, v.ma_san`));
}));

r.get('/grid', h(async (req, res) => {
  const mon = ['BADMINTON', 'PICKLEBALL'].includes(req.query.mon) ? req.query.mon : null;
  res.json(await getGrid(req.query.ngay, mon, true));
}));

r.get('/dashboard', h(async (req, res) => {
  const noShowAfter = await S.num('NO_SHOW_SAU_PHUT');
  const [noShow, refunds, lowStock, today, unpaid] = await Promise.all([
    rows(`SELECT ma_don, so_don, ten_khach, sdt_khach, trang_thai_thanh_toan AS pay, CONVERT(VARCHAR(16), bat_dau_som_nhat, 126) AS bat_dau, phut_tre
          FROM dbo.vw_DonCoTheNoShow WHERE phut_tre >= @m ORDER BY phut_tre DESC`, { m: noShowAfter }),
    one(`SELECT COUNT(*) AS n, ISNULL(SUM(so_tien), 0) AS tien FROM dbo.HoanTien WHERE trang_thai = 'PENDING'`),
    rows(`SELECT ten_san_pham, kha_dung, don_vi_tinh FROM dbo.vw_TonKhaDungThueDo WHERE can_nhap_them = 1`),
    one(`SELECT (SELECT COUNT(DISTINCT ct.ma_don) FROM dbo.ChiTietDonDat ct JOIN dbo.DonDatSan d ON d.ma_don = ct.ma_don
                 WHERE ct.ngay_choi = CAST(SYSDATETIME() AS DATE) AND ct.con_hieu_luc = 1 AND d.trang_thai_don IN ('CONFIRMED', 'CHECKED_IN', 'COMPLETED')) AS don_hom_nay,
                (SELECT ISNULL(SUM(so_tien), 0) FROM dbo.ThanhToan WHERE trang_thai = 'SUCCESS' AND CAST(ngay_thanh_toan AS DATE) = CAST(SYSDATETIME() AS DATE)) AS thu_hom_nay`),
    rows(`SELECT TOP 20 ma_don, so_don, ten_khach, con_phai_thu FROM dbo.vw_DonDatTongHop
          WHERE trang_thai_don = 'CHECKED_IN' AND con_phai_thu > 0 ORDER BY ma_don DESC`),
  ]);
  res.json({ no_show: noShow, hoan_cho: refunds, sap_het_hang: lowStock, hom_nay: today, dang_choi_chua_tt: unpaid });
}));

r.get('/products', h(async (req, res) => {
  res.json(await rows(`SELECT ma_san_pham, ten_san_pham, loai_san_pham, don_vi_tinh, don_gia, so_luong_ton, kha_dung, can_nhap_them FROM dbo.vw_TonKhaDungThueDo ORDER BY loai_san_pham DESC, ten_san_pham`));
}));

/* ------------------------------------------------------------ đơn đặt */
r.get('/orders', h(async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 60);
  const ngay = isDate(req.query.ngay) ? req.query.ngay : null;
  const tt = ['HOLDING', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED', 'CANCELLED', 'EXPIRED', 'NO_SHOW'].includes(req.query.tt) ? req.query.tt : null;
  res.json(await rows(
    `SELECT TOP 100 ma_don, so_don, kenh_dat, loai_don, ten_khach, sdt_khach, trang_thai_don, trang_thai_thanh_toan, phai_thu, con_phai_thu,
            CONVERT(VARCHAR(16), bat_dau_som_nhat, 126) AS bat_dau, CONVERT(VARCHAR(16), ngay_tao, 126) AS ngay_tao
     FROM dbo.vw_DonDatTongHop
     WHERE (@q = '' OR so_don LIKE @lk OR ten_khach LIKE @lk OR sdt_khach LIKE @lk)
       AND (@tt IS NULL OR trang_thai_don = @tt)
       AND (@ngay IS NULL OR CAST(ngay_tao AS DATE) = CAST(@ngay AS DATE) OR CAST(bat_dau_som_nhat AS DATE) = CAST(@ngay AS DATE))
     ORDER BY ma_don DESC`, { q, lk: `%${q}%`, tt, ngay }));
}));

r.get('/orders/by-code/:so', h(async (req, res) => {
  const o = await B.getOrder(null, 'd.so_don = @s', { s: String(req.params.so).trim().toUpperCase() });
  if (!o) throw new HttpError(404, 'Không tìm thấy đơn');
  res.json(o);
}));
r.get('/orders/:id', h(async (req, res) => {
  const o = await detail(null, oid(req));
  if (!o) throw new HttpError(404, 'Không tìm thấy đơn');
  res.json(o);
}));

r.post('/orders', needShift, h(async (req, res) => {
  const b = req.body || {};
  const khach = { ten: text(b.khach?.ten, 100, 'họ tên', false) || 'Khách vãng lai', sdt: phone(b.khach?.sdt, false), email: email(b.khach?.email, false) };
  const dv = Array.isArray(b.dich_vu) ? b.dich_vu.filter((x) => Number(x.so_luong) > 0) : [];
  const out = await tx(async (t) => {
    const o = await B.createOrder(t, { kenh: 'POS', nv: req.user.id, ca: req.ca, khach, slots: b.slots, dichVu: dv, maCode: b.ma_code || null, trangThai: 'CONFIRMED', ghiChu: text(b.ghi_chu, 500, 'ghi chú', false) });
    if (b.checkin) await B.checkIn(t, o.ma_don);
    if (b.thanh_toan && b.thanh_toan.phuong_thuc) await B.recordPayment(t, { ma_don: o.ma_don, ...b.thanh_toan, nv: req.user.id, ca: req.ca });
    return detail(t, o.ma_don);
  });
  res.status(201).json(out);
}));

const act = (path, fn, opts = {}) => r.post(path, ...(opts.shift ? [needShift] : []), h(async (req, res) => {
  const id = oid(req);
  const out = await tx(async (t) => { await fn(t, id, req); return detail(t, id); });
  res.json(out);
}));

act('/orders/:id/checkin', (t, id) => B.checkIn(t, id));
act('/orders/:id/checkout', (t, id) => B.checkout(t, id));
act('/orders/:id/extend', (t, id, req) => B.extend(t, id, req.body?.phut));
act('/orders/:id/move', (t, id, req) => B.moveCourt(t, id, int(req.body?.ma_san, 'Sân')));
act('/orders/:id/no-show', (t, id) => B.markNoShow(t, id));
act('/orders/:id/pay', (t, id, req) => B.recordPayment(t, { ma_don: id, ...req.body, nv: req.user.id, ca: req.ca }), { shift: true });

act('/orders/:id/services', async (t, id, req) => {
  const d = await B.lockOrder(t, id);
  if (['CANCELLED', 'EXPIRED', 'NO_SHOW', 'COMPLETED'].includes(d.st)) throw new HttpError(409, 'Không thể thêm dịch vụ vào đơn ở trạng thái này');
  await B.addServiceItems(t, id, [{ ma_san_pham: req.body?.ma_san_pham, so_luong: req.body?.so_luong }], req.user.id);
  await B.recalc(t, id);
});

r.delete('/orders/:id/services/:dv', h(async (req, res) => {
  const id = oid(req);
  res.json(await tx(async (t) => {
    const d = await B.lockOrder(t, id);
    if (['CANCELLED', 'EXPIRED', 'NO_SHOW', 'COMPLETED'].includes(d.st)) throw new HttpError(409, 'Không thể sửa dịch vụ của đơn ở trạng thái này');
    await B.removeService(t, id, int(req.params.dv, 'Dịch vụ'), req.user.id);
    await B.recalc(t, id);
    return detail(t, id);
  }));
}));

act('/orders/:id/services/:dv/return', async (t, id, req) => {
  await B.lockOrder(t, id);
  await B.returnRental(t, id, int(req.params.dv, 'Dịch vụ'), req.body?.so_luong);
});

act('/orders/:id/discount', async (t, id, req) => {
  const code = String(req.body?.ma_code || '').trim();
  if (code) {
    await B.lockOrder(t, id);
    await B.attachPromo(t, id, code, 'POS');
    await B.recalc(t, id);
  } else {
    if (req.user.vai_tro !== 'ADMIN') throw new HttpError(403, 'Chỉ quản lý mới được giảm giá thủ công. Nhân viên hãy dùng mã giảm giá.');
    await B.setManualDiscount(t, id, req.body?.so_tien);
    await audit(req, 'GIAM_GIA', 'DonDatSan', id, null, { so_tien: req.body?.so_tien, ly_do: req.body?.ly_do || null });
  }
});

r.post('/orders/:id/cancel', h(async (req, res) => {
  const id = oid(req);
  let pct = null;
  if (req.body?.hoan_phan_tram != null && req.body.hoan_phan_tram !== '') {
    if (req.user.vai_tro !== 'ADMIN') throw new HttpError(403, 'Chỉ quản lý mới được thay đổi tỷ lệ hoàn tiền');
    pct = int(req.body.hoan_phan_tram, 'Tỷ lệ hoàn');
    if (pct < 0 || pct > 100) throw bad('Tỷ lệ hoàn phải từ 0 đến 100');
  }
  const out = await tx(async (t) => {
    const rs = await B.cancelOrder(t, id, { by: req.user.id, ly_do: text(req.body?.ly_do, 200, 'lý do hủy'), pct });
    return { ...rs, order: await detail(t, id) };
  });
  await audit(req, 'HUY_DON', 'DonDatSan', id, null, { ly_do: req.body?.ly_do, hoan_phan_tram: out.hoan_phan_tram });
  res.json(out);
}));

r.post('/orders/:id/pay-qr', needShift, h(async (req, res) => {
  const id = oid(req);
  const pay = await P.startPayment(id, { nv: req.user.id, ca: req.ca, expireMin: 15, amount: req.body?.so_tien ? Number(req.body.so_tien) : null });
  res.json(pay);
}));
r.post('/orders/:id/mock-pay', h(async (req, res) => {
  const o = await detail(null, oid(req));
  if (!o) throw new HttpError(404, 'Không tìm thấy đơn');
  await P.mockPay(o.so_don);
  res.json(await detail(null, o.ma_don));
}));

r.post('/orders/:id/invoice/print', h(async (req, res) => {
  const n = await exec('UPDATE dbo.HoaDon SET so_lan_in = so_lan_in + 1 WHERE ma_don = @id', { id: oid(req) });
  if (!n) throw new HttpError(409, 'Đơn chưa có hóa đơn (cần thanh toán đủ)');
  res.json(await detail(null, oid(req)));
}));

/* ------------------------------------------------------------ bán hàng lẻ */
r.post('/sales', needShift, h(async (req, res) => {
  const b = req.body || {};
  const items = Array.isArray(b.items) ? b.items.filter((x) => Number(x.so_luong) > 0) : [];
  if (!items.length) throw bad('Giỏ hàng trống');
  const out = await tx(async (t) => {
    const o = await B.createOrder(t, { kenh: 'POS', nv: req.user.id, ca: req.ca, loai: 'BAN_DICH_VU', khach: { ten: text(b.ten_khach, 100, 'tên khách', false) || 'Khách lẻ' },
      dichVu: items, maCode: b.ma_code || null, trangThai: 'CONFIRMED' });
    await B.recordPayment(t, { ma_don: o.ma_don, phuong_thuc: b.phuong_thuc, so_tien: null, tien_khach_dua: b.tien_khach_dua, nv: req.user.id, ca: req.ca });
    await exec(`UPDATE dbo.DonDatSan SET trang_thai_don = 'COMPLETED' WHERE ma_don = @id AND trang_thai_thanh_toan = 'PAID'`, { id: o.ma_don }, t);
    return detail(t, o.ma_don);
  });
  res.status(201).json(out);
}));

/* ------------------------------------------------------------ đặt cố định */
r.get('/recurring', h(async (req, res) => {
  res.json(await rows(
    `SELECT c.ma_dat_co_dinh, c.ten_khach, c.sdt_khach, c.email_khach, c.ma_san, s.ten_san, c.thu_trong_tuan, CONVERT(VARCHAR(5), c.gio_bat_dau, 108) AS tu,
            CONVERT(VARCHAR(5), c.gio_ket_thuc, 108) AS den, CONVERT(VARCHAR(10), c.tu_ngay, 23) AS tu_ngay, CONVERT(VARCHAR(10), c.den_ngay, 23) AS den_ngay,
            c.trang_thai, c.ghi_chu
     FROM dbo.DatCoDinh c JOIN dbo.SanDau s ON s.ma_san = c.ma_san ORDER BY CASE c.trang_thai WHEN 'ACTIVE' THEN 0 WHEN 'PAUSED' THEN 1 ELSE 2 END, c.ma_dat_co_dinh DESC`));
}));
r.post('/recurring', h(async (req, res) => {
  const b = req.body || {};
  const tu = String(b.tu || ''), den = String(b.den || '');
  if (!RE.time.test(tu) || !RE.time.test(den) || B.toMin(den) <= B.toMin(tu) || B.toMin(tu) % 30 || B.toMin(den) % 30) throw bad('Giờ không hợp lệ (mốc 30 phút)');
  if (!isDate(b.tu_ngay) || (b.den_ngay && !isDate(b.den_ngay)) || (b.den_ngay && b.den_ngay < b.tu_ngay)) throw bad('Ngày áp dụng không hợp lệ');
  const thu = int(b.thu_trong_tuan, 'Thứ');
  if (thu < 1 || thu > 7) throw bad('Thứ không hợp lệ');
  const x = await one(
    `INSERT INTO dbo.DatCoDinh (ten_khach, sdt_khach, email_khach, ma_san, thu_trong_tuan, gio_bat_dau, gio_ket_thuc, tu_ngay, den_ngay, ghi_chu, ma_nhan_vien_tao)
     OUTPUT inserted.ma_dat_co_dinh VALUES (@ten, @sdt, @em, @san, @thu, @tu, @den, @tn, @dn, @gc, @nv)`,
    { ten: text(b.ten_khach, 100, 'họ tên'), sdt: phone(b.sdt_khach), em: email(b.email_khach, false), san: int(b.ma_san, 'Sân'), thu, tu, den,
      tn: b.tu_ngay, dn: b.den_ngay || null, gc: text(b.ghi_chu, 255, 'ghi chú', false), nv: req.user.id });
  const report = await B.generateRecurring(4);
  res.status(201).json({ ma_dat_co_dinh: x.ma_dat_co_dinh, ...report });
}));
r.post('/recurring/:id/status', h(async (req, res) => {
  const st = req.body?.trang_thai;
  if (!['ACTIVE', 'PAUSED', 'ENDED'].includes(st)) throw bad('Trạng thái không hợp lệ');
  await exec('UPDATE dbo.DatCoDinh SET trang_thai = @s WHERE ma_dat_co_dinh = @id', { s: st, id: oid(req) });
  res.json({ ok: true });
}));

/* ------------------------------------------------------------ hoàn tiền */
r.get('/refunds', h(async (req, res) => {
  const tt = ['PENDING', 'DONE', 'FAILED'].includes(req.query.tt) ? req.query.tt : null;
  res.json(await rows(
    `SELECT TOP 100 h.ma_hoan_tien, h.ma_don, d.so_don, d.ten_khach, d.sdt_khach, h.so_tien, h.phuong_thuc, h.ly_do, h.trang_thai, h.ma_giao_dich_hoan,
            CONVERT(VARCHAR(16), h.ngay_tao, 126) AS ngay_tao, CONVERT(VARCHAR(16), h.ngay_hoan, 126) AS ngay_hoan
     FROM dbo.HoanTien h JOIN dbo.DonDatSan d ON d.ma_don = h.ma_don WHERE (@tt IS NULL OR h.trang_thai = @tt) ORDER BY h.ma_hoan_tien DESC`, { tt }));
}));
r.post('/refunds/:id/complete', h(async (req, res) => {
  const id = oid(req);
  const hr = await one('SELECT ma_don, phuong_thuc, ma_thanh_toan, so_tien FROM dbo.HoanTien WHERE ma_hoan_tien = @id', { id });
  if (!hr) throw new HttpError(404, 'Không tìm thấy yêu cầu hoàn tiền');
  let ca = null;
  if (hr.phuong_thuc === 'CASH') {
    const s = await openShift(req.user.id);
    if (!s && req.user.vai_tro !== 'ADMIN') throw new HttpError(409, 'Hoàn tiền mặt cần mở ca làm việc để đối chiếu cuối ca', { code: 'NO_SHIFT' });
    ca = s ? s.ma_ca : null;
  }
  await tx(async (t) => {
    const n = await exec(`UPDATE dbo.HoanTien SET trang_thai = 'DONE', ngay_hoan = SYSDATETIME(), ma_nguoi_duyet = @u, ma_ca = @ca, ma_giao_dich_hoan = @g
                          WHERE ma_hoan_tien = @id AND trang_thai = 'PENDING'`, { u: req.user.id, ca, g: text(req.body?.ma_giao_dich_hoan, 100, 'mã giao dịch', false), id }, t);
    if (!n) throw new HttpError(409, 'Yêu cầu này đã được xử lý');
    await exec(`UPDATE p SET p.trang_thai = 'REFUNDED' FROM dbo.ThanhToan p
                WHERE p.ma_thanh_toan = @tt AND p.so_tien <= (SELECT ISNULL(SUM(so_tien), 0) FROM dbo.HoanTien WHERE ma_thanh_toan = p.ma_thanh_toan AND trang_thai = 'DONE')`, { tt: hr.ma_thanh_toan }, t);
    await B.refreshPayStatus(t, hr.ma_don);
    await B.notify(t, hr.ma_don, 'HOAN_TIEN');
  });
  await audit(req, 'HOAN_TIEN', 'HoanTien', id, null, { so_tien: hr.so_tien });
  res.json({ ok: true });
}));
r.post('/refunds/:id/fail', h(async (req, res) => {
  const n = await exec(`UPDATE dbo.HoanTien SET trang_thai = 'FAILED' WHERE ma_hoan_tien = @id AND trang_thai = 'PENDING'`, { id: oid(req) });
  if (!n) throw new HttpError(409, 'Yêu cầu này đã được xử lý');
  res.json({ ok: true });
}));

module.exports = r;
