const express = require('express');
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');
const QRCode = require('qrcode');
const { rows, one, exec, tx, HttpError } = require('../db');
const { h, RE, isDate, bad, int, text, phone, email, addDays } = require('../util');
const B = require('../services/booking');
const P = require('../services/payment');
const M = require('../services/mail');
const S = require('../settings');
const { sign, verify } = require('../auth');

const r = express.Router();
const lim = (windowMin, max, msg) => rateLimit({ windowMs: windowMin * 60 * 1000, max, standardHeaders: true, legacyHeaders: false, message: { message: msg } });
const otpHash = (otp) => crypto.createHmac('sha256', process.env.JWT_SECRET).update(String(otp)).digest('hex');
const stateOf = (st) => (st === 'HOLDING' ? 'holding' : st === 'CHECKED_IN' ? 'playing' : 'booked');

/* ------------------------------------------------------------ thông tin chung */
r.get('/config', h(async (req, res) => {
  const c = await S.all();
  res.json({
    ten_quan: c.TEN_QUAN, dia_chi: c.DIA_CHI, sdt: c.SDT_LIEN_HE, email: c.EMAIL_LIEN_HE,
    hold_min: Number(c.THOI_GIAN_GIU_CHO_PHUT), huy_hoan_100_gio: Number(c.HUY_HOAN_100_TRUOC_GIO),
    huy_hoan_muon: Number(c.HUY_HOAN_PHAN_TRAM_MUON), phan_tram_coc: Number(c.PHAN_TRAM_COC), demo: !P.live(),
  });
}));

r.get('/courts', h(async (req, res) => {
  res.json(await rows(
    `SELECT v.ma_san, v.so_hieu_san, v.ten_san, v.ten_loai, v.mon, v.hang, v.trang_thai_hien_tai AS trang_thai, s.mo_ta, s.anh_dai_dien AS anh,
            CONVERT(VARCHAR(5), s.gio_mo_cua, 108) AS mo, CONVERT(VARCHAR(5), s.gio_dong_cua, 108) AS dong,
            dbo.fn_GiaGio(v.ma_san, CAST(SYSDATETIME() AS DATE), '09:00') AS gia_thap_diem,
            dbo.fn_GiaGio(v.ma_san, CAST(SYSDATETIME() AS DATE), '19:00') AS gia_cao_diem
     FROM dbo.vw_TrangThaiSanHienTai v JOIN dbo.SanDau s ON s.ma_san = v.ma_san WHERE s.trang_thai = 'ACTIVE' ORDER BY v.thu_tu, v.ma_san`));
}));

const priceCache = new Map();
async function priceRows(ngay) {
  const c = priceCache.get(ngay);
  if (c && Date.now() - c.at < 30000) return c.rows;
  const data = await rows(
    `SELECT s.ma_san, CONVERT(VARCHAR(5), g.gio, 108) AS gio, dbo.fn_GiaGio(s.ma_san, CAST(@ngay AS DATE), g.gio) AS gia
     FROM dbo.SanDau s CROSS JOIN (SELECT DATEADD(MINUTE, 30 * (n.n), CAST('00:00:00' AS TIME(0))) AS gio
        FROM (SELECT TOP (48) ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) - 1 AS n FROM sys.all_objects) n) g
     WHERE s.trang_thai = 'ACTIVE' AND g.gio >= s.gio_mo_cua AND g.gio < s.gio_dong_cua`, { ngay });
  priceCache.set(ngay, { at: Date.now(), rows: data });
  if (priceCache.size > 20) priceCache.delete(priceCache.keys().next().value);
  return data;
}

async function getGrid(ngay, mon, staff) {
  if (!isDate(ngay)) throw bad('Ngày không hợp lệ');
  const [courts, busy, maint, prices, now] = await Promise.all([
    rows(`SELECT s.ma_san, s.so_hieu_san, s.ten_san, s.anh_dai_dien AS anh, s.mo_ta, CONVERT(VARCHAR(5), s.gio_mo_cua, 108) AS mo,
                 CONVERT(VARCHAR(5), s.gio_dong_cua, 108) AS dong, l.ten_loai, l.mon, l.hang
          FROM dbo.SanDau s JOIN dbo.LoaiSan l ON l.ma_loai = s.ma_loai
          WHERE s.trang_thai = 'ACTIVE' AND (@mon IS NULL OR l.mon = @mon) ORDER BY s.thu_tu, s.ma_san`, { mon: mon || null }),
    rows(`SELECT v.ma_don, v.ma_san, CONVERT(VARCHAR(5), v.gio_bat_dau, 108) AS tu, CONVERT(VARCHAR(5), v.gio_ket_thuc, 108) AS den,
                 v.trang_thai_don AS st, v.so_don, v.ten_khach, v.sdt_khach, v.trang_thai_thanh_toan AS pay
          FROM dbo.vw_LichDatSan v WHERE v.ngay_choi = @ngay`, { ngay }),
    rows(`SELECT ma_san, CONVERT(VARCHAR(16), bat_dau, 126) AS bd, CONVERT(VARCHAR(16), ket_thuc, 126) AS kt FROM dbo.LichBaoTri
          WHERE bat_dau < DATEADD(DAY, 1, CAST(@ngay AS DATETIME2(0))) AND ket_thuc > CAST(@ngay AS DATETIME2(0))`, { ngay }),
    priceRows(ngay),
    B.nowVN(),
  ]);
  const pm = new Map();
  for (const p of prices) { if (!pm.has(p.ma_san)) pm.set(p.ma_san, {}); if (p.gia != null) pm.get(p.ma_san)[p.gio] = Number(p.gia); }
  const outCourts = courts.map((c) => ({
    ...c,
    gia: pm.get(c.ma_san) || {},
    busy: busy.filter((b) => b.ma_san === c.ma_san).map((b) => ({
      tu: b.tu, den: b.den, st: stateOf(b.st),
      ...(staff ? { ma_don: b.ma_don, so_don: b.so_don, ten_khach: b.ten_khach, sdt_khach: b.sdt_khach, pay: b.pay } : {}),
    })),
    maint: maint.filter((m) => m.ma_san === c.ma_san).map((m) => ({
      tu: m.bd.slice(0, 10) < ngay ? '00:00' : m.bd.slice(11, 16),
      den: m.kt.slice(0, 10) > ngay ? '24:00' : m.kt.slice(11, 16),
    })),
  }));
  return { ngay, now, courts: outCourts };
}

r.get('/grid', h(async (req, res) => {
  const mon = ['BADMINTON', 'PICKLEBALL'].includes(req.query.mon) ? req.query.mon : null;
  res.json(await getGrid(req.query.ngay, mon, false));
}));

r.get('/products', h(async (req, res) => {
  res.json(await rows(`SELECT ma_san_pham, ten_san_pham, loai_san_pham, don_vi_tinh, don_gia, kha_dung FROM dbo.vw_TonKhaDungThueDo
                       WHERE loai_san_pham IN ('THUE_DO', 'DO_UONG') AND kha_dung > 0 ORDER BY loai_san_pham DESC, ten_san_pham`));
}));

r.get('/promo/check', h(async (req, res) => {
  const km = await B.findPromo(null, req.query.code, 'ONLINE');
  const tong = Number(req.query.tong) || 0;
  res.json({ ma_code: km.ma_code, ten: km.ten, giam: B.tinhGiam(km, tong), don_toi_thieu: Number(km.don_toi_thieu) });
}));

/* ------------------------------------------------------------ đặt sân online */
r.post('/orders', lim(10, 20, 'Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút'), h(async (req, res) => {
  const b = req.body || {};
  const khach = { ten: text(b.khach?.ten, 100, 'họ tên'), sdt: phone(b.khach?.sdt), email: email(b.khach?.email) };
  const max = await S.num('SO_DON_CHUA_THANH_TOAN_TOI_DA');
  const pend = await one(`SELECT COUNT(*) AS n FROM dbo.DonDatSan WHERE sdt_khach = @s AND trang_thai_don = 'HOLDING'`, { s: khach.sdt });
  if (pend.n >= max) throw new HttpError(429, `Bạn đang có ${pend.n} đơn chờ thanh toán. Hãy thanh toán hoặc hủy bớt trước khi đặt thêm.`);
  const dv = Array.isArray(b.dich_vu) ? b.dich_vu.filter((x) => Number(x.so_luong) > 0) : [];
  const order = await tx((t) => B.createOrder(t, { kenh: 'ONLINE', khach, slots: b.slots, dichVu: dv, maCode: b.ma_code || null, trangThai: 'HOLDING' }));
  let pay;
  try { pay = await P.startPayment(order.ma_don, { expireMin: await S.num('THOI_GIAN_GIU_CHO_PHUT') }); }
  catch (e) {
    await tx((t) => B.cancelOrder(t, order.ma_don, { ly_do: 'Không tạo được thanh toán', pct: 0 })).catch(() => {});
    throw e;
  }
  const o = await B.getOrder(null, 'd.ma_don = @id', { id: order.ma_don });
  res.status(201).json({ order: o, payment: pay });
}));

async function ownOrder(so, { sdt, contact }) {
  const o = await B.getOrder(null, 'd.so_don = @s', { s: so });
  if (!o) throw new HttpError(404, 'Không tìm thấy đơn');
  const okSdt = sdt && o.sdt_khach && o.sdt_khach === String(sdt).replace(/\D/g, '');
  const okContact = contact && (o.sdt_khach === contact || o.email_khach === contact);
  if (!okSdt && !okContact) throw new HttpError(404, 'Không tìm thấy đơn');
  return o;
}

async function withQr(o) {
  if (['CONFIRMED', 'CHECKED_IN', 'COMPLETED'].includes(o.trang_thai_don)) o.qr_checkin = await QRCode.toDataURL(o.so_don, { margin: 1, width: 220 });
  return o;
}

r.get('/orders/:so/status', h(async (req, res) => {
  const d = await one('SELECT ma_don, trang_thai_don AS st, trang_thai_thanh_toan AS pay FROM dbo.DonDatSan WHERE so_don = @s', { s: req.params.so });
  if (!d) throw new HttpError(404, 'Không tìm thấy đơn');
  if (d.st === 'HOLDING') await P.syncPending(d.ma_don);
  const x = await one(`SELECT trang_thai_don AS st, trang_thai_thanh_toan AS pay, DATEDIFF(SECOND, SYSDATETIME(), het_han_giu_cho) AS con_giay FROM dbo.DonDatSan WHERE so_don = @s`, { s: req.params.so });
  res.json(x);
}));

r.get('/orders/:so', h(async (req, res) => res.json(await withQr(await ownOrder(req.params.so, { sdt: req.query.sdt })))));

const doCancel = (getCtx) => h(async (req, res) => {
  const o = await ownOrder(req.params.so, getCtx(req));
  const result = await tx((t) => B.cancelOrder(t, o.ma_don, { ly_do: text(req.body?.ly_do, 200, 'lý do', false) || 'Khách tự hủy' }));
  res.json({ ...result, order: await B.getOrder(null, 'd.ma_don = @id', { id: o.ma_don }) });
});
r.post('/orders/:so/cancel', lim(10, 20, 'Thao tác quá nhanh'), doCancel((req) => ({ sdt: req.body?.sdt })));

r.post('/dev/mock-pay/:so', h(async (req, res) => {
  if (P.live()) throw new HttpError(404, 'Không tồn tại');
  res.json(await P.mockPay(req.params.so));
}));

/* ------------------------------------------------------------ tra cứu bằng OTP */
const contactOf = (v) => {
  const s = String(v || '').trim().toLowerCase();
  if (RE.email.test(s)) return { value: s, col: 'email_khach' };
  const p = s.replace(/[\s.\-]/g, '');
  if (RE.phone.test(p)) return { value: p, col: 'sdt_khach' };
  throw bad('Nhập số điện thoại hoặc email đã dùng khi đặt sân');
};

r.post('/lookup/otp', lim(15, 10, 'Bạn yêu cầu mã quá nhiều lần, hãy thử lại sau'), h(async (req, res) => {
  const c = contactOf(req.body?.contact);
  const recent = await one(`SELECT COUNT(*) AS n FROM dbo.OtpTraCuu WHERE dich_den = @c AND ngay_tao > DATEADD(MINUTE, -10, SYSDATETIME())`, { c: c.value });
  if (recent.n >= 3) throw new HttpError(429, 'Đã gửi mã gần đây. Vui lòng đợi vài phút rồi thử lại.');
  const target = await one(`SELECT TOP 1 email_khach FROM dbo.DonDatSan WHERE ${c.col} = @c AND email_khach IS NOT NULL ORDER BY ma_don DESC`, { c: c.value });
  const msg = 'Nếu thông tin trùng với đơn đã đặt, mã OTP sẽ được gửi tới email đã dùng khi đặt sân.';
  if (!target) return res.json({ ok: true, message: msg });
  const otp = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  const ttl = await S.num('OTP_HIEU_LUC_PHUT');
  await exec(`INSERT INTO dbo.OtpTraCuu (kenh, dich_den, ma_bam, het_han, dia_chi_ip) VALUES ('EMAIL', @c, @h, DATEADD(MINUTE, @ttl, SYSDATETIME()), @ip)`,
    { c: c.value, h: otpHash(otp), ttl, ip: req.ip });
  await M.sendRaw({ to: target.email_khach, subject: `Mã xác thực tra cứu đơn: ${otp}`, html: `<p>Mã OTP của bạn là <b style="font-size:22px;letter-spacing:3px">${otp}</b>. Mã có hiệu lực ${ttl} phút. Không chia sẻ mã này cho bất kỳ ai.</p>` });
  res.json({ ok: true, message: msg, ...(process.env.NODE_ENV !== 'production' && !M.enabled ? { dev_otp: otp } : {}) });
}));

r.post('/lookup/verify', lim(15, 30, 'Thử quá nhiều lần'), h(async (req, res) => {
  const c = contactOf(req.body?.contact);
  const o = await one(`SELECT TOP 1 ma_otp, ma_bam, so_lan_nhap_sai FROM dbo.OtpTraCuu WHERE dich_den = @c AND da_dung = 0 AND het_han > SYSDATETIME() ORDER BY ma_otp DESC`, { c: c.value });
  const maxWrong = await S.num('OTP_NHAP_SAI_TOI_DA');
  if (!o) throw bad('Mã OTP không đúng hoặc đã hết hạn');
  if (o.so_lan_nhap_sai >= maxWrong) throw new HttpError(429, 'Nhập sai quá số lần cho phép. Hãy yêu cầu mã mới.');
  const a = Buffer.from(otpHash(String(req.body?.otp || '').trim())), b = Buffer.from(o.ma_bam);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    await exec('UPDATE dbo.OtpTraCuu SET so_lan_nhap_sai = so_lan_nhap_sai + 1 WHERE ma_otp = @id', { id: o.ma_otp });
    throw bad('Mã OTP không đúng hoặc đã hết hạn');
  }
  await exec('UPDATE dbo.OtpTraCuu SET da_dung = 1 WHERE ma_otp = @id', { id: o.ma_otp });
  res.json({ token: sign({ typ: 'lookup', c: c.value }, '20m') });
}));

const lookupAuth = h(async (req, res, next) => {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
  let p; try { p = m && verify(m[1]); } catch { p = null; }
  if (!p || p.typ !== 'lookup') throw new HttpError(401, 'Phiên tra cứu đã hết hạn, vui lòng xác thực lại');
  req.contact = p.c;
  next();
});

r.get('/lookup/orders', lookupAuth, h(async (req, res) => {
  const list = await rows(
    `SELECT TOP 50 v.ma_don, v.so_don, v.trang_thai_don, v.trang_thai_thanh_toan, v.phai_thu, v.da_thanh_toan, v.loai_don,
            CONVERT(VARCHAR(19), v.ngay_tao, 126) AS ngay_tao
     FROM dbo.vw_DonDatTongHop v WHERE (v.sdt_khach = @c OR v.email_khach = @c) AND v.loai_don = 'DAT_SAN' ORDER BY v.ma_don DESC`, { c: req.contact });
  if (!list.length) return res.json([]);
  const slots = await rows(
    `SELECT ct.ma_don, ct.ma_san, s.ten_san, CONVERT(VARCHAR(10), ct.ngay_choi, 23) AS ngay, CONVERT(VARCHAR(5), ct.gio_bat_dau, 108) AS tu,
            CONVERT(VARCHAR(5), ct.gio_ket_thuc, 108) AS den, ct.thanh_tien, ct.con_hieu_luc
     FROM dbo.ChiTietDonDat ct JOIN dbo.SanDau s ON s.ma_san = ct.ma_san WHERE ct.ma_don IN (${list.map((x) => Number(x.ma_don)).join(',')})`);
  res.json(list.map((o) => {
    const mine = slots.filter((s) => s.ma_don === o.ma_don);
    const act = mine.filter((s) => s.con_hieu_luc);
    return { ...o, lich: B.mergeSlotRows(act.length ? act : mine) };
  }));
}));

r.post('/lookup/orders/:so/cancel', lookupAuth, doCancel((req) => ({ contact: req.contact })));
r.get('/lookup/orders/:so', lookupAuth, h(async (req, res) => res.json(await withQr(await ownOrder(req.params.so, { contact: req.contact })))));

/* ------------------------------------------------------------ webhook PayOS */
r.post('/webhooks/payos', h(async (req, res) => {
  await P.handleWebhook(req.body);
  res.json({ success: true });
}));

module.exports = { router: r, getGrid };
