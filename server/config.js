/* ===========================================================================
   server/config.js - CÁC HẰNG SỐ CHỈNH TAY
   Muốn đổi chính sách của quán, sửa số ở đây rồi khởi động lại server.
   =========================================================================== */
module.exports = {
  // ---- Thông tin quán (hiện trên vé, email, hóa đơn) ----
  TEN_QUAN: 'NghiaPhucKhai',
  DIA_CHI: '123 Đường ABC, P. Phú Thọ, TP. Thủ Dầu Một, Bình Dương',
  SDT_LIEN_HE: '0987 123 456',
  EMAIL_LIEN_HE: 'caulongnpk@gmail.com',

  // ---- Giữ chỗ và đặt sân ----
  THOI_GIAN_GIU_CHO_PHUT: 10,   // khách có bao nhiêu phút để thanh toán sau khi bấm đặt
  SO_DON_CHO_TOI_DA: 3,         // một số điện thoại được có tối đa bao nhiêu đơn đang chờ thanh toán
  SO_GIO_TOI_DA_MOI_DON: 12,    // tổng số giờ chơi tối đa trong một đơn
  DAT_TRUOC_TOI_DA_NGAY: 60,    // chỉ nhận đặt trước tối đa bao nhiêu ngày

  // ---- Đặt cọc (chỉ áp dụng cho đơn đặt ONLINE) ----
  TI_LE_COC_PHAN_TRAM: 10,      // khách trả trước bao nhiêu % tổng tiền. Đặt 0 = trả đủ ngay
  TIEN_THANH_TOAN_TOI_THIEU: 2000, // PayOS không nhận số tiền nhỏ hơn mức này

  // ---- Hủy đơn và hoàn tiền ----
  HOAN_100_TRUOC_GIO: 2,        // hủy trước giờ chơi từ N giờ trở lên: hoàn 100% số đã trả
  HOAN_PHAN_TRAM_MUON: 0,       // hủy muộn hơn mốc trên: hoàn bao nhiêu % (0 = không hoàn)

  // ---- Việc nền ----
  CHU_KY_VIEC_NEN_GIAY: 60,     // bao lâu quét một lần: nhả sân hết hạn, gửi email
};
