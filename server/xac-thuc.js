/* ===========================================================================
   server/xac-thuc.js - ĐĂNG NHẬP, TOKEN, PHÂN QUYỀN
   - Mật khẩu lưu dạng băm bcrypt, không lưu mật khẩu thô.
   - Đăng nhập thành công trả về token (JWT) hạn 12 giờ. Trình duyệt gửi lại token
     ở mỗi yêu cầu (header Authorization: Bearer ...).
   - Phân quyền kiểm tra Ở SERVER cho mỗi API, không chỉ ẩn menu ở giao diện.
   =========================================================================== */
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { layMotDong, thucThi, LoiHttp } = require('./db');
const { baoVeLoi } = require('./tien-ich');

const bimat = () => process.env.JWT_SECRET;
// Băm giả để thời gian phản hồi giống nhau dù tên đăng nhập có tồn tại hay không
const BAM_GIA = bcrypt.hashSync('khong-ton-tai', 10);

async function dangNhap(tenDangNhap, matKhau) {
  const nd = await layMotDong(
    `SELECT ma_nguoi_dung, ten_dang_nhap, mat_khau_bam, ho_ten, vai_tro, dang_hoat_dong
     FROM dbo.NguoiDung WHERE ten_dang_nhap = @ten`,
    { ten: String(tenDangNhap || '').trim() });

  if (!nd) {
    await bcrypt.compare(String(matKhau || ''), BAM_GIA);
    throw new LoiHttp(401, 'Sai tên đăng nhập hoặc mật khẩu');
  }
  const dung = await bcrypt.compare(String(matKhau || ''), nd.mat_khau_bam);
  if (!dung) throw new LoiHttp(401, 'Sai tên đăng nhập hoặc mật khẩu');
  if (!nd.dang_hoat_dong) throw new LoiHttp(403, 'Tài khoản đã bị khóa. Liên hệ quản lý.');

  const token = jwt.sign({ id: nd.ma_nguoi_dung }, bimat(), { expiresIn: '12h' });
  return {
    token,
    nguoi_dung: { id: nd.ma_nguoi_dung, ten_dang_nhap: nd.ten_dang_nhap, ho_ten: nd.ho_ten, vai_tro: nd.vai_tro },
  };
}

// Middleware: bắt buộc đăng nhập, và nếu có danh sách vaiTro thì phải thuộc danh sách đó
function yeuCauDangNhap(vaiTro) {
  return baoVeLoi(async (req, res, next) => {
    const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
    if (!m) throw new LoiHttp(401, 'Cần đăng nhập');

    let giaiMa;
    try {
      giaiMa = jwt.verify(m[1], bimat());
    } catch (e) {
      throw new LoiHttp(401, 'Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại');
    }

    const nd = await layMotDong(
      `SELECT ma_nguoi_dung AS id, ten_dang_nhap, ho_ten, vai_tro
       FROM dbo.NguoiDung WHERE ma_nguoi_dung = @id AND dang_hoat_dong = 1`,
      { id: giaiMa.id });
    if (!nd) throw new LoiHttp(401, 'Tài khoản không còn hoạt động');
    if (vaiTro && !vaiTro.includes(nd.vai_tro)) throw new LoiHttp(403, 'Bạn không có quyền thực hiện thao tác này');

    req.nguoiDung = nd;
    next();
  });
}

async function doiMatKhau(id, matKhauCu, matKhauMoi) {
  if (!matKhauMoi || matKhauMoi.length < 8) throw new LoiHttp(400, 'Mật khẩu mới phải từ 8 ký tự');
  if (!/[A-Za-z]/.test(matKhauMoi) || !/\d/.test(matKhauMoi)) throw new LoiHttp(400, 'Mật khẩu mới phải có cả chữ và số');
  const nd = await layMotDong('SELECT mat_khau_bam FROM dbo.NguoiDung WHERE ma_nguoi_dung = @id', { id });
  if (!(await bcrypt.compare(String(matKhauCu || ''), nd.mat_khau_bam))) throw new LoiHttp(400, 'Mật khẩu hiện tại không đúng');
  const bam = await bcrypt.hash(matKhauMoi, 10);
  await thucThi('UPDATE dbo.NguoiDung SET mat_khau_bam = @bam WHERE ma_nguoi_dung = @id', { bam, id });
}

module.exports = { dangNhap, yeuCauDangNhap, doiMatKhau };
