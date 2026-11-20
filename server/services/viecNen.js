/* ===========================================================================
   server/services/viecNen.js - VIỆC CHẠY NỀN (mỗi phút một lần)
     1. Nhả sân cho các đơn giữ chỗ đã quá hạn thanh toán.
     2. Gửi các email đang chờ trong bảng ThongBao.
   Lưu ý: chỉ chạy MỘT tiến trình server (nếu chạy nhiều bản thì việc nền bị lặp).
   =========================================================================== */
const DAT_SAN = require('./datSan');
const EMAIL = require('./email');
const CAU_HINH = require('../config');

let dangChay = false;

async function moiPhut() {
  if (dangChay) return;
  dangChay = true;
  try {
    const soDon = await DAT_SAN.hetHanGiuCho();
    if (soDon > 0) console.log(`[việc nền] đã nhả ${soDon} đơn giữ chỗ hết hạn`);
    await EMAIL.guiThongBaoDangCho();
  } catch (loi) {
    console.error('[việc nền]', loi.message);
  } finally {
    dangChay = false;
  }
}

function khoiDong() {
  setInterval(moiPhut, CAU_HINH.CHU_KY_VIEC_NEN_GIAY * 1000);
  setTimeout(moiPhut, 3000);
}

module.exports = { khoiDong, moiPhut };
