/* ===========================================================================
   js/nhan-vien/khoi-dong.js - KHỞI ĐỘNG TRANG QUẦY (file này nạp cuối cùng)
   Kiểm tra đăng nhập (STAFF hoặc ADMIN), tải thông tin quán để in hóa đơn, mở trang đầu tiên.
   =========================================================================== */
let CAU_HINH_WEB = { ten_quan: 'Mini9 Court', dia_chi: '', sdt: '' };

document.addEventListener('DOMContentLoaded', async () => {
  try {
    CAU_HINH_WEB = await apiGet('/cau-hinh');
  } catch (loi) {
    baoLoi(loi);
  }
  // Đóng chi tiết đơn thì tải lại trang đang xem để thấy thay đổi
  document.getElementById('hop-chi-tiet-don').addEventListener('close', () => lamMoiTrangHienTai());
  await khoiDongTrang({ cacVaiTro: ['STAFF', 'ADMIN'], trang: 'so-do-san' });
});
