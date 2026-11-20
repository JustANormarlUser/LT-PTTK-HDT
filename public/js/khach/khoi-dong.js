/* ===========================================================================
   js/khach/khoi-dong.js - KHỞI ĐỘNG TRANG KHÁCH (file này nạp cuối cùng)
   Tải cấu hình quán (chính sách, giờ giữ chỗ...) rồi mở trang đầu tiên.
   =========================================================================== */
let CAU_HINH_WEB = { phut_giu_cho: 10, ti_le_coc: 0, hoan_100_truoc_gio: 2, hoan_phan_tram_muon: 0 };

document.addEventListener('DOMContentLoaded', async () => {
  try {
    CAU_HINH_WEB = await apiGet('/cau-hinh');
    datChu('#ten-quan', CAU_HINH_WEB.ten_quan);
    document.title = `${CAU_HINH_WEB.ten_quan} - Đặt sân cầu lông & pickleball`;
    datChu('#gt-phut-giu', CAU_HINH_WEB.phut_giu_cho);
    datChu('#gt-chinh-sach',
      `Hủy trước giờ chơi ${CAU_HINH_WEB.hoan_100_truoc_gio} giờ: hoàn 100%. ` +
      (CAU_HINH_WEB.hoan_phan_tram_muon ? `Muộn hơn: hoàn ${CAU_HINH_WEB.hoan_phan_tram_muon}%.` : 'Muộn hơn: không hoàn tiền.'));
    datChu('#gt-lien-he', `${CAU_HINH_WEB.dia_chi}\nĐiện thoại: ${CAU_HINH_WEB.sdt}\n${CAU_HINH_WEB.email}`);
  } catch (loi) {
    baoLoi(loi);
  }

  await khoiDongTrang({ trang: 'gioi-thieu' });
  // Được chuyển từ trang nội bộ về vì chưa đăng nhập hoặc hết phiên: mở luôn hộp thoại đăng nhập
  if (location.hash === '#dang-nhap') {
    history.replaceState(null, '', '#gioi-thieu');
    HANH_DONG['mo-dang-nhap']();
  }
});
