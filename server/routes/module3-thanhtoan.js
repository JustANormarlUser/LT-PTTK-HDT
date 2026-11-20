/* ===========================================================================
   MODULE 3 - THANH TOÁN QR VÀ THÔNG BÁO

     POST /api/thanh-toan/webhook-payos     PayOS gọi về khi khách chuyển khoản xong
     GET  /api/thanh-toan/:soDon/trang-thai trang chờ thanh toán hỏi mỗi 3 giây
     POST /api/thanh-toan/gia-lap/:soDon    CHẾ ĐỘ DEMO: giả lập khách đã chuyển khoản

   Việc tạo mã QR nằm trong POST /api/dat-san (module 2).
   Email vé xác nhận do services/email.js gửi (xem file đó).
   =========================================================================== */
const express = require('express');
const { layMotDong, LoiHttp } = require('../db');
const { baoVeLoi } = require('../tien-ich');
const THANH_TOAN = require('../services/thanhToan');

const router = express.Router();

// PayOS gọi vào đây. Phải kiểm tra chữ ký (xem services/thanhToan.js) trước khi tin dữ liệu.
router.post('/webhook-payos', baoVeLoi(async (req, res) => {
  await THANH_TOAN.xuLyWebhook(req.body);
  res.json({ success: true });
}));

router.get('/:soDon/trang-thai', baoVeLoi(async (req, res) => {
  const don = await layMotDong('SELECT ma_don, trang_thai_don FROM dbo.DonDatSan WHERE so_don = @so', { so: req.params.soDon });
  if (!don) throw new LoiHttp(404, 'Không tìm thấy đơn');
  if (don.trang_thai_don === 'HOLDING') await THANH_TOAN.dongBoTuPayos(don.ma_don);

  res.json(await layMotDong(
    `SELECT trang_thai_don, trang_thai_thanh_toan, DATEDIFF(SECOND, SYSDATETIME(), het_han_giu_cho) AS con_giay
     FROM dbo.DonDatSan WHERE so_don = @so`, { so: req.params.soDon }));
}));

router.post('/gia-lap/:soDon', baoVeLoi(async (req, res) => {
  res.json(await THANH_TOAN.giaLapThanhToan(req.params.soDon));
}));

module.exports = router;
