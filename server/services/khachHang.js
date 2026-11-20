/* server/services/khachHang.js - MÃ KHÁCH HÀNG (dùng để khách tra cứu lịch sử đặt sân)
   - Mỗi số điện thoại là một khách, mỗi khách có một mã dạng KH-XXXXXXXX.
   - Lần đầu đặt sân: tạo khách và mã. Lần sau cùng số điện thoại: dùng lại mã cũ.
   - Mã chỉ hiện trên vé / email của đơn có email TRÙNG email đăng ký của khách. */
const crypto = require('crypto');
const { layMotDong, thucThi, maLoiSql } = require('../db');

// 32 ký tự, bỏ các ký tự dễ nhầm (0 và O, 1 và I): 32^8 ≈ 1.100 tỷ tổ hợp
const KY_TU = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAU_MA = /^KH-[A-Z0-9]{8}$/;

function taoMaKhach() {
    let day = '';
    for (let i = 0; i < 8; i++) day += KY_TU[crypto.randomInt(KY_TU.length)];
    return 'KH-' + day;
}

// Khách gõ thường / có dấu cách / thiếu "KH-" vẫn nhận được. Trả null nếu sai định dạng.
function chuanHoaMa(giaTri) {
    const s = String(giaTri || '').trim().toUpperCase().replace(/\s+/g, '');
    const day = s.startsWith('KH-') ? s : 'KH-' + s;
    return MAU_MA.test(day) ? day : null;
}

// Tìm khách theo số điện thoại, chưa có thì tạo mới. Gọi bên trong giao dịch tạo đơn.
// Trả về { ma_khach_hang, ma_code, email } hoặc null nếu đơn không có số điện thoại.
async function timHoacTaoKhach(gd, khach) {
    if (!khach || !khach.sdt) return null;

    for (let lan = 0; lan < 3; lan++) {
        try {
            // NOT EXISTS + HOLDLOCK: hai đơn cùng số điện thoại đến cùng lúc vẫn chỉ tạo MỘT khách
            await thucThi(
                `INSERT INTO dbo.KhachHang (ma_code, so_dien_thoai, ten, email)
         SELECT @code, @sdt, @ten, @email
         WHERE NOT EXISTS (SELECT 1 FROM dbo.KhachHang WITH (UPDLOCK, HOLDLOCK) WHERE so_dien_thoai = @sdt)`,
                { code: taoMaKhach(), sdt: khach.sdt, ten: khach.ten || null, email: khach.email || null }, gd);
            break;
        } catch (loi) {
            const ma = maLoiSql(loi);
            if (!(ma === 2601 || ma === 2627) || lan === 2) throw loi; // trùng mã ngẫu nhiên (cực hiếm): thử mã khác
        }
    }
    // Khách đã có mà chưa có email đăng ký (ví dụ tạo ở quầy): lấy email của đơn đầu tiên có email
    if (khach.email) {
        await thucThi('UPDATE dbo.KhachHang SET email = @email WHERE so_dien_thoai = @sdt AND email IS NULL', { email: khach.email, sdt: khach.sdt }, gd);
    }
    return layMotDong('SELECT ma_khach_hang, ma_code, email FROM dbo.KhachHang WHERE so_dien_thoai = @sdt', { sdt: khach.sdt }, gd);
}

const layKhachTheoMa = (maCode, gd) => layMotDong(
    'SELECT ma_khach_hang, ma_code, ten, email, so_dien_thoai FROM dbo.KhachHang WHERE ma_code = @ma', { ma: maCode }, gd);

// Dùng cho "Quên mã": khớp số điện thoại hoặc email đã đăng ký
const layKhachTheoLienHe = (lienHe, gd) => layMotDong(
    'SELECT TOP 1 ma_khach_hang, ma_code, ten, email FROM dbo.KhachHang WHERE so_dien_thoai = @lh OR email = @lh ORDER BY ma_khach_hang',
    { lh: lienHe }, gd);

module.exports = { taoMaKhach, chuanHoaMa, timHoacTaoKhach, layKhachTheoMa, layKhachTheoLienHe };