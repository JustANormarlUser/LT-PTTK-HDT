const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { one, exec, HttpError } = require('./db');
const { h } = require('./util');
const S = require('./settings');

const secret = () => process.env.JWT_SECRET;
const DUMMY = bcrypt.hashSync('khong-ton-tai', 10);
const sign = (payload, expiresIn) => jwt.sign(payload, secret(), { expiresIn });
const verify = (token) => jwt.verify(token, secret());

async function login(username, password) {
  const u = await one(
    `SELECT ma_nguoi_dung AS id, ten_dang_nhap, mat_khau_bam, ho_ten, vai_tro, dang_hoat_dong, bat_buoc_doi_mat_khau AS must,
            CASE WHEN khoa_den > SYSDATETIME() THEN 1 ELSE 0 END AS locked,
            DATEDIFF(SECOND, SYSDATETIME(), khoa_den) AS khoa_giay
     FROM dbo.NguoiDung WHERE ten_dang_nhap = @u`, { u: String(username || '').trim() });
  if (!u) { await bcrypt.compare(String(password || ''), DUMMY); throw new HttpError(401, 'Sai tên đăng nhập hoặc mật khẩu'); }
  if (!u.dang_hoat_dong) throw new HttpError(403, 'Tài khoản đã bị vô hiệu hóa. Liên hệ quản lý.');
  if (u.locked) throw new HttpError(423, `Tài khoản bị khóa tạm do nhập sai nhiều lần. Thử lại sau ${Math.ceil(u.khoa_giay / 60)} phút.`);
  const ok = await bcrypt.compare(String(password || ''), u.mat_khau_bam);
  if (!ok) {
    const max = await S.num('DANG_NHAP_SAI_TOI_DA'), phut = await S.num('KHOA_DANG_NHAP_PHUT');
    await exec(`UPDATE dbo.NguoiDung SET
        khoa_den = CASE WHEN so_lan_sai_lien_tiep + 1 >= @max THEN DATEADD(MINUTE, @phut, SYSDATETIME()) ELSE khoa_den END,
        so_lan_sai_lien_tiep = CASE WHEN so_lan_sai_lien_tiep + 1 >= @max THEN 0 ELSE so_lan_sai_lien_tiep + 1 END
      WHERE ma_nguoi_dung = @id`, { max, phut, id: u.id });
    throw new HttpError(401, 'Sai tên đăng nhập hoặc mật khẩu');
  }
  await exec('UPDATE dbo.NguoiDung SET so_lan_sai_lien_tiep = 0, khoa_den = NULL, lan_dang_nhap_cuoi = SYSDATETIME() WHERE ma_nguoi_dung = @id', { id: u.id });
  return {
    token: sign({ typ: 'staff', id: u.id }, '12h'),
    user: { id: u.id, ten_dang_nhap: u.ten_dang_nhap, ho_ten: u.ho_ten, vai_tro: u.vai_tro, must: !!u.must },
  };
}

function auth(opts = {}) {
  return h(async (req, res, next) => {
    const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
    if (!m) throw new HttpError(401, 'Cần đăng nhập');
    let p;
    try { p = verify(m[1]); } catch { throw new HttpError(401, 'Phiên đăng nhập đã hết hạn'); }
    if (p.typ !== 'staff') throw new HttpError(401, 'Phiên đăng nhập không hợp lệ');
    const u = await one(`SELECT ma_nguoi_dung AS id, ten_dang_nhap, ho_ten, vai_tro, bat_buoc_doi_mat_khau AS must
                         FROM dbo.NguoiDung WHERE ma_nguoi_dung = @id AND dang_hoat_dong = 1`, { id: p.id });
    if (!u) throw new HttpError(401, 'Tài khoản không còn hoạt động');
    if (u.must && !opts.allowMust) throw new HttpError(403, 'Bạn cần đổi mật khẩu trước khi sử dụng hệ thống', { code: 'MUST_CHANGE_PASSWORD' });
    if (opts.roles && !opts.roles.includes(u.vai_tro)) throw new HttpError(403, 'Bạn không có quyền thực hiện thao tác này');
    req.user = u;
    next();
  });
}

async function changePassword(id, oldPw, newPw) {
  if (!newPw || newPw.length < 8) throw new HttpError(400, 'Mật khẩu mới phải từ 8 ký tự');
  if (!/[A-Za-z]/.test(newPw) || !/\d/.test(newPw)) throw new HttpError(400, 'Mật khẩu mới phải có cả chữ và số');
  const u = await one('SELECT mat_khau_bam FROM dbo.NguoiDung WHERE ma_nguoi_dung = @id', { id });
  if (!(await bcrypt.compare(String(oldPw || ''), u.mat_khau_bam))) throw new HttpError(400, 'Mật khẩu hiện tại không đúng');
  if (oldPw === newPw) throw new HttpError(400, 'Mật khẩu mới phải khác mật khẩu cũ');
  const hash = await bcrypt.hash(newPw, 10);
  await exec('UPDATE dbo.NguoiDung SET mat_khau_bam = @h, bat_buoc_doi_mat_khau = 0 WHERE ma_nguoi_dung = @id', { h: hash, id });
}

module.exports = { login, auth, changePassword, sign, verify };
