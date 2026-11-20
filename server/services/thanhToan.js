/* ===========================================================================
   server/services/thanhToan.js - THANH TOÁN QR (PAYOS) VÀ WEBHOOK

   Luồng thanh toán online:
     1. Khách bấm đặt  -> tạo đơn HOLDING + một dòng ThanhToan PENDING có orderCode.
     2. Gọi PayOS lấy mã QR đúng số tiền, hiện cho khách quét.
     3. Khách chuyển khoản -> PayOS gọi WEBHOOK về server -> ta kiểm tra chữ ký rồi
        ghi nhận tiền, đổi đơn sang CONFIRMED (hoặc PAID nếu trả đủ).
     4. Nếu webhook chậm, trang chờ thanh toán còn tự hỏi lại PayOS (dongBoTuPayos).

   Chế độ DEMO (chưa điền khóa PayOS): hiện QR minh họa và có nút giả lập chuyển khoản.
   =========================================================================== */
const crypto = require('crypto');
const QRCode = require('qrcode');
const { layNhieuDong, layMotDong, thucThi, giaoDich, soLon, LoiHttp, maLoiSql } = require('../db');
const DAT_SAN = require('./datSan');
const CAU_HINH = require('../config');

const dangDungPayosThat = () => !!(process.env.PAYOS_CLIENT_ID && process.env.PAYOS_API_KEY && process.env.PAYOS_CHECKSUM_KEY);
const diaChiWeb = () => (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const kyHmac = (chuoi) => crypto.createHmac('sha256', process.env.PAYOS_CHECKSUM_KEY || '').update(chuoi).digest('hex');
const tieuDePayos = () => ({ 'Content-Type': 'application/json', 'x-client-id': process.env.PAYOS_CLIENT_ID, 'x-api-key': process.env.PAYOS_API_KEY });

// Chữ ký khi TẠO link: các trường xếp theo thứ tự alphabet
function kyTaoLink({ amount, cancelUrl, description, orderCode, returnUrl }) {
  return kyHmac(`amount=${amount}&cancelUrl=${cancelUrl}&description=${description}&orderCode=${orderCode}&returnUrl=${returnUrl}`);
}

// Chữ ký của WEBHOOK: lấy mọi trường trong "data", xếp alphabet, nối key=value rồi ký HMAC-SHA256
function kyDuLieuWebhook(data) {
  const chuoi = Object.keys(data).sort().map((khoa) => {
    let giaTri = data[khoa];
    if (giaTri === null || giaTri === undefined || giaTri === 'null' || giaTri === 'undefined') giaTri = '';
    else if (typeof giaTri === 'object') giaTri = JSON.stringify(giaTri);
    return `${khoa}=${giaTri}`;
  }).join('&');
  return kyHmac(chuoi);
}

function kiemTraChuKyWebhook(body) {
  if (!body || typeof body.data !== 'object' || !body.data || typeof body.signature !== 'string') return false;
  const a = Buffer.from(kyDuLieuWebhook(body.data), 'utf8');
  const b = Buffer.from(body.signature, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function taoLienKetThanhToan({ orderCode, amount, description, expiredAt, items, nguoiMua }) {
  if (!dangDungPayosThat()) {
    // Chế độ demo
    const nganHang = process.env.BANK_ID;
    const taiKhoan = process.env.BANK_ACCOUNT;
    const anhVietQr = nganHang && taiKhoan
      ? `https://img.vietqr.io/image/${nganHang}-${taiKhoan}-compact2.png?amount=${amount}&addInfo=${encodeURIComponent(description)}&accountName=${encodeURIComponent(process.env.BANK_ACCOUNT_NAME || '')}`
      : null;
    return {
      demo: true,
      anh_qr_url: anhVietQr,
      anh_qr_data: anhVietQr ? null : await QRCode.toDataURL(`MINI9|${description}|${amount}`, { margin: 1, width: 240 }),
      link: null,
    };
  }
  const returnUrl = diaChiWeb();
  const cancelUrl = diaChiWeb();
  const body = { orderCode, amount, description, items, returnUrl, cancelUrl, expiredAt, ...nguoiMua };
  body.signature = kyTaoLink(body);

  const res = await fetch('https://api-merchant.payos.vn/v2/payment-requests', { method: 'POST', headers: tieuDePayos(), body: JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  if (j.code !== '00' || !j.data) throw new LoiHttp(502, `Không tạo được mã thanh toán PayOS: ${j.desc || res.status}`);
  return { demo: false, link: j.data.checkoutUrl, anh_qr_url: null, anh_qr_data: await QRCode.toDataURL(j.data.qrCode, { margin: 1, width: 260 }) };
}

// Tạo dòng ThanhToan PENDING và lấy QR. Số tiền: đơn đang giữ chỗ thì trả "tiền cọc", ngược lại trả phần còn lại.
async function batDauThanhToan(maDon) {
  const orderCode = Date.now() * 10 + Math.floor(Math.random() * 10);

  const thongTin = await giaoDich(async (gd) => {
    const don = await DAT_SAN.layDon(gd, 'd.ma_don = @id', { id: maDon });
    if (!don) throw new LoiHttp(404, 'Không tìm thấy đơn');
    if (don.trang_thai_don !== 'HOLDING') throw new LoiHttp(409, 'Đơn không còn ở trạng thái chờ thanh toán');
    const soTien = Math.min(Number(don.tien_coc) || Number(don.tong_tien), Number(don.con_phai_thu));
    if (soTien < CAU_HINH.TIEN_THANH_TOAN_TOI_THIEU) throw new LoiHttp(400, `Số tiền thanh toán tối thiểu ${CAU_HINH.TIEN_THANH_TOAN_TOI_THIEU.toLocaleString('vi-VN')}đ`);

    await thucThi(`UPDATE dbo.ThanhToan SET trang_thai = 'CANCELLED' WHERE ma_don = @id AND trang_thai = 'PENDING'`, { id: maDon }, gd);
    const dong = await layMotDong(
      `INSERT INTO dbo.ThanhToan (ma_don, phuong_thuc, muc_dich, ma_don_payos, so_tien)
       OUTPUT inserted.ma_thanh_toan
       VALUES (@id, 'PAYOS_QR', @md, @oc, @tien)`,
      { id: maDon, md: soTien < Number(don.tong_tien) ? 'COC' : 'THANH_TOAN', oc: soLon(orderCode), tien: soTien }, gd);
    return { ma_thanh_toan: dong.ma_thanh_toan, so_tien: soTien, don };
  });

  try {
    const don = thongTin.don;
    const lienKet = await taoLienKetThanhToan({
      orderCode,
      amount: thongTin.so_tien,
      description: don.so_don,
      expiredAt: Math.floor(Date.now() / 1000) + CAU_HINH.THOI_GIAN_GIU_CHO_PHUT * 60,
      items: [{ name: `Dat san ${don.so_don}`.slice(0, 50), quantity: 1, price: thongTin.so_tien }],
      nguoiMua: { buyerName: don.ten_khach || undefined, buyerPhone: don.sdt_khach || undefined, buyerEmail: don.email_khach || undefined },
    });
    await thucThi('UPDATE dbo.ThanhToan SET link_thanh_toan = @l WHERE ma_thanh_toan = @id', { l: lienKet.link, id: thongTin.ma_thanh_toan });
    return {
      so_don: don.so_don, so_tien: thongTin.so_tien, demo: lienKet.demo, link: lienKet.link,
      anh_qr_data: lienKet.anh_qr_data, anh_qr_url: lienKet.anh_qr_url,
    };
  } catch (loi) {
    await thucThi(`UPDATE dbo.ThanhToan SET trang_thai = 'FAILED' WHERE ma_thanh_toan = @id`, { id: thongTin.ma_thanh_toan });
    throw loi;
  }
}

async function ghiNhatKyWebhook(maThanhToan, orderCode, ketQua, lyDo, noiDung, gd) {
  await thucThi(
    `INSERT INTO dbo.NhatKyWebhook (ma_thanh_toan, ma_don_payos, ket_qua, ly_do, noi_dung_goc) VALUES (@tt, @oc, @kq, @ly, @nd)`,
    { tt: maThanhToan || null, oc: orderCode ? soLon(orderCode) : null, kq: ketQua, ly: lyDo || null, nd: noiDung ? JSON.stringify(noiDung) : null }, gd);
}

// Khi tiền đã về (từ webhook hoặc từ việc hỏi lại PayOS). Gọi nhiều lần vẫn an toàn: tiền chỉ được ghi MỘT lần.
async function xuLyThanhToanThanhCong({ orderCode, soTien, maGiaoDich, noiDungGoc }) {
  try {
    return await giaoDich(async (gd) => {
      const tt = await layMotDong(
        `SELECT p.ma_thanh_toan, p.ma_don, p.so_tien, p.trang_thai, d.trang_thai_don AS tt_don
         FROM dbo.ThanhToan AS p WITH (UPDLOCK, ROWLOCK) JOIN dbo.DonDatSan d ON d.ma_don = p.ma_don
         WHERE p.ma_don_payos = @oc`, { oc: soLon(orderCode) }, gd);

      if (!tt) {
        await ghiNhatKyWebhook(null, orderCode, 'REJECTED', 'Không tìm thấy giao dịch tương ứng', noiDungGoc, gd);
        return { ok: false };
      }
      if (tt.trang_thai === 'SUCCESS') {
        await ghiNhatKyWebhook(tt.ma_thanh_toan, orderCode, 'DUPLICATE', 'Giao dịch đã được xử lý trước đó', noiDungGoc, gd);
        return { ok: true, trung: true };
      }
      if (Number(soTien) !== Number(tt.so_tien)) {
        await ghiNhatKyWebhook(tt.ma_thanh_toan, orderCode, 'NEEDS_REVIEW', `Số tiền lệch: nhận ${soTien}, mong đợi ${tt.so_tien}`, noiDungGoc, gd);
        return { ok: false, canXem: true };
      }

      await thucThi(
        `UPDATE dbo.ThanhToan SET trang_thai = 'SUCCESS', ngay_thanh_toan = SYSDATETIME(), ma_giao_dich = @mgd WHERE ma_thanh_toan = @id`,
        { mgd: maGiaoDich || `PAYOS-${orderCode}`, id: tt.ma_thanh_toan }, gd);

      if (['EXPIRED', 'CANCELLED'].includes(tt.tt_don)) {
        // Tiền về sau khi đơn đã hết hạn / hủy: tạo yêu cầu hoàn lại toàn bộ để không mất tiền của khách
        await DAT_SAN.taoYeuCauHoanTien(gd, tt.ma_don, 100, 'Tiền về sau khi đơn đã hết hạn/hủy: hoàn lại toàn bộ');
        await DAT_SAN.capNhatTrangThaiThanhToan(gd, tt.ma_don);
        await ghiNhatKyWebhook(tt.ma_thanh_toan, orderCode, 'NEEDS_REVIEW', `Tiền về khi đơn đang ${tt.tt_don}. Đã tạo yêu cầu hoàn tiền.`, noiDungGoc, gd);
        return { ok: true, canXem: true };
      }
      await DAT_SAN.capNhatTrangThaiThanhToan(gd, tt.ma_don);
      await ghiNhatKyWebhook(tt.ma_thanh_toan, orderCode, 'ACCEPTED', null, noiDungGoc, gd);
      return { ok: true };
    });
  } catch (loi) {
    const ma = maLoiSql(loi);
    if (ma === 2601 || ma === 2627) {
      await ghiNhatKyWebhook(null, orderCode, 'DUPLICATE', 'Mã giao dịch ngân hàng bị trùng', noiDungGoc).catch(() => {});
      return { ok: true, trung: true };
    }
    throw loi;
  }
}

async function xuLyWebhook(body) {
  if (!kiemTraChuKyWebhook(body)) {
    await ghiNhatKyWebhook(null, body && body.data && body.data.orderCode, 'REJECTED', 'Chữ ký không hợp lệ', body).catch(() => {});
    throw new LoiHttp(400, 'Chữ ký không hợp lệ');
  }
  const d = body.data;
  if (String(body.code) === '00' && String(d.code || '00') === '00' && d.orderCode !== undefined && d.orderCode !== null) {
    return xuLyThanhToanThanhCong({ orderCode: d.orderCode, soTien: d.amount, maGiaoDich: d.reference, noiDungGoc: body });
  }
  await ghiNhatKyWebhook(null, d.orderCode, 'REJECTED', `Không phải giao dịch thành công (code=${body.code})`, body).catch(() => {});
  return { ok: true };
}

// Webhook có thể chậm: khi khách đang chờ ở màn QR, chủ động hỏi PayOS xem đã thanh toán chưa
async function dongBoTuPayos(maDon) {
  if (!dangDungPayosThat()) return;
  const tt = await layMotDong(
    `SELECT TOP 1 ma_don_payos AS oc FROM dbo.ThanhToan WHERE ma_don = @id AND trang_thai = 'PENDING' AND phuong_thuc = 'PAYOS_QR' ORDER BY ma_thanh_toan DESC`, { id: maDon });
  if (!tt || !tt.oc) return;
  try {
    const res = await fetch(`https://api-merchant.payos.vn/v2/payment-requests/${tt.oc}`, { headers: tieuDePayos() });
    const j = await res.json();
    if (j.code === '00' && j.data && j.data.status === 'PAID') {
      const giaoDichDau = j.data.transactions && j.data.transactions[0];
      await xuLyThanhToanThanhCong({
        orderCode: Number(tt.oc), soTien: j.data.amountPaid || j.data.amount,
        maGiaoDich: (giaoDichDau && giaoDichDau.reference) || `SYNC-${tt.oc}`, noiDungGoc: { nguon: 'dong-bo', data: j.data },
      });
    }
  } catch (loi) {
    console.error('[PayOS đồng bộ]', loi.message);
  }
}

// Chế độ DEMO: giả lập khách đã chuyển khoản (đi đúng đường xử lý như webhook thật)
async function giaLapThanhToan(soDon) {
  if (dangDungPayosThat()) throw new LoiHttp(403, 'Chỉ dùng được ở chế độ demo (chưa cấu hình PayOS)');
  const tt = await layMotDong(
    `SELECT TOP 1 p.ma_don_payos AS oc, p.so_tien FROM dbo.ThanhToan p JOIN dbo.DonDatSan d ON d.ma_don = p.ma_don
     WHERE d.so_don = @so AND p.trang_thai = 'PENDING' ORDER BY p.ma_thanh_toan DESC`, { so: soDon });
  if (!tt) throw new LoiHttp(404, 'Không có giao dịch đang chờ');
  return xuLyThanhToanThanhCong({ orderCode: Number(tt.oc), soTien: tt.so_tien, maGiaoDich: `GIALAP-${tt.oc}`, noiDungGoc: { nguon: 'gia-lap' } });
}

module.exports = {
  dangDungPayosThat, batDauThanhToan, xuLyWebhook, xuLyThanhToanThanhCong, dongBoTuPayos, giaLapThanhToan,
  kiemTraChuKyWebhook, kyDuLieuWebhook,
};
