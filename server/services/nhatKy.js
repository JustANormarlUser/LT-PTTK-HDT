/* ===========================================================================
   server/services/nhatKy.js - GHI NHẬT KÝ THAO TÁC (ai làm gì, lúc nào)
   Gọi hàm ghiNhatKy() sau mỗi thao tác quan trọng: sửa giá, hủy đơn, hoàn tiền, cấp tài khoản...
   =========================================================================== */
const { thucThi } = require('../db');

async function ghiNhatKy(req, hanhDong, doiTuong, maDoiTuong, giaTriCu, giaTriMoi) {
  try {
    await thucThi(
      `INSERT INTO dbo.NhatKyThaoTac (ma_nguoi_dung, hanh_dong, doi_tuong, ma_doi_tuong, gia_tri_cu, gia_tri_moi, dia_chi_ip)
       VALUES (@nd, @hd, @dt, @ma, @cu, @moi, @ip)`,
      {
        nd: req && req.nguoiDung ? req.nguoiDung.id : null, hd: hanhDong, dt: doiTuong, ma: String(maDoiTuong),
        cu: giaTriCu ? JSON.stringify(giaTriCu) : null, moi: giaTriMoi ? JSON.stringify(giaTriMoi) : null, ip: req ? req.ip : null,
      });
  } catch (loi) {
    // Lỗi ghi nhật ký không được làm hỏng thao tác chính
    console.error('[nhật ký]', loi.message);
  }
}

module.exports = { ghiNhatKy };
