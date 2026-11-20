const crypto = require('crypto');
const QRCode = require('qrcode');
const { rows, one, exec, tx, big, HttpError, sqlErrNo } = require('../db');
const B = require('./booking');
const S = require('../settings');

const live = () => !!(process.env.PAYOS_CLIENT_ID && process.env.PAYOS_API_KEY && process.env.PAYOS_CHECKSUM_KEY);
const baseUrl = () => (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const hmac = (s) => crypto.createHmac('sha256', process.env.PAYOS_CHECKSUM_KEY || '').update(s).digest('hex');
const payosHeaders = () => ({ 'Content-Type': 'application/json', 'x-client-id': process.env.PAYOS_CLIENT_ID, 'x-api-key': process.env.PAYOS_API_KEY });

/* chữ ký tạo link: các trường sắp theo alphabet */
function signCreate({ amount, cancelUrl, description, orderCode, returnUrl }) {
  return hmac(`amount=${amount}&cancelUrl=${cancelUrl}&description=${description}&orderCode=${orderCode}&returnUrl=${returnUrl}`);
}
/* chữ ký webhook: toàn bộ key của data sắp theo alphabet */
function signData(data) {
  const str = Object.keys(data).sort().map((k) => {
    let v = data[k];
    if (v === null || v === undefined || v === 'null' || v === 'undefined') v = '';
    else if (typeof v === 'object') v = JSON.stringify(v);
    return `${k}=${v}`;
  }).join('&');
  return hmac(str);
}
function verifyWebhook(body) {
  if (!body || typeof body.data !== 'object' || !body.data || typeof body.signature !== 'string') return false;
  const a = Buffer.from(signData(body.data), 'utf8'), b = Buffer.from(body.signature, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function createLink({ orderCode, amount, description, expiredAt, items, buyer }) {
  if (!live()) {
    const bank = process.env.BANK_ID, acc = process.env.BANK_ACCOUNT;
    const img = bank && acc
      ? `https://img.vietqr.io/image/${bank}-${acc}-compact2.png?amount=${amount}&addInfo=${encodeURIComponent(description)}&accountName=${encodeURIComponent(process.env.BANK_ACCOUNT_NAME || '')}`
      : null;
    return { mock: true, qr_image_url: img, qr_data_url: img ? null : await QRCode.toDataURL(`MINI9|${description}|${amount}`, { margin: 1, width: 240 }), checkoutUrl: null };
  }
  const returnUrl = `${baseUrl()}/#/book`, cancelUrl = `${baseUrl()}/#/book`;
  const body = { orderCode, amount, description, items, returnUrl, cancelUrl, expiredAt, ...buyer };
  body.signature = signCreate(body);
  const res = await fetch('https://api-merchant.payos.vn/v2/payment-requests', { method: 'POST', headers: payosHeaders(), body: JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  if (j.code !== '00' || !j.data) throw new HttpError(502, `Không tạo được mã thanh toán PayOS: ${j.desc || res.status}`);
  return { mock: false, checkoutUrl: j.data.checkoutUrl, qr_data_url: await QRCode.toDataURL(j.data.qrCode, { margin: 1, width: 260 }) };
}

/* Tạo bản ghi ThanhToan PENDING + link/QR PayOS cho đơn. ctx: {nv, ca, expireMin, amount} */
async function startPayment(ma_don, ctx = {}) {
  const orderCode = Date.now() * 10 + Math.floor(Math.random() * 10);
  const info = await tx(async (t) => {
    const o = await B.getOrder(t, 'd.ma_don = @id', { id: ma_don });
    if (!o) throw new HttpError(404, 'Không tìm thấy đơn');
    if (!['HOLDING', 'CONFIRMED', 'CHECKED_IN'].includes(o.trang_thai_don)) throw new HttpError(409, 'Đơn không còn có thể thanh toán');
    const con = Number(o.con_phai_thu);
    if (con <= 0) throw new HttpError(409, 'Đơn đã được thanh toán đủ');
    let amount = ctx.amount ? Number(ctx.amount) : con;
    if (!ctx.amount && o.trang_thai_don === 'HOLDING') {
      const pct = await S.num('PHAN_TRAM_COC');
      if (pct > 0 && pct < 100) amount = Math.min(con, Math.ceil((con * pct) / 100));
    }
    if (!Number.isInteger(amount) || amount < 2000 || amount > con) throw new HttpError(400, 'Số tiền thanh toán không hợp lệ (tối thiểu 2.000đ)');
    await exec(`UPDATE dbo.ThanhToan SET trang_thai = 'CANCELLED' WHERE ma_don = @id AND trang_thai = 'PENDING'`, { id: ma_don }, t);
    const ins = await one(
      `INSERT INTO dbo.ThanhToan (ma_don, phuong_thuc, muc_dich, ma_don_payos, so_tien, ma_nhan_vien_thu, ma_ca, het_han_qr)
       OUTPUT inserted.ma_thanh_toan
       VALUES (@id, 'PAYOS_QR', @md, @oc, @st, @nv, @ca, DATEADD(MINUTE, @em, SYSDATETIME()))`,
      { id: ma_don, md: amount < con ? 'COC' : 'THANH_TOAN', oc: big(orderCode), st: amount, nv: ctx.nv || null, ca: ctx.ca || null, em: ctx.expireMin || 10 }, t);
    return { ma_thanh_toan: ins.ma_thanh_toan, amount, order: o };
  });
  try {
    const o = info.order;
    const link = await createLink({
      orderCode, amount: info.amount, description: o.so_don,
      expiredAt: Math.floor(Date.now() / 1000) + (ctx.expireMin || 10) * 60,
      items: [{ name: `Dat san ${o.so_don}`.slice(0, 50), quantity: 1, price: info.amount }],
      buyer: { buyerName: o.ten_khach || undefined, buyerPhone: o.sdt_khach || undefined, buyerEmail: o.email_khach || undefined },
    });
    await exec('UPDATE dbo.ThanhToan SET link_thanh_toan = @l, noi_dung_qr = @n WHERE ma_thanh_toan = @id',
      { l: link.checkoutUrl || null, n: link.qr_image_url || null, id: info.ma_thanh_toan });
    return { ma_thanh_toan: info.ma_thanh_toan, so_don: o.so_don, amount: info.amount, mock: link.mock, checkout_url: link.checkoutUrl,
      qr_data_url: link.qr_data_url || null, qr_image_url: link.qr_image_url || null };
  } catch (e) {
    await exec(`UPDATE dbo.ThanhToan SET trang_thai = 'FAILED' WHERE ma_thanh_toan = @id`, { id: info.ma_thanh_toan });
    throw e;
  }
}

async function logWebhook(ma_thanh_toan, orderCode, ket_qua, ly_do, raw, t) {
  await exec(`INSERT INTO dbo.NhatKyWebhook (ma_thanh_toan, ma_don_payos, ket_qua, ly_do, phan_hoi_goc) VALUES (@tt, @oc, @kq, @ly, @raw)`,
    { tt: ma_thanh_toan || null, oc: orderCode ? big(orderCode) : null, kq: ket_qua, ly: ly_do || null, raw: raw ? JSON.stringify(raw) : null }, t);
}

/* Xử lý khi tiền đã về (webhook hoặc đồng bộ chủ động). Idempotent. */
async function applyPaymentSuccess({ orderCode, amount, reference, raw }) {
  try {
    return await tx(async (t) => {
      const p = await one(
        `SELECT p.ma_thanh_toan, p.ma_don, p.so_tien, p.trang_thai, d.trang_thai_don AS st
         FROM dbo.ThanhToan AS p WITH (UPDLOCK, ROWLOCK) JOIN dbo.DonDatSan d ON d.ma_don = p.ma_don
         WHERE p.ma_don_payos = @c`, { c: big(orderCode) }, t);
      if (!p) { await logWebhook(null, orderCode, 'REJECTED', 'Không tìm thấy giao dịch tương ứng', raw, t); return { ok: false }; }
      if (p.trang_thai === 'SUCCESS') { await logWebhook(p.ma_thanh_toan, orderCode, 'DUPLICATE', 'Giao dịch đã được xử lý trước đó', raw, t); return { ok: true, duplicate: true }; }
      if (Number(amount) !== Number(p.so_tien)) {
        await logWebhook(p.ma_thanh_toan, orderCode, 'NEEDS_REVIEW', `Số tiền lệch: nhận ${amount}, mong đợi ${p.so_tien}`, raw, t);
        return { ok: false, review: true };
      }
      await exec(`UPDATE dbo.ThanhToan SET trang_thai = 'SUCCESS', ngay_thanh_toan = SYSDATETIME(), ma_giao_dich = @r WHERE ma_thanh_toan = @id`,
        { r: reference || `PAYOS-${orderCode}`, id: p.ma_thanh_toan }, t);
      if (['EXPIRED', 'CANCELLED', 'NO_SHOW'].includes(p.st)) {
        await B.createRefunds(t, p.ma_don, 100, 'Tiền về sau khi đơn đã hết hạn/hủy: hoàn lại toàn bộ');
        await B.refreshPayStatus(t, p.ma_don);
        await logWebhook(p.ma_thanh_toan, orderCode, 'NEEDS_REVIEW', `Tiền về khi đơn đang ${p.st}. Đã tạo yêu cầu hoàn tiền 100%.`, raw, t);
        return { ok: true, review: true };
      }
      await B.refreshPayStatus(t, p.ma_don);
      await logWebhook(p.ma_thanh_toan, orderCode, 'ACCEPTED', null, raw, t);
      return { ok: true };
    });
  } catch (e) {
    const no = sqlErrNo(e);
    if (no === 2601 || no === 2627) {
      await logWebhook(null, orderCode, 'DUPLICATE', 'Mã giao dịch ngân hàng bị trùng', raw).catch(() => {});
      return { ok: true, duplicate: true };
    }
    throw e;
  }
}

async function handleWebhook(body) {
  if (!verifyWebhook(body)) {
    await logWebhook(null, body?.data?.orderCode, 'REJECTED', 'Chữ ký không hợp lệ', body).catch(() => {});
    throw new HttpError(400, 'Chữ ký không hợp lệ');
  }
  const d = body.data;
  if (String(body.code) === '00' && String(d.code || '00') === '00' && d.orderCode != null) {
    return applyPaymentSuccess({ orderCode: d.orderCode, amount: d.amount, reference: d.reference, raw: body });
  }
  await logWebhook(null, d.orderCode, 'REJECTED', `Webhook không phải giao dịch thành công (code=${body.code})`, body).catch(() => {});
  return { ok: true };
}

/* Chủ động hỏi PayOS khi webhook chưa tới (dùng lúc người dùng đang chờ ở màn QR) */
async function syncPending(ma_don) {
  if (!live()) return;
  const p = await one(`SELECT TOP 1 ma_don_payos AS oc FROM dbo.ThanhToan WHERE ma_don = @id AND trang_thai = 'PENDING' AND phuong_thuc = 'PAYOS_QR' ORDER BY ma_thanh_toan DESC`, { id: ma_don });
  if (!p || !p.oc) return;
  try {
    const res = await fetch(`https://api-merchant.payos.vn/v2/payment-requests/${p.oc}`, { headers: payosHeaders() });
    const j = await res.json();
    if (j.code === '00' && j.data && j.data.status === 'PAID') {
      const ref = j.data.transactions && j.data.transactions[0] && j.data.transactions[0].reference;
      await applyPaymentSuccess({ orderCode: Number(p.oc), amount: j.data.amountPaid || j.data.amount, reference: ref || `SYNC-${p.oc}`, raw: { source: 'sync', data: j.data } });
    }
  } catch (e) { console.error('[payos sync]', e.message); }
}

/* Chế độ demo: giả lập khách đã chuyển khoản */
async function mockPay(so_don) {
  if (live()) throw new HttpError(403, 'Chỉ dùng được ở chế độ demo (chưa cấu hình PayOS)');
  const p = await one(`SELECT TOP 1 p.ma_don_payos AS oc, p.so_tien FROM dbo.ThanhToan p JOIN dbo.DonDatSan d ON d.ma_don = p.ma_don
                       WHERE d.so_don = @s AND p.trang_thai = 'PENDING' ORDER BY p.ma_thanh_toan DESC`, { s: so_don });
  if (!p) throw new HttpError(404, 'Không có giao dịch đang chờ');
  return applyPaymentSuccess({ orderCode: Number(p.oc), amount: p.so_tien, reference: `MOCK-${p.oc}`, raw: { source: 'mock' } });
}

module.exports = { live, startPayment, handleWebhook, applyPaymentSuccess, syncPending, mockPay, verifyWebhook, signData, signCreate };
