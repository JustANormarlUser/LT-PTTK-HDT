const nodemailer = require('nodemailer');
const QRCode = require('qrcode');
const { rows, one, exec } = require('../db');
const B = require('./booking');
const S = require('../settings');
const { esc, vnd } = require('../util');

const enabled = !!process.env.SMTP_HOST;
const transporter = enabled
  ? nodemailer.createTransport({ host: process.env.SMTP_HOST, port: +(process.env.SMTP_PORT || 587), secure: process.env.SMTP_SECURE === 'true',
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined })
  : null;

async function sendRaw({ to, subject, html, attachments }) {
  if (!enabled) { console.log(`[MAIL-DEV] → ${to} | ${subject}\n${html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 400)}`); return; }
  await transporter.sendMail({ from: process.env.SMTP_FROM || process.env.SMTP_USER, to, subject, html, attachments });
}

const fmtDay = (d) => d.split('-').reverse().join('/');
const lichHtml = (o) => o.lich.map((l) => `<li>${esc(l.ten_san)}: <b>${l.tu} – ${l.den}</b>, ngày ${fmtDay(l.ngay)}</li>`).join('');
const wrap = (ten, body) => `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;border:1px solid #eee;border-radius:12px;overflow:hidden">
  <div style="background:#ff7a1a;color:#fff;padding:14px 20px;font-size:20px;font-weight:bold">${esc(ten)}</div><div style="padding:20px;color:#222;line-height:1.6">${body}</div></div>`;

async function buildMail(n, o, ten) {
  const total = `Tổng thanh toán: <b>${vnd(o.phai_thu)}</b> (đã thanh toán ${vnd(o.da_thanh_toan)})`;
  switch (n.loai_su_kien) {
    case 'XAC_NHAN': {
      const png = await QRCode.toBuffer(o.so_don, { margin: 1, width: 220 });
      return { subject: `[${ten}] Vé điện tử – đơn ${o.so_don}`, attachments: [{ filename: 'qr.png', content: png, cid: 'qr@mini9' }],
        html: wrap(ten, `<p>Xin chào <b>${esc(o.ten_khach)}</b>, đặt sân của bạn đã được xác nhận.</p><p>Mã đơn: <b style="font-size:18px">${o.so_don}</b></p><ul>${lichHtml(o)}</ul><p>${total}</p>
          <p style="text-align:center"><img src="cid:qr@mini9" width="180" alt="QR check-in"/><br/>Đưa mã này cho nhân viên khi đến sân.</p>
          <p style="font-size:12px;color:#777">Hủy trước giờ chơi ${(await S.num('HUY_HOAN_100_TRUOC_GIO'))} giờ được hoàn 100%. Tra cứu/hủy đơn tại ${esc(process.env.BASE_URL || '')}.</p>`) };
    }
    case 'HET_HAN': return { subject: `[${ten}] Đơn ${o.so_don} đã hết hạn giữ chỗ`, html: wrap(ten, `<p>Đơn <b>${o.so_don}</b> chưa được thanh toán kịp thời nên hệ thống đã nhả sân. Bạn có thể đặt lại bất cứ lúc nào.</p>`) };
    case 'HUY_DON': return { subject: `[${ten}] Đơn ${o.so_don} đã được hủy`, html: wrap(ten, `<p>Đơn <b>${o.so_don}</b> đã được hủy${o.ly_do_huy ? ': ' + esc(o.ly_do_huy) : ''}.</p>${o.hoan_dang_cho > 0 ? `<p>Số tiền hoàn lại dự kiến: <b>${vnd(o.hoan_dang_cho)}</b>. Quán sẽ chuyển lại cho bạn trong thời gian sớm nhất.</p>` : ''}`) };
    case 'HOAN_TIEN': return { subject: `[${ten}] Hoàn tiền đơn ${o.so_don}`, html: wrap(ten, `<p>Yêu cầu hoàn tiền cho đơn <b>${o.so_don}</b> đã được ghi nhận / xử lý. Nếu cần hỗ trợ vui lòng liên hệ quán.</p>`) };
    case 'NHAC_LICH': return { subject: `[${ten}] Nhắc lịch chơi – đơn ${o.so_don}`, html: wrap(ten, `<p>Sắp đến giờ chơi của bạn:</p><ul>${lichHtml(o)}</ul><p>Mã đơn: <b>${o.so_don}</b></p>`) };
    case 'NO_SHOW': return { subject: `[${ten}] Đơn ${o.so_don} được đánh dấu vắng mặt`, html: wrap(ten, `<p>Chúng tôi không thấy bạn đến sân theo lịch của đơn <b>${o.so_don}</b> nên đã giải phóng sân.</p>`) };
    default: return null;
  }
}

async function sendQueue() {
  const list = await rows(`SELECT TOP 20 tb.ma_thong_bao, tb.ma_don, tb.loai_su_kien, tb.so_lan_thu, d.email_khach
    FROM dbo.ThongBao tb JOIN dbo.DonDatSan d ON d.ma_don = tb.ma_don
    WHERE tb.kenh = 'EMAIL' AND tb.trang_thai IN ('PENDING', 'FAILED') AND tb.so_lan_thu < 5 ORDER BY tb.ma_thong_bao`);
  if (!list.length) return 0;
  const ten = (await S.get('TEN_QUAN')) || 'Mini9 Court';
  for (const n of list) {
    if (!n.email_khach) {
      await exec(`UPDATE dbo.ThongBao SET trang_thai = 'SENT', ngay_gui = SYSDATETIME(), loi_cuoi = N'Khách không có email' WHERE ma_thong_bao = @id`, { id: n.ma_thong_bao });
      continue;
    }
    try {
      const o = await B.getOrder(null, 'd.ma_don = @id', { id: n.ma_don });
      const m = await buildMail(n, o, ten);
      if (m) await sendRaw({ to: n.email_khach, ...m });
      await exec(`UPDATE dbo.ThongBao SET trang_thai = 'SENT', ngay_gui = SYSDATETIME(), so_lan_thu = so_lan_thu + 1, loi_cuoi = NULL WHERE ma_thong_bao = @id`, { id: n.ma_thong_bao });
    } catch (e) {
      await exec(`UPDATE dbo.ThongBao SET trang_thai = 'FAILED', so_lan_thu = so_lan_thu + 1, loi_cuoi = @e WHERE ma_thong_bao = @id`, { id: n.ma_thong_bao, e: String(e.message).slice(0, 480) });
    }
  }
  return list.length;
}

async function queueReminders() {
  await exec(`INSERT INTO dbo.ThongBao (ma_don, loai_su_kien, kenh)
    SELECT v.ma_don, 'NHAC_LICH', 'EMAIL' FROM dbo.vw_DonDatTongHop v
    WHERE v.trang_thai_don = 'CONFIRMED' AND v.loai_don = 'DAT_SAN' AND v.email_khach IS NOT NULL
      AND v.bat_dau_som_nhat BETWEEN SYSDATETIME() AND DATEADD(MINUTE, 60, SYSDATETIME())
      AND NOT EXISTS (SELECT 1 FROM dbo.ThongBao x WHERE x.ma_don = v.ma_don AND x.loai_su_kien = 'NHAC_LICH')`);
}

module.exports = { enabled, sendRaw, sendQueue, queueReminders };
