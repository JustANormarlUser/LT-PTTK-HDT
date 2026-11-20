/* ===========================================================================
   server/services/email.js - GỬI EMAIL XÁC NHẬN / HỦY ĐƠN
   Cách hoạt động: các nơi khác chỉ thêm một dòng vào bảng ThongBao (trạng thái PENDING).
   Hàm guiThongBaoDangCho() chạy mỗi phút, lấy các dòng chưa gửi ra gửi; lỗi thì thử lại tối đa 5 lần.
   Chưa cấu hình SMTP_HOST trong .env thì chỉ in nội dung email ra màn hình console.
   =========================================================================== */
const nodemailer = require('nodemailer');
const QRCode = require('qrcode');
const { layNhieuDong, thucThi } = require('../db');
const DAT_SAN = require('./datSan');
const CAU_HINH = require('../config');
const { thoatHtml, dinhDangTien } = require('../tien-ich');

const coSmtp = !!process.env.SMTP_HOST;
const nguoiGui = coSmtp
  ? nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  })
  : null;

async function guiEmail({ den, tieuDe, html, dinhKem }) {
  if (!coSmtp) {
    console.log(`[EMAIL-DEV] gửi tới ${den} | ${tieuDe}`);
    return;
  }
  await nguoiGui.sendMail({ from: process.env.SMTP_FROM || process.env.SMTP_USER, to: den, subject: tieuDe, html, attachments: dinhKem });
}

const ngayHienThi = (ngay) => ngay.split('-').reverse().join('/');
const dsLichHtml = (don) => don.lich.map((l) => `<li>${thoatHtml(l.ten_san)}: <b>${l.tu} – ${l.den}</b>, ngày ${ngayHienThi(l.ngay)}</li>`).join('');
const khungEmail = (noiDung) => `
  <div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;border:1px solid #eee;border-radius:12px;overflow:hidden">
    <div style="background:#ff7a1a;color:#fff;padding:14px 20px;font-size:20px;font-weight:bold">${thoatHtml(CAU_HINH.TEN_QUAN)}</div>
    <div style="padding:20px;color:#222;line-height:1.6">${noiDung}</div>
  </div>`;

// Soạn nội dung theo loại sự kiện
async function soanEmail(loai, don) {
  if (loai === 'XAC_NHAN') {
    const anhQr = await QRCode.toBuffer(don.so_don, { margin: 1, width: 220 });
    const conLai = Number(don.con_phai_thu) > 0 ? `<p>Còn lại thanh toán tại quầy: <b>${dinhDangTien(don.con_phai_thu)}</b></p>` : '';
    return {
      tieuDe: `[${CAU_HINH.TEN_QUAN}] Vé điện tử - đơn ${don.so_don}`,
      dinhKem: [{ filename: 'qr.png', content: anhQr, cid: 'qr@mini9' }],
      html: khungEmail(`
        <p>Xin chào <b>${thoatHtml(don.ten_khach)}</b>, đặt sân của bạn đã được xác nhận.</p>
        <p>Mã đơn: <b style="font-size:18px">${don.so_don}</b></p>
                ${don.ma_khach ? `<p>Mã khách hàng của bạn: <b style="font-size:18px">${don.ma_khach}</b><br>Dùng mã này ở mục "Tra cứu đơn" để xem lại lịch sử đặt sân.</p>` : ''}
        <ul>${dsLichHtml(don)}</ul>
        <p>Tổng tiền: <b>${dinhDangTien(don.tong_tien)}</b> (đã thanh toán ${dinhDangTien(don.da_thanh_toan)})</p>${conLai}
        <p style="text-align:center"><img src="cid:qr@mini9" width="180" alt="QR check-in"><br>Đưa mã này cho nhân viên khi đến sân.</p>
        <p style="font-size:12px;color:#777">Hủy trước giờ chơi ${CAU_HINH.HOAN_100_TRUOC_GIO} giờ được hoàn 100% số tiền đã trả.</p>`),
    };
  }
  if (loai === 'HET_HAN') {
    return {
      tieuDe: `[${CAU_HINH.TEN_QUAN}] Đơn ${don.so_don} đã hết hạn giữ chỗ`,
      html: khungEmail(`<p>Đơn <b>${don.so_don}</b> chưa được thanh toán kịp thời nên hệ thống đã nhả sân. Bạn có thể đặt lại bất cứ lúc nào.</p>`),
    };
  }
  const hoan = Number(don.hoan_dang_cho) > 0
    ? `<p>Số tiền sẽ được hoàn lại: <b>${dinhDangTien(don.hoan_dang_cho)}</b>. Quán sẽ chuyển lại cho bạn trong thời gian sớm nhất.</p>` : '';
  return {
    tieuDe: `[${CAU_HINH.TEN_QUAN}] Đơn ${don.so_don} đã được hủy`,
    html: khungEmail(`<p>Đơn <b>${don.so_don}</b> đã được hủy${don.ly_do_huy ? ': ' + thoatHtml(don.ly_do_huy) : ''}.</p>${hoan}`),
  };
}

async function guiThongBaoDangCho() {
  const danhSach = await layNhieuDong(
    `SELECT TOP 20 tb.ma_thong_bao, tb.ma_don, tb.loai_su_kien, d.email_khach
     FROM dbo.ThongBao tb JOIN dbo.DonDatSan d ON d.ma_don = tb.ma_don
     WHERE tb.trang_thai IN ('PENDING', 'FAILED') AND tb.so_lan_thu < 5 ORDER BY tb.ma_thong_bao`);

  for (const tb of danhSach) {
    if (!tb.email_khach) {
      await thucThi(`UPDATE dbo.ThongBao SET trang_thai = 'SENT', ngay_gui = SYSDATETIME(), loi_cuoi = N'Khách không có email' WHERE ma_thong_bao = @id`, { id: tb.ma_thong_bao });
      continue;
    }
    try {
      const don = await DAT_SAN.layDon(null, 'd.ma_don = @id', { id: tb.ma_don });
      const noiDung = await soanEmail(tb.loai_su_kien, don);
      await guiEmail({ den: tb.email_khach, ...noiDung });
      await thucThi(`UPDATE dbo.ThongBao SET trang_thai = 'SENT', ngay_gui = SYSDATETIME(), so_lan_thu = so_lan_thu + 1, loi_cuoi = NULL WHERE ma_thong_bao = @id`, { id: tb.ma_thong_bao });
    } catch (loi) {
      await thucThi(`UPDATE dbo.ThongBao SET trang_thai = 'FAILED', so_lan_thu = so_lan_thu + 1, loi_cuoi = @loi WHERE ma_thong_bao = @id`,
        { id: tb.ma_thong_bao, loi: String(loi.message).slice(0, 480) });
    }
  }
}

module.exports = { coSmtp, guiEmail, guiThongBaoDangCho };
