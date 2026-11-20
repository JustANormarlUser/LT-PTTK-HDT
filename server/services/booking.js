const { sql, rows, one, exec, tx, HttpError, sqlErrNo } = require('../db');
const { RE, isDate, addDays } = require('../util');
const S = require('../settings');

const pad = (n) => String(n).padStart(2, '0');
const toMin = (t) => { const [h, m] = t.split(':'); return +h * 60 + +m; };
const fromMin = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
const bad = (m) => new HttpError(400, m);
const conflict = (m, extra) => new HttpError(409, m, extra);

const nowVN = (t) => one(`SELECT CONVERT(VARCHAR(10), SYSDATETIME(), 23) AS d, CONVERT(VARCHAR(5), SYSDATETIME(), 108) AS t`, {}, t);

/* ------------------------------------------------------------------ khung giờ */
function expandSlots(slots, maxHalves = 96) {
  if (!Array.isArray(slots) || !slots.length) throw bad('Chưa chọn khung giờ nào');
  const out = [], seen = new Set();
  for (const s of slots) {
    const san = Number(s.ma_san);
    if (!Number.isInteger(san) || !isDate(s.ngay) || !RE.time.test(s.tu || '') || !RE.time.test(s.den || '')) throw bad('Khung giờ không hợp lệ');
    const a = toMin(s.tu), b = toMin(s.den);
    if (a % 30 || b % 30 || b <= a) throw bad('Khung giờ phải theo mốc 30 phút và giờ kết thúc sau giờ bắt đầu');
    for (let m = a; m < b; m += 30) {
      const k = `${san}|${s.ngay}|${m}`;
      if (seen.has(k)) throw bad('Có khung giờ bị trùng trong cùng một đơn');
      seen.add(k);
      out.push({ ma_san: san, ngay: s.ngay, gio_bat_dau: fromMin(m), gio_ket_thuc: fromMin(m + 30) });
    }
  }
  if (out.length > maxHalves) throw bad('Một đơn đặt tối đa 48 giờ');
  return out;
}

function mergeSlotRows(list) {
  const sorted = [...list].sort((a, b) => a.ngay.localeCompare(b.ngay) || a.ma_san - b.ma_san || a.tu.localeCompare(b.tu));
  const out = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && last.ma_san === r.ma_san && last.ngay === r.ngay && last.den === r.tu) {
      last.den = r.den; last.thanh_tien += Number(r.thanh_tien || 0);
    } else out.push({ ma_san: r.ma_san, ten_san: r.ten_san, ngay: r.ngay, tu: r.tu, den: r.den, thanh_tien: Number(r.thanh_tien || 0) });
  }
  return out;
}

async function checkNotPast(t, halves, kenh) {
  const n = await nowVN(t), nowKey = `${n.d} ${n.t}`, maxDay = addDays(n.d, 90);
  for (const h of halves) {
    if (h.ngay > maxDay) throw bad('Chỉ nhận đặt trước tối đa 90 ngày');
    const key = `${h.ngay} ${kenh === 'POS' ? h.gio_ket_thuc : h.gio_bat_dau}`;
    if (kenh === 'POS' ? key <= nowKey : key < nowKey) throw bad('Không thể đặt khung giờ đã qua');
  }
}

async function priceHalves(t, halves) {
  const j = JSON.stringify(halves.map((h, i) => ({ i, ma_san: h.ma_san, ngay: h.ngay, gio: h.gio_bat_dau })));
  const r = await rows(
    `SELECT j.i, dbo.fn_GiaGio(j.ma_san, j.ngay, j.gio) AS gia
     FROM OPENJSON(@j) WITH (i INT '$.i', ma_san INT '$.ma_san', ngay DATE '$.ngay', gio TIME(0) '$.gio') AS j`, { j }, t);
  const price = new Map(r.map((x) => [x.i, x.gia]));
  return halves.map((h, i) => {
    const g = price.get(i);
    if (g == null) throw bad(`Chưa có bảng giá cho khung ${h.gio_bat_dau} ngày ${h.ngay}. Vui lòng liên hệ quán.`);
    return { ...h, gia: Number(g) };
  });
}

async function insertHalves(t, ma_don, priced) {
  const j = JSON.stringify(priced);
  await exec(
    `INSERT INTO dbo.ChiTietDonDat (ma_don, ma_san, ngay_choi, gio_bat_dau, gio_ket_thuc, don_gia_gio)
     SELECT @ma_don, ma_san, ngay, gio_bat_dau, gio_ket_thuc, gia
     FROM OPENJSON(@j) WITH (ma_san INT, ngay DATE, gio_bat_dau TIME(0), gio_ket_thuc TIME(0), gia DECIMAL(12,0))`,
    { ma_don, j }, t);
}

/* ------------------------------------------------------------------ khuyến mãi */
function tinhGiam(km, tong) {
  if (tong < Number(km.don_toi_thieu || 0)) return 0;
  let g = km.loai_giam === 'PERCENT' ? Math.floor((tong * Number(km.gia_tri)) / 100) : Number(km.gia_tri);
  if (km.loai_giam === 'PERCENT' && km.giam_toi_da) g = Math.min(g, Number(km.giam_toi_da));
  return Math.max(0, Math.min(g, tong));
}

async function findPromo(t, code, kenh) {
  const km = await one(
    `SELECT ma_khuyen_mai, ma_code, ten, loai_giam, gia_tri, giam_toi_da, don_toi_thieu FROM dbo.KhuyenMai
     WHERE ma_code = @c AND dang_hoat_dong = 1 AND tu_ngay <= CAST(SYSDATETIME() AS DATE)
       AND (den_ngay IS NULL OR den_ngay >= CAST(SYSDATETIME() AS DATE))
       AND (so_luot_toi_da IS NULL OR so_luot_da_dung < so_luot_toi_da)
       AND ap_dung_kenh IN ('TAT_CA', @k)`,
    { c: String(code || '').trim().toUpperCase(), k: kenh }, t);
  if (!km) throw bad('Mã giảm giá không hợp lệ, đã hết hạn hoặc hết lượt dùng');
  return km;
}

async function attachPromo(t, ma_don, code, kenh) {
  const km = await findPromo(t, code, kenh);
  const d = await one('SELECT ma_khuyen_mai FROM dbo.DonDatSan WHERE ma_don = @id', { id: ma_don }, t);
  if (d.ma_khuyen_mai) throw bad('Đơn này đã áp dụng một mã giảm giá');
  const tot = await totals(t, ma_don);
  if (tot.tong < Number(km.don_toi_thieu)) throw bad(`Mã này áp dụng cho đơn từ ${Number(km.don_toi_thieu).toLocaleString('vi-VN')}đ`);
  const n = await exec(`UPDATE dbo.KhuyenMai SET so_luot_da_dung = so_luot_da_dung + 1
                        WHERE ma_khuyen_mai = @id AND (so_luot_toi_da IS NULL OR so_luot_da_dung < so_luot_toi_da)`, { id: km.ma_khuyen_mai }, t);
  if (!n) throw bad('Mã giảm giá đã hết lượt dùng');
  await exec('UPDATE dbo.DonDatSan SET ma_khuyen_mai = @k WHERE ma_don = @id', { k: km.ma_khuyen_mai, id: ma_don }, t);
}

/* ------------------------------------------------------------------ tổng tiền & trạng thái thanh toán */
async function totals(t, ma_don) {
  const d = await one(
    `SELECT ISNULL((SELECT SUM(thanh_tien) FROM dbo.ChiTietDonDat WHERE ma_don = @id AND con_hieu_luc = 1), 0) AS san,
            ISNULL((SELECT SUM(thanh_tien) FROM dbo.DichVuDonDat WHERE ma_don = @id), 0) AS dv`, { id: ma_don }, t);
  return { san: Number(d.san), dv: Number(d.dv), tong: Number(d.san) + Number(d.dv) };
}

async function recalc(t, ma_don) {
  const d = await one('SELECT ma_khuyen_mai, giam_gia FROM dbo.DonDatSan WHERE ma_don = @id', { id: ma_don }, t);
  const { tong } = await totals(t, ma_don);
  let giam = Math.min(Number(d.giam_gia), tong);
  if (d.ma_khuyen_mai) {
    const km = await one('SELECT loai_giam, gia_tri, giam_toi_da, don_toi_thieu FROM dbo.KhuyenMai WHERE ma_khuyen_mai = @id', { id: d.ma_khuyen_mai }, t);
    giam = tinhGiam(km, tong);
  }
  await exec('UPDATE dbo.DonDatSan SET tong_tien = @tong, giam_gia = @giam WHERE ma_don = @id', { tong, giam, id: ma_don }, t);
  await refreshPayStatus(t, ma_don);
  return { tong, giam };
}

async function notify(t, ma_don, loai) {
  await exec(`INSERT INTO dbo.ThongBao (ma_don, loai_su_kien, kenh) VALUES (@id, @l, 'EMAIL')`, { id: ma_don, l: loai }, t);
}

async function refreshPayStatus(t, ma_don) {
  const r = await one(
    `SELECT d.phai_thu, d.trang_thai_thanh_toan AS cur, d.trang_thai_don AS st, d.gio_ra_thuc_te AS gio_ra,
            ISNULL((SELECT SUM(so_tien) FROM dbo.ThanhToan WHERE ma_don = d.ma_don AND trang_thai = 'SUCCESS'), 0) AS thu,
            ISNULL((SELECT SUM(so_tien) FROM dbo.HoanTien WHERE ma_don = d.ma_don AND trang_thai = 'DONE'), 0) AS hoan
     FROM dbo.DonDatSan d WHERE d.ma_don = @id`, { id: ma_don }, t);
  if (r.st === 'COMPLETED') return;
  const thu = Number(r.thu), hoan = Number(r.hoan), net = thu - hoan, phai = Number(r.phai_thu);
  let pay = 'PENDING';
  if (['CANCELLED', 'EXPIRED', 'NO_SHOW'].includes(r.st)) pay = thu > 0 && hoan >= thu ? 'REFUNDED' : thu > 0 ? 'PAID' : 'PENDING';
  else if (thu > 0 && hoan >= thu) pay = 'REFUNDED';
  else if (phai > 0 && net >= phai) pay = 'PAID';
  else if (net > 0) pay = 'PARTIAL';

  const confirmNow = r.st === 'HOLDING' && net > 0;
  await exec(`UPDATE dbo.DonDatSan SET trang_thai_thanh_toan = @p
              ${confirmNow ? ", trang_thai_don = 'CONFIRMED', het_han_giu_cho = NULL" : ''} WHERE ma_don = @id`, { p: pay, id: ma_don }, t);
  if (confirmNow) await notify(t, ma_don, 'XAC_NHAN');
  if (pay === 'PAID') {
    await ensureInvoice(t, ma_don);
    if (r.st === 'CHECKED_IN' && r.gio_ra) await exec(`UPDATE dbo.DonDatSan SET trang_thai_don = 'COMPLETED' WHERE ma_don = @id`, { id: ma_don }, t);
  }
}

async function ensureInvoice(t, ma_don, nv) {
  const s = await one('SELECT giam_gia FROM dbo.DonDatSan WHERE ma_don = @id', { id: ma_don }, t);
  const tot = await totals(t, ma_don);
  const giam = Math.min(Number(s.giam_gia), tot.tong);
  const ex = await one('SELECT ma_hoa_don FROM dbo.HoaDon WHERE ma_don = @id', { id: ma_don }, t);
  if (ex) {
    await exec('UPDATE dbo.HoaDon SET tien_san = @a, tien_dich_vu = @b, giam_gia = @g WHERE ma_hoa_don = @h', { a: tot.san, b: tot.dv, g: giam, h: ex.ma_hoa_don }, t);
  } else {
    const n = await one(`SELECT NEXT VALUE FOR dbo.sq_HoaDon AS n, CONVERT(VARCHAR(6), SYSDATETIME(), 12) AS d`, {}, t);
    await exec(`INSERT INTO dbo.HoaDon (ma_don, so_hoa_don, tien_san, tien_dich_vu, giam_gia, ma_nhan_vien_lap)
                VALUES (@id, @so, @a, @b, @g, @nv)`,
      { id: ma_don, so: `HD${n.d}-${String(n.n).padStart(5, '0')}`, a: tot.san, b: tot.dv, g: giam, nv: nv || null }, t);
  }
}

/* ------------------------------------------------------------------ dịch vụ / kho */
async function addServiceItems(t, ma_don, items, nv) {
  const merged = new Map();
  for (const it of items || []) {
    const id = Number(it.ma_san_pham), qty = Number(it.so_luong);
    if (!Number.isInteger(id) || !Number.isInteger(qty) || qty <= 0 || qty > 200) throw bad('Dịch vụ không hợp lệ');
    merged.set(id, (merged.get(id) || 0) + qty);
  }
  for (const [id, qty] of merged) {
    const sp = await one(
      `SELECT ten_san_pham, loai_san_pham, don_gia, so_luong_ton FROM dbo.SanPham WITH (UPDLOCK, ROWLOCK)
       WHERE ma_san_pham = @id AND dang_kinh_doanh = 1`, { id }, t);
    if (!sp) throw new HttpError(404, 'Sản phẩm không tồn tại hoặc đã ngừng kinh doanh');
    if (sp.loai_san_pham === 'THUE_DO') {
      const r = await one(
        `SELECT ISNULL(SUM(dv.so_luong - dv.so_luong_da_tra), 0) AS dang
         FROM dbo.DichVuDonDat dv JOIN dbo.DonDatSan d ON d.ma_don = dv.ma_don
         WHERE dv.ma_san_pham = @id AND d.trang_thai_don IN ('HOLDING', 'CONFIRMED', 'CHECKED_IN')`, { id }, t);
      if (sp.so_luong_ton - Number(r.dang) < qty) throw conflict(`Không đủ "${sp.ten_san_pham}" để cho thuê (còn ${Math.max(0, sp.so_luong_ton - Number(r.dang))})`);
    } else {
      const u = await one(
        `UPDATE dbo.SanPham SET so_luong_ton = so_luong_ton - @n OUTPUT inserted.so_luong_ton AS ton
         WHERE ma_san_pham = @id AND so_luong_ton >= @n`, { id, n: qty }, t);
      if (!u) throw conflict(`"${sp.ten_san_pham}" không đủ tồn kho (còn ${sp.so_luong_ton})`);
      await exec(`INSERT INTO dbo.LichSuKho (ma_san_pham, loai, so_luong_thay_doi, ton_sau, ma_don, ma_nguoi_dung, ghi_chu)
                  VALUES (@id, 'BAN', @d, @ton, @don, @nv, N'Bán kèm đơn')`, { id, d: -qty, ton: u.ton, don: ma_don, nv: nv || null }, t);
    }
    await exec(`INSERT INTO dbo.DichVuDonDat (ma_don, ma_san_pham, so_luong, don_gia, ma_nhan_vien_them) VALUES (@don, @id, @n, @g, @nv)`,
      { don: ma_don, id, n: qty, g: sp.don_gia, nv: nv || null }, t);
  }
}

async function removeService(t, ma_don, dvId, nv) {
  const dv = await one(
    `SELECT dv.ma_dich_vu_don, dv.ma_san_pham, dv.so_luong, dv.so_luong_da_tra, p.loai_san_pham
     FROM dbo.DichVuDonDat dv JOIN dbo.SanPham p ON p.ma_san_pham = dv.ma_san_pham
     WHERE dv.ma_dich_vu_don = @dv AND dv.ma_don = @don`, { dv: dvId, don: ma_don }, t);
  if (!dv) throw new HttpError(404, 'Không tìm thấy dịch vụ trong đơn');
  if (dv.loai_san_pham !== 'THUE_DO') {
    const u = await one('UPDATE dbo.SanPham SET so_luong_ton = so_luong_ton + @n OUTPUT inserted.so_luong_ton AS ton WHERE ma_san_pham = @id', { n: dv.so_luong, id: dv.ma_san_pham }, t);
    await exec(`INSERT INTO dbo.LichSuKho (ma_san_pham, loai, so_luong_thay_doi, ton_sau, ma_don, ma_nguoi_dung, ghi_chu)
                VALUES (@id, 'HOAN_BAN', @d, @ton, @don, @nv, N'Xóa dịch vụ khỏi đơn')`, { id: dv.ma_san_pham, d: dv.so_luong, ton: u.ton, don: ma_don, nv: nv || null }, t);
  }
  await exec('DELETE FROM dbo.DichVuDonDat WHERE ma_dich_vu_don = @dv', { dv: dvId }, t);
}

async function returnRental(t, ma_don, dvId, qty) {
  const dv = await one(
    `SELECT dv.so_luong, dv.so_luong_da_tra, p.loai_san_pham FROM dbo.DichVuDonDat dv
     JOIN dbo.SanPham p ON p.ma_san_pham = dv.ma_san_pham WHERE dv.ma_dich_vu_don = @dv AND dv.ma_don = @don`, { dv: dvId, don: ma_don }, t);
  if (!dv) throw new HttpError(404, 'Không tìm thấy dịch vụ trong đơn');
  if (dv.loai_san_pham !== 'THUE_DO') throw bad('Chỉ đồ cho thuê mới có thao tác trả đồ');
  const n = qty == null ? dv.so_luong - dv.so_luong_da_tra : Number(qty);
  if (!Number.isInteger(n) || n <= 0 || dv.so_luong_da_tra + n > dv.so_luong) throw bad('Số lượng trả không hợp lệ');
  await exec('UPDATE dbo.DichVuDonDat SET so_luong_da_tra = so_luong_da_tra + @n, ngay_tra = SYSDATETIME() WHERE ma_dich_vu_don = @dv', { n, dv: dvId }, t);
}

async function restoreResources(t, ma_don) {
  const did = await one(`SELECT 1 AS x FROM dbo.LichSuKho WHERE ma_don = @id AND ghi_chu = N'Hoàn kho do đơn không còn hiệu lực'`, { id: ma_don }, t);
  if (!did) {
    const items = await rows(
      `SELECT dv.ma_san_pham, SUM(dv.so_luong) AS n FROM dbo.DichVuDonDat dv JOIN dbo.SanPham p ON p.ma_san_pham = dv.ma_san_pham
       WHERE dv.ma_don = @id AND p.loai_san_pham <> 'THUE_DO' GROUP BY dv.ma_san_pham`, { id: ma_don }, t);
    for (const it of items) {
      const u = await one('UPDATE dbo.SanPham SET so_luong_ton = so_luong_ton + @n OUTPUT inserted.so_luong_ton AS ton WHERE ma_san_pham = @id', { n: it.n, id: it.ma_san_pham }, t);
      await exec(`INSERT INTO dbo.LichSuKho (ma_san_pham, loai, so_luong_thay_doi, ton_sau, ma_don, ghi_chu)
                  VALUES (@id, 'HOAN_BAN', @n, @ton, @don, N'Hoàn kho do đơn không còn hiệu lực')`, { id: it.ma_san_pham, n: it.n, ton: u.ton, don: ma_don }, t);
    }
  }
  const d = await one('SELECT ma_khuyen_mai FROM dbo.DonDatSan WHERE ma_don = @id', { id: ma_don }, t);
  if (d && d.ma_khuyen_mai) {
    await exec('UPDATE dbo.KhuyenMai SET so_luot_da_dung = so_luot_da_dung - 1 WHERE ma_khuyen_mai = @k AND so_luot_da_dung > 0', { k: d.ma_khuyen_mai }, t);
    await exec('UPDATE dbo.DonDatSan SET ma_khuyen_mai = NULL WHERE ma_don = @id', { id: ma_don }, t);
  }
}

/* ------------------------------------------------------------------ tạo đơn */
async function createOrder(t, o) {
  const kenh = o.kenh, isDV = o.loai === 'BAN_DICH_VU';
  let priced = [];
  if (!isDV) {
    const halves = expandSlots(o.slots);
    await checkNotPast(t, halves, kenh);
    priced = await priceHalves(t, halves);
  }
  const n = await one(`SELECT NEXT VALUE FOR dbo.sq_SoDon AS n, CONVERT(VARCHAR(6), SYSDATETIME(), 12) AS d`, {}, t);
  const so_don = `MN${n.d}-${String(n.n).padStart(5, '0')}`;
  const holding = o.trangThai === 'HOLDING';
  const hold = holding ? await S.num('THOI_GIAN_GIU_CHO_PHUT') : 0;
  const ins = await one(
    `INSERT INTO dbo.DonDatSan (so_don, ma_nhan_vien_tao, ma_ca, kenh_dat, loai_don, ten_khach, sdt_khach, email_khach,
        ma_dat_co_dinh, trang_thai_don, het_han_giu_cho, ghi_chu)
     OUTPUT inserted.ma_don
     VALUES (@so, @nv, @ca, @kenh, @loai, @ten, @sdt, @email, @cd, @tt,
        CASE WHEN @hold > 0 THEN DATEADD(MINUTE, @hold, SYSDATETIME()) END, @ghi)`,
    { so: so_don, nv: o.nv || null, ca: o.ca || null, kenh, loai: o.loai || 'DAT_SAN', ten: o.khach?.ten || null,
      sdt: o.khach?.sdt || null, email: o.khach?.email || null, cd: o.maDatCoDinh || null, tt: o.trangThai, hold, ghi: o.ghiChu || null }, t);
  const ma_don = ins.ma_don;
  if (priced.length) await insertHalves(t, ma_don, priced);
  if (o.dichVu && o.dichVu.length) await addServiceItems(t, ma_don, o.dichVu, o.nv);
  if (o.maCode) await attachPromo(t, ma_don, o.maCode, kenh);
  await recalc(t, ma_don);
  return { ma_don, so_don };
}

/* ------------------------------------------------------------------ chi tiết đơn */
async function getOrder(t, where, params) {
  const d = await one(
    `SELECT d.ma_don, d.so_don, d.kenh_dat, d.loai_don, d.ten_khach, d.sdt_khach, d.email_khach, d.trang_thai_don, d.trang_thai_thanh_toan,
            d.tong_tien, d.giam_gia, d.phai_thu, d.tien_coc_yeu_cau, d.ma_khuyen_mai, km.ma_code, d.ghi_chu, d.ly_do_huy, d.ma_dat_co_dinh,
            CONVERT(VARCHAR(19), d.ngay_tao, 126) AS ngay_tao, CONVERT(VARCHAR(19), d.het_han_giu_cho, 126) AS het_han,
            CONVERT(VARCHAR(19), d.gio_vao_thuc_te, 126) AS gio_vao, CONVERT(VARCHAR(19), d.gio_ra_thuc_te, 126) AS gio_ra,
            ISNULL(thu.t, 0) - ISNULL(hoan.t, 0) AS da_thanh_toan,
            d.phai_thu - (ISNULL(thu.t, 0) - ISNULL(hoan.t, 0)) AS con_phai_thu,
            ISNULL(cho.t, 0) AS hoan_dang_cho
     FROM dbo.DonDatSan d
     LEFT JOIN dbo.KhuyenMai km ON km.ma_khuyen_mai = d.ma_khuyen_mai
     OUTER APPLY (SELECT SUM(so_tien) AS t FROM dbo.ThanhToan WHERE ma_don = d.ma_don AND trang_thai = 'SUCCESS') thu
     OUTER APPLY (SELECT SUM(so_tien) AS t FROM dbo.HoanTien WHERE ma_don = d.ma_don AND trang_thai = 'DONE') hoan
     OUTER APPLY (SELECT SUM(so_tien) AS t FROM dbo.HoanTien WHERE ma_don = d.ma_don AND trang_thai = 'PENDING') cho
     WHERE ${where}`, params, t);
  if (!d) return null;
  const id = d.ma_don;
  const slotRows = await rows(
    `SELECT ct.ma_san, s.ten_san, CONVERT(VARCHAR(10), ct.ngay_choi, 23) AS ngay, CONVERT(VARCHAR(5), ct.gio_bat_dau, 108) AS tu,
            CONVERT(VARCHAR(5), ct.gio_ket_thuc, 108) AS den, ct.thanh_tien, ct.con_hieu_luc
     FROM dbo.ChiTietDonDat ct JOIN dbo.SanDau s ON s.ma_san = ct.ma_san WHERE ct.ma_don = @id`, { id }, t);
  d.lich = mergeSlotRows(slotRows.filter((x) => x.con_hieu_luc));
  d.lich_huy = mergeSlotRows(slotRows.filter((x) => !x.con_hieu_luc));
  d.dich_vu = await rows(
    `SELECT dv.ma_dich_vu_don, p.ten_san_pham, p.loai_san_pham, p.don_vi_tinh, dv.so_luong, dv.don_gia, dv.thanh_tien, dv.so_luong_da_tra
     FROM dbo.DichVuDonDat dv JOIN dbo.SanPham p ON p.ma_san_pham = dv.ma_san_pham WHERE dv.ma_don = @id ORDER BY dv.ma_dich_vu_don`, { id }, t);
  d.thanh_toan = await rows(
    `SELECT ma_thanh_toan, phuong_thuc, muc_dich, so_tien, tien_khach_dua, tien_thoi, trang_thai, CONVERT(VARCHAR(19), ngay_thanh_toan, 126) AS ngay
     FROM dbo.ThanhToan WHERE ma_don = @id ORDER BY ma_thanh_toan`, { id }, t);
  d.hoan_tien = await rows(
    `SELECT ma_hoan_tien, so_tien, phuong_thuc, ly_do, trang_thai FROM dbo.HoanTien WHERE ma_don = @id ORDER BY ma_hoan_tien`, { id }, t);
  d.hoa_don = await one(`SELECT so_hoa_don, tien_san, tien_dich_vu, giam_gia, tong_cong, so_lan_in, CONVERT(VARCHAR(19), ngay_lap, 126) AS ngay_lap FROM dbo.HoaDon WHERE ma_don = @id`, { id }, t) || null;
  d.chinh_sach_huy = ['HOLDING', 'CONFIRMED'].includes(d.trang_thai_don) ? await cancelPolicy(t, id) : null;
  return d;
}

async function cancelPolicy(t, ma_don) {
  const r = await one(
    `SELECT DATEDIFF(MINUTE, SYSDATETIME(), MIN(DATEADD(SECOND, DATEDIFF(SECOND, CAST('00:00:00' AS TIME(0)), gio_bat_dau), CAST(ngay_choi AS DATETIME2(0))))) AS phut
     FROM dbo.ChiTietDonDat WHERE ma_don = @id AND con_hieu_luc = 1`, { id: ma_don }, t);
  const gio = await S.num('HUY_HOAN_100_TRUOC_GIO'), muon = await S.num('HUY_HOAN_PHAN_TRAM_MUON');
  const phut = r && r.phut != null ? r.phut : 0;
  return { phut_den_gio_choi: phut, hoan_phan_tram: phut >= gio * 60 ? 100 : muon, moc_gio: gio };
}

/* ------------------------------------------------------------------ thao tác trạng thái */
async function lockOrder(t, ma_don) {
  const d = await one(
    `SELECT ma_don, so_don, trang_thai_don AS st, trang_thai_thanh_toan AS pay, kenh_dat, loai_don, gio_vao_thuc_te AS gio_vao, gio_ra_thuc_te AS gio_ra
     FROM dbo.DonDatSan WITH (UPDLOCK, ROWLOCK) WHERE ma_don = @id`, { id: ma_don }, t);
  if (!d) throw new HttpError(404, 'Không tìm thấy đơn');
  return d;
}

async function checkIn(t, ma_don) {
  const d = await lockOrder(t, ma_don);
  if (d.st !== 'CONFIRMED') throw conflict('Chỉ đơn đã xác nhận mới check-in được');
  const x = await one(`SELECT COUNT(*) AS n FROM dbo.ChiTietDonDat WHERE ma_don = @id AND con_hieu_luc = 1 AND ngay_choi = CAST(SYSDATETIME() AS DATE)`, { id: ma_don }, t);
  if (!x.n) throw conflict('Đơn này không có lịch chơi trong hôm nay');
  await exec(`UPDATE dbo.DonDatSan SET trang_thai_don = 'CHECKED_IN', gio_vao_thuc_te = SYSDATETIME() WHERE ma_don = @id`, { id: ma_don }, t);
}

const UNPLAYED = `(ngay_choi > CAST(SYSDATETIME() AS DATE) OR (ngay_choi = CAST(SYSDATETIME() AS DATE) AND gio_bat_dau >= CAST(SYSDATETIME() AS TIME(0))))`;

async function checkout(t, ma_don) {
  const d = await lockOrder(t, ma_don);
  if (d.st !== 'CHECKED_IN') throw conflict('Chỉ đơn đang chơi mới trả sân được');
  const o = await getOrder(t, 'd.ma_don = @id', { id: ma_don });
  await exec('UPDATE dbo.DonDatSan SET gio_ra_thuc_te = SYSDATETIME() WHERE ma_don = @id', { id: ma_don }, t);
  if (Number(o.con_phai_thu) > 0) {
    // chưa thanh toán đủ: tính tiền theo thời gian thực chơi, nhả phần chưa chơi
    await exec(`UPDATE dbo.ChiTietDonDat SET con_hieu_luc = 0 WHERE ma_don = @id AND con_hieu_luc = 1 AND ${UNPLAYED}`, { id: ma_don }, t);
    const left = await one('SELECT COUNT(*) AS n FROM dbo.ChiTietDonDat WHERE ma_don = @id AND con_hieu_luc = 1', { id: ma_don }, t);
    if (!left.n) throw bad('Chưa có khung giờ nào được chơi. Hãy hủy đơn thay vì trả sân.');
  }
  await recalc(t, ma_don);
}

async function extend(t, ma_don, phut) {
  const d = await lockOrder(t, ma_don);
  if (!['CONFIRMED', 'CHECKED_IN'].includes(d.st)) throw conflict('Không thể gia hạn đơn ở trạng thái này');
  if (![30, 60, 90, 120].includes(Number(phut))) throw bad('Thời gian gia hạn không hợp lệ');
  const last = await one(
    `SELECT TOP 1 ma_san, CONVERT(VARCHAR(10), ngay_choi, 23) AS ngay, CONVERT(VARCHAR(5), gio_ket_thuc, 108) AS den
     FROM dbo.ChiTietDonDat WHERE ma_don = @id AND con_hieu_luc = 1 ORDER BY ngay_choi DESC, gio_ket_thuc DESC`, { id: ma_don }, t);
  if (!last) throw bad('Đơn không có khung giờ');
  const a = toMin(last.den);
  if (a + Number(phut) >= 1440) throw bad('Không thể gia hạn quá nửa đêm');
  const halves = expandSlots([{ ma_san: last.ma_san, ngay: last.ngay, tu: last.den, den: fromMin(a + Number(phut)) }]);
  await insertHalves(t, ma_don, await priceHalves(t, halves));
  await recalc(t, ma_don);
}

async function moveCourt(t, ma_don, ma_san_moi) {
  const d = await lockOrder(t, ma_don);
  if (!['CONFIRMED', 'CHECKED_IN'].includes(d.st)) throw conflict('Không thể đổi sân với đơn ở trạng thái này');
  const cond = d.st === 'CHECKED_IN'
    ? UNPLAYED
    : `(ngay_choi > CAST(SYSDATETIME() AS DATE) OR (ngay_choi = CAST(SYSDATETIME() AS DATE) AND gio_ket_thuc > CAST(SYSDATETIME() AS TIME(0))))`;
  const cur = await rows(
    `SELECT ma_chi_tiet, ma_san, CONVERT(VARCHAR(10), ngay_choi, 23) AS ngay, CONVERT(VARCHAR(5), gio_bat_dau, 108) AS gio_bat_dau,
            CONVERT(VARCHAR(5), gio_ket_thuc, 108) AS gio_ket_thuc
     FROM dbo.ChiTietDonDat WHERE ma_don = @id AND con_hieu_luc = 1 AND ${cond}`, { id: ma_don }, t);
  if (!cur.length) throw bad('Không còn khung giờ nào có thể chuyển sân');
  if (cur.some((c) => c.ma_san === Number(ma_san_moi))) throw bad('Đơn đã ở sân này');
  await exec(`UPDATE dbo.ChiTietDonDat SET con_hieu_luc = 0 WHERE ma_don = @id AND ma_chi_tiet IN (${cur.map((c) => Number(c.ma_chi_tiet)).join(',')})`, { id: ma_don }, t);
  const halves = cur.map((c) => ({ ma_san: Number(ma_san_moi), ngay: c.ngay, gio_bat_dau: c.gio_bat_dau, gio_ket_thuc: c.gio_ket_thuc }));
  await insertHalves(t, ma_don, await priceHalves(t, halves));
  await recalc(t, ma_don);
}

async function setManualDiscount(t, ma_don, amount) {
  const d = await lockOrder(t, ma_don);
  if (['CANCELLED', 'EXPIRED', 'NO_SHOW', 'COMPLETED'].includes(d.st)) throw conflict('Không thể giảm giá đơn ở trạng thái này');
  const a = Number(amount);
  if (!Number.isInteger(a) || a < 0) throw bad('Số tiền giảm không hợp lệ');
  const o = await one('SELECT ma_khuyen_mai FROM dbo.DonDatSan WHERE ma_don = @id', { id: ma_don }, t);
  if (o.ma_khuyen_mai) {
    await exec('UPDATE dbo.KhuyenMai SET so_luot_da_dung = so_luot_da_dung - 1 WHERE ma_khuyen_mai = @k AND so_luot_da_dung > 0', { k: o.ma_khuyen_mai }, t);
    await exec('UPDATE dbo.DonDatSan SET ma_khuyen_mai = NULL WHERE ma_don = @id', { id: ma_don }, t);
  }
  const { tong } = await totals(t, ma_don);
  if (a > tong) throw bad('Số tiền giảm vượt quá tổng tiền đơn');
  await exec('UPDATE dbo.DonDatSan SET giam_gia = @a WHERE ma_don = @id', { a, id: ma_don }, t);
  await recalc(t, ma_don);
}

/* ------------------------------------------------------------------ thanh toán tại quầy */
async function recordPayment(t, { ma_don, phuong_thuc, so_tien, tien_khach_dua, nv, ca }) {
  const d = await lockOrder(t, ma_don);
  if (['CANCELLED', 'EXPIRED', 'NO_SHOW', 'COMPLETED', 'HOLDING'].includes(d.st)) throw conflict('Không thể thu tiền đơn ở trạng thái này');
  if (!['CASH', 'TRANSFER'].includes(phuong_thuc)) throw bad('Phương thức thanh toán không hợp lệ');
  const o = await getOrder(t, 'd.ma_don = @id', { id: ma_don });
  const con = Number(o.con_phai_thu);
  if (con <= 0) throw conflict('Đơn đã được thanh toán đủ');
  const amount = so_tien == null || so_tien === '' ? con : Number(so_tien);
  if (!Number.isInteger(amount) || amount <= 0 || amount > con) throw bad(`Số tiền thu phải từ 1 đến ${con.toLocaleString('vi-VN')}đ`);
  let given = null;
  if (phuong_thuc === 'CASH') {
    given = tien_khach_dua == null || tien_khach_dua === '' ? amount : Number(tien_khach_dua);
    if (!Number.isInteger(given) || given < amount) throw bad('Tiền khách đưa chưa đủ');
  }
  await exec(
    `INSERT INTO dbo.ThanhToan (ma_don, phuong_thuc, muc_dich, so_tien, tien_khach_dua, trang_thai, ngay_thanh_toan, ma_nhan_vien_thu, ma_ca)
     VALUES (@id, @pt, @md, @st, @kd, 'SUCCESS', SYSDATETIME(), @nv, @ca)`,
    { id: ma_don, pt: phuong_thuc, md: amount < con ? 'COC' : 'THANH_TOAN', st: amount, kd: given, nv, ca }, t);
  await refreshPayStatus(t, ma_don);
}

/* ------------------------------------------------------------------ hủy / hoàn tiền / no-show / hết hạn */
async function createRefunds(t, ma_don, pct, ly_do) {
  const pays = await rows(
    `SELECT p.ma_thanh_toan, p.phuong_thuc,
            p.so_tien - ISNULL((SELECT SUM(h.so_tien) FROM dbo.HoanTien h WHERE h.ma_thanh_toan = p.ma_thanh_toan AND h.trang_thai IN ('PENDING', 'DONE')), 0) AS con
     FROM dbo.ThanhToan p WHERE p.ma_don = @id AND p.trang_thai = 'SUCCESS' ORDER BY p.ma_thanh_toan DESC`, { id: ma_don }, t);
  let need = Math.floor((pays.reduce((a, p) => a + Number(p.con), 0) * pct) / 100), made = 0;
  for (const p of pays) {
    if (need <= 0) break;
    const amt = Math.min(need, Number(p.con));
    if (amt <= 0) continue;
    await exec(`INSERT INTO dbo.HoanTien (ma_thanh_toan, ma_don, so_tien, phuong_thuc, ly_do) VALUES (@tt, @id, @a, @pt, @ly)`,
      { tt: p.ma_thanh_toan, id: ma_don, a: amt, pt: p.phuong_thuc, ly: ly_do }, t);
    need -= amt; made += amt;
  }
  if (made) await notify(t, ma_don, 'HOAN_TIEN');
  return made;
}

async function cancelOrder(t, ma_don, { by, ly_do, pct }) {
  const d = await lockOrder(t, ma_don);
  if (!['HOLDING', 'CONFIRMED'].includes(d.st)) throw conflict('Đơn ở trạng thái này không thể hủy (đã vào sân, hoàn thành hoặc đã hủy)');
  const pol = await cancelPolicy(t, ma_don);
  const percent = pct == null ? pol.hoan_phan_tram : Math.max(0, Math.min(100, Number(pct)));
  await exec(`UPDATE dbo.DonDatSan SET trang_thai_don = 'CANCELLED', huy_luc = SYSDATETIME(), ly_do_huy = @ly, ma_nguoi_huy = @by, het_han_giu_cho = NULL WHERE ma_don = @id`,
    { id: ma_don, ly: ly_do || null, by: by || null }, t);
  await exec('UPDATE dbo.ChiTietDonDat SET con_hieu_luc = 0 WHERE ma_don = @id AND con_hieu_luc = 1', { id: ma_don }, t);
  await exec(`UPDATE dbo.ThanhToan SET trang_thai = 'CANCELLED' WHERE ma_don = @id AND trang_thai = 'PENDING'`, { id: ma_don }, t);
  await restoreResources(t, ma_don);
  const refunded = await createRefunds(t, ma_don, percent, `Hủy đơn${ly_do ? ': ' + ly_do : ''} (hoàn ${percent}%)`);
  await notify(t, ma_don, 'HUY_DON');
  await refreshPayStatus(t, ma_don);
  return { hoan_phan_tram: percent, so_tien_hoan: refunded };
}

async function markNoShow(t, ma_don) {
  const d = await lockOrder(t, ma_don);
  if (d.st !== 'CONFIRMED') throw conflict('Chỉ đơn đã xác nhận mới đánh dấu no-show được');
  await exec(`UPDATE dbo.DonDatSan SET trang_thai_don = 'NO_SHOW' WHERE ma_don = @id`, { id: ma_don }, t);
  await exec('UPDATE dbo.ChiTietDonDat SET con_hieu_luc = 0 WHERE ma_don = @id AND con_hieu_luc = 1', { id: ma_don }, t);
  await restoreResources(t, ma_don);
  await notify(t, ma_don, 'NO_SHOW');
  await refreshPayStatus(t, ma_don);
}

async function expireHolds() {
  return tx(async (t) => {
    const r = await new sql.Request(t).execute('dbo.sp_HetHanGiuCho');
    const ids = (r.recordset || []).map((x) => Number(x.ma_don));
    for (const id of ids) await restoreResources(t, id);
    if (ids.length) await exec(`UPDATE dbo.ThanhToan SET trang_thai = 'CANCELLED' WHERE trang_thai = 'PENDING' AND ma_don IN (${ids.join(',')})`, {}, t);
    return ids.length;
  });
}

/* ------------------------------------------------------------------ đặt cố định */
async function generateRecurring(weeksAhead = 4) {
  const rules = await rows(
    `SELECT ma_dat_co_dinh, ten_khach, sdt_khach, email_khach, ma_san, thu_trong_tuan, CONVERT(VARCHAR(5), gio_bat_dau, 108) AS tu,
            CONVERT(VARCHAR(5), gio_ket_thuc, 108) AS den, CONVERT(VARCHAR(10), tu_ngay, 23) AS tu_ngay,
            CONVERT(VARCHAR(10), den_ngay, 23) AS den_ngay, ma_nhan_vien_tao
     FROM dbo.DatCoDinh WHERE trang_thai = 'ACTIVE'`);
  const now = await nowVN();
  const report = { tao: 0, bo_qua: [] };
  for (const r of rules) {
    for (let i = 0; i <= weeksAhead * 7; i++) {
      const ngay = addDays(now.d, i);
      const dow = ((new Date(ngay + 'T00:00:00Z').getUTCDay() + 6) % 7) + 1;
      if (dow !== r.thu_trong_tuan || ngay < r.tu_ngay || (r.den_ngay && ngay > r.den_ngay)) continue;
      const ex = await one(
        `SELECT TOP 1 1 AS x FROM dbo.DonDatSan d JOIN dbo.ChiTietDonDat ct ON ct.ma_don = d.ma_don
         WHERE d.ma_dat_co_dinh = @r AND ct.ngay_choi = @n AND d.trang_thai_don IN ('CONFIRMED', 'CHECKED_IN', 'COMPLETED')`, { r: r.ma_dat_co_dinh, n: ngay });
      if (ex) continue;
      if (ngay === now.d && r.den <= now.t) continue;
      try {
        await tx((t) => createOrder(t, {
          kenh: 'POS', nv: r.ma_nhan_vien_tao, trangThai: 'CONFIRMED', maDatCoDinh: r.ma_dat_co_dinh,
          khach: { ten: r.ten_khach, sdt: r.sdt_khach, email: r.email_khach },
          slots: [{ ma_san: r.ma_san, ngay, tu: r.tu, den: r.den }], ghiChu: 'Đặt cố định',
        }));
        report.tao++;
      } catch (e) {
        const no = sqlErrNo(e);
        if (e instanceof HttpError || (no >= 50001 && no <= 50010)) report.bo_qua.push({ ma_dat_co_dinh: r.ma_dat_co_dinh, ngay, ly_do: e.message });
        else throw e;
      }
    }
  }
  return report;
}

module.exports = {
  expandSlots, mergeSlotRows, tinhGiam, findPromo, attachPromo, totals, recalc, refreshPayStatus, ensureInvoice, notify,
  addServiceItems, removeService, returnRental, restoreResources, createOrder, getOrder, cancelPolicy, lockOrder,
  checkIn, checkout, extend, moveCourt, setManualDiscount, recordPayment, createRefunds, cancelOrder, markNoShow, expireHolds,
  generateRecurring, nowVN, toMin, fromMin,
};
