const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { rows, one, exec, tx, HttpError } = require('../db');
const { h, bad, int, text, phone, email, isDate, RE } = require('../util');
const { auth } = require('../auth');
const S = require('../settings');

const r = express.Router();
r.use(auth({ roles: ['ADMIN'] }));

const audit = (req, hanh_dong, doi_tuong, ma, cu, moi) => exec(
  `INSERT INTO dbo.NhatKyThaoTac (ma_nguoi_dung, hanh_dong, doi_tuong, ma_doi_tuong, gia_tri_cu, gia_tri_moi, dia_chi_ip) VALUES (@u, @a, @d, @m, @c, @n, @ip)`,
  { u: req.user.id, a: hanh_dong, d: doi_tuong, m: String(ma), c: cu ? JSON.stringify(cu) : null, n: moi ? JSON.stringify(moi) : null, ip: req.ip });

/* ---------- ép kiểu theo đặc tả cột ---------- */
function coerce(spec, raw, label) {
  const empty = raw === undefined || raw === null || raw === '';
  if (empty) {
    if (spec.req) throw bad(`Thiếu ${label}`);
    return spec.type === 'bool' ? 0 : null;
  }
  switch (spec.type) {
    case 'str': { const s = String(raw).trim(); if (s.length > (spec.max || 255)) throw bad(`${label} quá dài`); return s; }
    case 'int': { const n = Number(raw); if (!Number.isInteger(n) || (spec.min != null && n < spec.min)) throw bad(`${label} không hợp lệ`); return n; }
    case 'num': { const n = Number(raw); if (!Number.isFinite(n) || (spec.min != null && n < spec.min)) throw bad(`${label} không hợp lệ`); return n; }
    case 'bool': return raw === true || raw === 1 || raw === '1' || raw === 'true' ? 1 : 0;
    case 'date': if (!isDate(String(raw))) throw bad(`${label} không hợp lệ (định dạng YYYY-MM-DD)`); return String(raw);
    case 'time': { const s = String(raw).slice(0, 5); if (!RE.time.test(s)) throw bad(`${label} không hợp lệ (HH:MM)`); return s + ':00'; }
    case 'datetime': { const s = String(raw).replace('T', ' '); if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(s)) throw bad(`${label} không hợp lệ`); return s.slice(0, 16) + ':00'; }
    case 'enum': if (!spec.values.includes(raw)) throw bad(`${label} không hợp lệ`); return raw;
    default: return raw;
  }
}

function crud(base, o) {
  const pick = (body, creating) => {
    const out = {};
    for (const [k, spec] of Object.entries(o.cols)) {
      if (!creating && spec.immutable) continue;
      if (!creating && body[k] === undefined) continue;
      const val = coerce(spec, body[k], spec.label || k);
      if (val === null && (creating || spec.nn)) continue; // để DB dùng giá trị mặc định
      out[k] = val;
    }
    return out;
  };
  r.get(base, h(async (req, res) => res.json(await rows(o.list))));
  r.post(base, h(async (req, res) => {
    const v = o.before ? await o.before(pick(req.body || {}, true), req) : pick(req.body || {}, true);
    const keys = Object.keys(v);
    const x = await one(`INSERT INTO ${o.table} (${keys.join(', ')}) OUTPUT inserted.${o.pk} AS id VALUES (${keys.map((k) => '@' + k).join(', ')})`, v);
    await audit(req, 'TAO', o.table.replace('dbo.', ''), x.id, null, v);
    res.status(201).json({ id: x.id, ...(o.after ? await o.after(x.id, req) : {}) });
  }));
  r.put(`${base}/:id`, h(async (req, res) => {
    const old = await one(`SELECT * FROM ${o.table} WHERE ${o.pk} = @id`, { id: req.params.id });
    if (!old) throw new HttpError(404, 'Không tìm thấy bản ghi');
    const v = pick(req.body || {}, false);
    const keys = Object.keys(v);
    if (!keys.length) throw bad('Không có gì để cập nhật');
    await exec(`UPDATE ${o.table} SET ${keys.map((k) => `${k} = @${k}`).join(', ')} WHERE ${o.pk} = @id`, { ...v, id: req.params.id });
    await audit(req, 'SUA', o.table.replace('dbo.', ''), req.params.id, Object.fromEntries(keys.map((k) => [k, old[k]])), v);
    res.json({ ok: true, ...(o.after ? await o.after(req.params.id, req) : {}) });
  }));
  if (o.deletable !== false) {
    r.delete(`${base}/:id`, h(async (req, res) => {
      const old = await one(`SELECT * FROM ${o.table} WHERE ${o.pk} = @id`, { id: req.params.id });
      if (!old) throw new HttpError(404, 'Không tìm thấy bản ghi');
      await exec(`DELETE FROM ${o.table} WHERE ${o.pk} = @id`, { id: req.params.id });
      await audit(req, 'XOA', o.table.replace('dbo.', ''), req.params.id, old, null);
      res.json({ ok: true });
    }));
  }
}

r.get('/lookups', h(async (req, res) => {
  const [loai, san, sanpham] = await Promise.all([
    rows('SELECT ma_loai AS id, ten_loai AS ten, mon FROM dbo.LoaiSan ORDER BY ma_loai'),
    rows('SELECT ma_san AS id, ten_san AS ten, trang_thai FROM dbo.SanDau ORDER BY thu_tu, ma_san'),
    rows('SELECT ma_san_pham AS id, ten_san_pham AS ten FROM dbo.SanPham ORDER BY ten_san_pham'),
  ]);
  res.json({ loai, san, sanpham });
}));

/* ---------- sân ---------- */
crud('/courts', {
  table: 'dbo.SanDau', pk: 'ma_san', deletable: false,
  list: `SELECT s.ma_san, s.so_hieu_san, s.ten_san, s.ma_loai, l.ten_loai, s.trang_thai, CONVERT(VARCHAR(5), s.gio_mo_cua, 108) AS gio_mo_cua,
                CONVERT(VARCHAR(5), s.gio_dong_cua, 108) AS gio_dong_cua, s.mo_ta, s.anh_dai_dien, s.thu_tu
         FROM dbo.SanDau s JOIN dbo.LoaiSan l ON l.ma_loai = s.ma_loai ORDER BY s.thu_tu, s.ma_san`,
  cols: {
    so_hieu_san: { type: 'str', req: true, max: 20, label: 'Số hiệu sân' }, ten_san: { type: 'str', req: true, max: 100, label: 'Tên sân' },
    ma_loai: { type: 'int', req: true, label: 'Loại sân' }, trang_thai: { type: 'enum', values: ['ACTIVE', 'INACTIVE'], req: true, label: 'Trạng thái' },
    gio_mo_cua: { type: 'time', req: true, label: 'Giờ mở cửa' }, gio_dong_cua: { type: 'time', req: true, label: 'Giờ đóng cửa' },
    mo_ta: { type: 'str', max: 255, label: 'Mô tả' }, anh_dai_dien: { type: 'str', max: 500, label: 'Ảnh đại diện (URL)' }, thu_tu: { type: 'int', nn: true, label: 'Thứ tự' },
  },
});
crud('/court-types', {
  table: 'dbo.LoaiSan', pk: 'ma_loai',
  list: 'SELECT ma_loai, ten_loai, mon, hang, mo_ta FROM dbo.LoaiSan ORDER BY ma_loai',
  cols: { ten_loai: { type: 'str', req: true, max: 100, label: 'Tên loại' }, mon: { type: 'enum', values: ['BADMINTON', 'PICKLEBALL'], req: true, label: 'Môn' },
    hang: { type: 'enum', values: ['THUONG', 'VIP'], req: true, label: 'Hạng' }, mo_ta: { type: 'str', max: 255, label: 'Mô tả' } },
});

/* ---------- bảng giá & ngày lễ ---------- */
crud('/pricing', {
  table: 'dbo.BangGiaSan', pk: 'ma_bang_gia',
  list: `SELECT b.ma_bang_gia, b.ma_san, s.ten_san, b.ma_loai, l.ten_loai, b.loai_khung_gio, b.loai_ngay, CONVERT(VARCHAR(5), b.gio_bat_dau, 108) AS gio_bat_dau,
                CONVERT(VARCHAR(5), b.gio_ket_thuc, 108) AS gio_ket_thuc, b.gia_moi_gio, CONVERT(VARCHAR(10), b.ap_dung_tu_ngay, 23) AS ap_dung_tu_ngay,
                CONVERT(VARCHAR(10), b.ap_dung_den_ngay, 23) AS ap_dung_den_ngay
         FROM dbo.BangGiaSan b LEFT JOIN dbo.SanDau s ON s.ma_san = b.ma_san LEFT JOIN dbo.LoaiSan l ON l.ma_loai = b.ma_loai
         ORDER BY ISNULL(b.ma_loai, 999), b.ma_san, b.loai_ngay, b.gio_bat_dau, b.ap_dung_tu_ngay`,
  cols: {
    ma_san: { type: 'int', label: 'Sân' }, ma_loai: { type: 'int', label: 'Loại sân' },
    loai_khung_gio: { type: 'enum', values: ['PEAK', 'OFFPEAK'], req: true, label: 'Khung giờ' },
    loai_ngay: { type: 'enum', values: ['NGAY_THUONG', 'CUOI_TUAN', 'NGAY_LE', 'MOI_NGAY'], req: true, label: 'Loại ngày' },
    gio_bat_dau: { type: 'time', req: true, label: 'Từ giờ' }, gio_ket_thuc: { type: 'time', req: true, label: 'Đến giờ' },
    gia_moi_gio: { type: 'int', req: true, min: 1, label: 'Giá / giờ' }, ap_dung_tu_ngay: { type: 'date', req: true, label: 'Áp dụng từ ngày' }, ap_dung_den_ngay: { type: 'date', label: 'Đến ngày' },
  },
  before: (v) => {
    if ((v.ma_san ? 1 : 0) + (v.ma_loai ? 1 : 0) !== 1) throw bad('Chọn đúng một trong hai: Sân cụ thể hoặc Loại sân');
    return v;
  },
});
crud('/holidays', {
  table: 'dbo.NgayLe', pk: 'ngay',
  list: `SELECT CONVERT(VARCHAR(10), ngay, 23) AS ngay, ten FROM dbo.NgayLe ORDER BY ngay DESC`,
  cols: { ngay: { type: 'date', req: true, immutable: true, label: 'Ngày' }, ten: { type: 'str', req: true, max: 100, label: 'Tên ngày lễ' } },
});

/* ---------- bảo trì ---------- */
crud('/maintenance', {
  table: 'dbo.LichBaoTri', pk: 'ma_bao_tri',
  list: `SELECT b.ma_bao_tri, b.ma_san, s.ten_san, CONVERT(VARCHAR(16), b.bat_dau, 126) AS bat_dau, CONVERT(VARCHAR(16), b.ket_thuc, 126) AS ket_thuc, b.ly_do,
                (SELECT COUNT(*) FROM dbo.vw_XungDotBaoTri x WHERE x.ma_bao_tri = b.ma_bao_tri) AS don_xung_dot
         FROM dbo.LichBaoTri b JOIN dbo.SanDau s ON s.ma_san = b.ma_san ORDER BY b.bat_dau DESC`,
  cols: { ma_san: { type: 'int', req: true, label: 'Sân' }, bat_dau: { type: 'datetime', req: true, label: 'Bắt đầu' }, ket_thuc: { type: 'datetime', req: true, label: 'Kết thúc' }, ly_do: { type: 'str', max: 255, label: 'Lý do' } },
  before: (v, req) => { if (v.ket_thuc <= v.bat_dau) throw bad('Thời gian kết thúc phải sau thời gian bắt đầu'); v.ma_nguoi_tao = req.user.id; return v; },
  after: async (id) => ({ don_xung_dot: (await one('SELECT COUNT(*) AS n FROM dbo.vw_XungDotBaoTri WHERE ma_bao_tri = @id', { id })).n }),
});
r.get('/maintenance/conflicts', h(async (req, res) => {
  res.json(await rows(`SELECT ma_bao_tri, ma_san, so_hieu_san, ma_don, so_don, CONVERT(VARCHAR(10), ngay_choi, 23) AS ngay, CONVERT(VARCHAR(5), gio_bat_dau, 108) AS tu,
                              CONVERT(VARCHAR(5), gio_ket_thuc, 108) AS den, ten_khach, sdt_khach, trang_thai_don, trang_thai_thanh_toan
                       FROM dbo.vw_XungDotBaoTri ORDER BY ngay_choi, gio_bat_dau`));
}));

/* ---------- sản phẩm & kho ---------- */
crud('/products', {
  table: 'dbo.SanPham', pk: 'ma_san_pham', deletable: false,
  list: `SELECT p.ma_san_pham, p.ten_san_pham, p.loai_san_pham, p.don_vi_tinh, p.don_gia, p.so_luong_ton, p.muc_canh_bao_ton, p.ma_vach, p.dang_kinh_doanh,
                v.kha_dung FROM dbo.SanPham p LEFT JOIN dbo.vw_TonKhaDungThueDo v ON v.ma_san_pham = p.ma_san_pham ORDER BY p.loai_san_pham DESC, p.ten_san_pham`,
  cols: {
    ten_san_pham: { type: 'str', req: true, max: 100, label: 'Tên sản phẩm' }, loai_san_pham: { type: 'enum', values: ['DO_UONG', 'THUE_DO', 'BAN_LE'], req: true, label: 'Loại' },
    don_vi_tinh: { type: 'str', req: true, max: 20, label: 'Đơn vị' }, don_gia: { type: 'int', req: true, min: 0, label: 'Đơn giá' },
    muc_canh_bao_ton: { type: 'int', min: 0, nn: true, label: 'Mức cảnh báo tồn' }, ma_vach: { type: 'str', max: 50, label: 'Mã vạch' }, dang_kinh_doanh: { type: 'bool', label: 'Đang kinh doanh' },
  },
});
r.post('/products/:id/stock', h(async (req, res) => {
  const id = int(req.params.id, 'Sản phẩm'), loai = req.body?.loai, sl = int(req.body?.so_luong, 'Số lượng');
  if (!['NHAP', 'DIEU_CHINH', 'HUY_HANG'].includes(loai)) throw bad('Loại thao tác không hợp lệ');
  if (loai !== 'DIEU_CHINH' && sl <= 0) throw bad('Số lượng phải lớn hơn 0');
  if (loai === 'DIEU_CHINH' && sl === 0) throw bad('Số lượng điều chỉnh phải khác 0');
  const delta = loai === 'HUY_HANG' ? -sl : sl;
  const out = await tx(async (t) => {
    const u = await one(`UPDATE dbo.SanPham SET so_luong_ton = so_luong_ton + @d OUTPUT inserted.so_luong_ton AS ton WHERE ma_san_pham = @id AND so_luong_ton + @d >= 0`, { d: delta, id }, t);
    if (!u) throw new HttpError(409, 'Tồn kho không đủ hoặc sản phẩm không tồn tại');
    await exec(`INSERT INTO dbo.LichSuKho (ma_san_pham, loai, so_luong_thay_doi, ton_sau, gia_nhap, ma_nguoi_dung, ghi_chu) VALUES (@id, @l, @d, @t, @g, @u, @gc)`,
      { id, l: loai, d: delta, t: u.ton, g: req.body?.gia_nhap ? int(req.body.gia_nhap, 'Giá nhập') : null, u: req.user.id, gc: text(req.body?.ghi_chu, 255, 'ghi chú', false) }, t);
    return { ton: u.ton };
  });
  await audit(req, 'KHO_' + loai, 'SanPham', id, null, { so_luong: delta });
  res.json(out);
}));
r.get('/products/:id/history', h(async (req, res) => {
  res.json(await rows(`SELECT TOP 100 k.loai, k.so_luong_thay_doi, k.ton_sau, k.gia_nhap, k.ghi_chu, n.ho_ten, CONVERT(VARCHAR(16), k.ngay, 126) AS ngay
                       FROM dbo.LichSuKho k LEFT JOIN dbo.NguoiDung n ON n.ma_nguoi_dung = k.ma_nguoi_dung WHERE k.ma_san_pham = @id ORDER BY k.ma_lich_su DESC`, { id: int(req.params.id) }));
}));

/* ---------- khuyến mãi ---------- */
crud('/promos', {
  table: 'dbo.KhuyenMai', pk: 'ma_khuyen_mai', deletable: false,
  list: `SELECT ma_khuyen_mai, ma_code, ten, loai_giam, gia_tri, giam_toi_da, don_toi_thieu, ap_dung_kenh, CONVERT(VARCHAR(10), tu_ngay, 23) AS tu_ngay,
                CONVERT(VARCHAR(10), den_ngay, 23) AS den_ngay, so_luot_toi_da, so_luot_da_dung, dang_hoat_dong FROM dbo.KhuyenMai ORDER BY ma_khuyen_mai DESC`,
  cols: {
    ma_code: { type: 'str', req: true, max: 30, label: 'Mã code' }, ten: { type: 'str', req: true, max: 100, label: 'Tên chương trình' },
    loai_giam: { type: 'enum', values: ['PERCENT', 'AMOUNT'], req: true, label: 'Loại giảm' }, gia_tri: { type: 'int', req: true, min: 1, label: 'Giá trị' },
    giam_toi_da: { type: 'int', min: 1, label: 'Giảm tối đa' }, don_toi_thieu: { type: 'int', min: 0, nn: true, label: 'Đơn tối thiểu' },
    ap_dung_kenh: { type: 'enum', values: ['TAT_CA', 'ONLINE', 'POS'], req: true, label: 'Kênh áp dụng' }, tu_ngay: { type: 'date', req: true, label: 'Từ ngày' },
    den_ngay: { type: 'date', label: 'Đến ngày' }, so_luot_toi_da: { type: 'int', min: 1, label: 'Số lượt tối đa' }, dang_hoat_dong: { type: 'bool', label: 'Đang hoạt động' },
  },
  before: (v) => { if (v.ma_code) v.ma_code = v.ma_code.toUpperCase(); return v; },
});

/* ---------- nhân viên ---------- */
const genPw = () => crypto.randomBytes(5).toString('hex') + 'A1';
r.get('/staff', h(async (req, res) => {
  res.json(await rows(`SELECT ma_nguoi_dung, ten_dang_nhap, ho_ten, email, so_dien_thoai, vai_tro, dang_hoat_dong, bat_buoc_doi_mat_khau,
                              CASE WHEN khoa_den > SYSDATETIME() THEN 1 ELSE 0 END AS dang_bi_khoa, CONVERT(VARCHAR(16), lan_dang_nhap_cuoi, 126) AS dang_nhap_cuoi
                       FROM dbo.NguoiDung ORDER BY vai_tro, ho_ten`));
}));
r.post('/staff', h(async (req, res) => {
  const b = req.body || {};
  const user = text(b.ten_dang_nhap, 50, 'tên đăng nhập');
  if (!/^[a-zA-Z0-9._]{3,50}$/.test(user)) throw bad('Tên đăng nhập chỉ gồm chữ, số, dấu chấm, gạch dưới (3-50 ký tự)');
  const vai = ['STAFF', 'ADMIN'].includes(b.vai_tro) ? b.vai_tro : 'STAFF';
  const pw = genPw();
  const x = await one(`INSERT INTO dbo.NguoiDung (ten_dang_nhap, mat_khau_bam, ho_ten, email, so_dien_thoai, vai_tro, bat_buoc_doi_mat_khau, ma_nguoi_tao)
                       OUTPUT inserted.ma_nguoi_dung AS id VALUES (@u, @h, @n, @e, @s, @v, 1, @c)`,
    { u: user, h: await bcrypt.hash(pw, 10), n: text(b.ho_ten, 100, 'họ tên'), e: email(b.email, false), s: phone(b.so_dien_thoai, false), v: vai, c: req.user.id });
  await audit(req, 'TAO', 'NguoiDung', x.id, null, { ten_dang_nhap: user, vai_tro: vai });
  res.status(201).json({ id: x.id, mat_khau_tam: pw });
}));
r.put('/staff/:id', h(async (req, res) => {
  const id = int(req.params.id), b = req.body || {};
  const old = await one('SELECT ho_ten, email, so_dien_thoai, vai_tro, dang_hoat_dong FROM dbo.NguoiDung WHERE ma_nguoi_dung = @id', { id });
  if (!old) throw new HttpError(404, 'Không tìm thấy tài khoản');
  const vai = ['STAFF', 'ADMIN'].includes(b.vai_tro) ? b.vai_tro : old.vai_tro;
  const active = b.dang_hoat_dong === undefined ? old.dang_hoat_dong : (b.dang_hoat_dong ? 1 : 0);
  if (id === req.user.id && (vai !== 'ADMIN' || !active)) throw new HttpError(409, 'Bạn không thể tự hạ quyền hoặc khóa chính mình');
  await exec('UPDATE dbo.NguoiDung SET ho_ten = @n, email = @e, so_dien_thoai = @s, vai_tro = @v, dang_hoat_dong = @a WHERE ma_nguoi_dung = @id',
    { n: text(b.ho_ten ?? old.ho_ten, 100, 'họ tên'), e: email(b.email ?? old.email, false), s: phone(b.so_dien_thoai ?? old.so_dien_thoai, false), v: vai, a: active, id });
  await audit(req, 'SUA', 'NguoiDung', id, old, { vai_tro: vai, dang_hoat_dong: active });
  res.json({ ok: true });
}));
r.post('/staff/:id/reset-password', h(async (req, res) => {
  const id = int(req.params.id), pw = genPw();
  const n = await exec('UPDATE dbo.NguoiDung SET mat_khau_bam = @h, bat_buoc_doi_mat_khau = 1, so_lan_sai_lien_tiep = 0, khoa_den = NULL WHERE ma_nguoi_dung = @id', { h: await bcrypt.hash(pw, 10), id });
  if (!n) throw new HttpError(404, 'Không tìm thấy tài khoản');
  await audit(req, 'DAT_LAI_MAT_KHAU', 'NguoiDung', id, null, null);
  res.json({ mat_khau_tam: pw });
}));
r.post('/staff/:id/unlock', h(async (req, res) => {
  await exec('UPDATE dbo.NguoiDung SET so_lan_sai_lien_tiep = 0, khoa_den = NULL WHERE ma_nguoi_dung = @id', { id: int(req.params.id) });
  res.json({ ok: true });
}));

/* ---------- cài đặt ---------- */
r.get('/settings', h(async (req, res) => res.json(await rows('SELECT khoa, gia_tri, mo_ta FROM dbo.CauHinhHeThong ORDER BY khoa'))));
r.put('/settings/:khoa', h(async (req, res) => {
  const k = req.params.khoa;
  const old = await one('SELECT gia_tri FROM dbo.CauHinhHeThong WHERE khoa = @k', { k });
  if (!old) throw new HttpError(404, 'Không có cấu hình này');
  const v = text(req.body?.gia_tri, 500, 'giá trị');
  if (S.NUMERIC.includes(k) && !/^\d+$/.test(v)) throw bad('Giá trị phải là số nguyên không âm');
  if (['HUY_HOAN_PHAN_TRAM_MUON', 'PHAN_TRAM_COC'].includes(k) && Number(v) > 100) throw bad('Phần trăm tối đa 100');
  await exec('UPDATE dbo.CauHinhHeThong SET gia_tri = @v, ngay_cap_nhat = SYSDATETIME(), ma_nguoi_cap_nhat = @u WHERE khoa = @k', { v, u: req.user.id, k });
  S.clear();
  await audit(req, 'SUA_CAU_HINH', 'CauHinhHeThong', k, { gia_tri: old.gia_tri }, { gia_tri: v });
  res.json({ ok: true });
}));

/* ---------- khách hàng, nhật ký, webhook, ca ---------- */
r.get('/customers', h(async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 60);
  res.json(await rows(
    `SELECT TOP 200 sdt_khach AS sdt, MAX(ten_khach) AS ten, MAX(email_khach) AS email, COUNT(*) AS so_don,
            SUM(CASE WHEN trang_thai_don IN ('CONFIRMED', 'CHECKED_IN', 'COMPLETED') THEN 1 ELSE 0 END) AS don_hop_le,
            SUM(CASE WHEN trang_thai_don = 'NO_SHOW' THEN 1 ELSE 0 END) AS so_no_show,
            SUM(CASE WHEN trang_thai_don = 'CANCELLED' THEN 1 ELSE 0 END) AS so_huy,
            SUM(CASE WHEN trang_thai_don IN ('CONFIRMED', 'CHECKED_IN', 'COMPLETED') THEN phai_thu ELSE 0 END) AS tong_chi_tieu,
            CONVERT(VARCHAR(10), MAX(ngay_tao), 23) AS gan_nhat
     FROM dbo.DonDatSan WHERE sdt_khach IS NOT NULL AND (@q = '' OR sdt_khach LIKE @lk OR ten_khach LIKE @lk)
     GROUP BY sdt_khach ORDER BY MAX(ngay_tao) DESC`, { q, lk: `%${q}%` }));
}));
r.get('/audit', h(async (req, res) => {
  res.json(await rows(`SELECT TOP 200 a.ma_nhat_ky, a.hanh_dong, a.doi_tuong, a.ma_doi_tuong, a.gia_tri_cu, a.gia_tri_moi, n.ho_ten, a.dia_chi_ip, CONVERT(VARCHAR(19), a.ngay, 126) AS ngay
                       FROM dbo.NhatKyThaoTac a LEFT JOIN dbo.NguoiDung n ON n.ma_nguoi_dung = a.ma_nguoi_dung ORDER BY a.ma_nhat_ky DESC`));
}));
r.get('/webhooks', h(async (req, res) => {
  const kq = ['ACCEPTED', 'REJECTED', 'DUPLICATE', 'NEEDS_REVIEW'].includes(req.query.kq) ? req.query.kq : null;
  res.json(await rows(`SELECT TOP 200 ma_nhat_ky, ma_thanh_toan, ma_don_payos, ket_qua, ly_do, CONVERT(VARCHAR(19), ngay_nhan, 126) AS ngay
                       FROM dbo.NhatKyWebhook WHERE (@kq IS NULL OR ket_qua = @kq) ORDER BY ma_nhat_ky DESC`, { kq }));
}));
r.get('/shifts', h(async (req, res) => {
  res.json(await rows(`SELECT TOP 100 ma_ca, ho_ten, CONVERT(VARCHAR(16), mo_luc, 126) AS mo_luc, CONVERT(VARCHAR(16), dong_luc, 126) AS dong_luc, tien_dau_ca,
                              thu_tien_mat, thu_chuyen_khoan_qr, hoan_tien_mat, tien_mat_ly_thuyet, tien_mat_dem_cuoi_ca, chenh_lech FROM dbo.vw_ChotCa ORDER BY ma_ca DESC`));
}));

/* ---------- thống kê ---------- */
function range(req) {
  const to = isDate(req.query.to) ? req.query.to : null, from = isDate(req.query.from) ? req.query.from : null;
  if (!from || !to || from > to) throw bad('Khoảng ngày không hợp lệ');
  if ((new Date(to) - new Date(from)) / 864e5 > 800) throw bad('Khoảng thời gian tối đa 800 ngày');
  return { f: from, t: to };
}

async function statsData(req) {
  const { f, t } = range(req);
  const month = req.query.group === 'month';
  const key = month ? `LEFT(CONVERT(VARCHAR(10), ngay, 23), 7)` : `CONVERT(VARCHAR(10), ngay, 23)`;
  const p = { f, t };
  const [openRow, byTime, byMethod, split, refunds, occ, occCourt, emp, status, peak, services, kpiOrders] = await Promise.all([
    one(`SELECT ISNULL(SUM(DATEDIFF(MINUTE, gio_mo_cua, gio_dong_cua)), 0) AS phut FROM dbo.SanDau WHERE trang_thai = 'ACTIVE'`),
    rows(`SELECT ${key} AS k, SUM(doanh_thu) AS doanh_thu, SUM(so_giao_dich) AS so_gd FROM dbo.vw_DoanhThuNgay WHERE ngay BETWEEN @f AND @t GROUP BY ${key} ORDER BY k`, p),
    rows(`SELECT phuong_thuc, SUM(doanh_thu) AS doanh_thu, SUM(so_giao_dich) AS so_gd FROM dbo.vw_DoanhThuNgay WHERE ngay BETWEEN @f AND @t GROUP BY phuong_thuc`, p),
    one(`SELECT ISNULL(SUM(tien_san), 0) AS tien_san, ISNULL(SUM(tien_dich_vu), 0) AS tien_dich_vu, ISNULL(SUM(giam_gia), 0) AS giam_gia, ISNULL(SUM(so_don), 0) AS so_don
         FROM dbo.vw_DoanhThuSanDichVu WHERE ngay BETWEEN @f AND @t`, p),
    one(`SELECT ISNULL(SUM(tien_hoan), 0) AS tien_hoan, ISNULL(SUM(so_lan_hoan), 0) AS so_lan FROM dbo.vw_HoanTienNgay WHERE ngay BETWEEN @f AND @t`, p),
    rows(`SELECT ${key} AS k, SUM(phut_da_dat) AS phut FROM dbo.vw_TyLeLapDay WHERE ngay BETWEEN @f AND @t GROUP BY ${key} ORDER BY k`, p),
    rows(`SELECT so_hieu_san, SUM(phut_da_dat) AS phut, MAX(phut_mo_cua) AS mo FROM dbo.vw_TyLeLapDay WHERE ngay BETWEEN @f AND @t GROUP BY so_hieu_san ORDER BY so_hieu_san`, p),
    rows(`SELECT ISNULL(ho_ten, N'Online (PayOS)') AS ten, SUM(doanh_thu) AS doanh_thu, SUM(so_giao_dich) AS so_gd FROM dbo.vw_DoanhThuNhanVien WHERE ngay BETWEEN @f AND @t GROUP BY ho_ten ORDER BY SUM(doanh_thu) DESC`, p),
    rows(`SELECT trang_thai_don AS st, COUNT(*) AS n FROM dbo.DonDatSan WHERE loai_don = 'DAT_SAN' AND CAST(ngay_tao AS DATE) BETWEEN @f AND @t GROUP BY trang_thai_don`, p),
    rows(`SELECT DATEPART(HOUR, ct.gio_bat_dau) AS gio, COUNT(*) / 2.0 AS gio_dat FROM dbo.ChiTietDonDat ct JOIN dbo.DonDatSan d ON d.ma_don = ct.ma_don
          WHERE ct.con_hieu_luc = 1 AND d.trang_thai_don IN ('CONFIRMED', 'CHECKED_IN', 'COMPLETED') AND ct.ngay_choi BETWEEN @f AND @t GROUP BY DATEPART(HOUR, ct.gio_bat_dau) ORDER BY gio`, p),
    rows(`SELECT TOP 10 sp.ten_san_pham AS ten, SUM(dv.so_luong) AS sl, SUM(dv.thanh_tien) AS tien FROM dbo.DichVuDonDat dv
          JOIN dbo.DonDatSan d ON d.ma_don = dv.ma_don JOIN dbo.SanPham sp ON sp.ma_san_pham = dv.ma_san_pham
          WHERE d.trang_thai_thanh_toan = 'PAID' AND CAST(d.ngay_tao AS DATE) BETWEEN @f AND @t GROUP BY sp.ten_san_pham ORDER BY SUM(dv.thanh_tien) DESC`, p),
    one(`SELECT ISNULL(SUM(DATEDIFF(MINUTE, ct.gio_bat_dau, ct.gio_ket_thuc)), 0) AS phut FROM dbo.ChiTietDonDat ct JOIN dbo.DonDatSan d ON d.ma_don = ct.ma_don
         WHERE ct.con_hieu_luc = 1 AND d.trang_thai_don IN ('CONFIRMED', 'CHECKED_IN', 'COMPLETED') AND ct.ngay_choi BETWEEN @f AND @t`, p),
  ]);
  const days = Math.round((new Date(t) - new Date(f)) / 864e5) + 1;
  const openPerDay = Number(openRow.phut);
  const doanhThu = byMethod.reduce((a, x) => a + Number(x.doanh_thu), 0);
  const perBucket = (k) => (month ? new Date(k.slice(0, 4), Number(k.slice(5, 7)), 0).getDate() : 1);
  return {
    from: f, to: t, group: month ? 'month' : 'day',
    kpi: {
      doanh_thu: doanhThu, hoan_tien: Number(refunds.tien_hoan), doanh_thu_thuan: doanhThu - Number(refunds.tien_hoan),
      so_don: Number(split.so_don), tien_san: Number(split.tien_san), tien_dich_vu: Number(split.tien_dich_vu), giam_gia: Number(split.giam_gia),
      gio_dat: Number(kpiOrders.phut) / 60, ty_le_lap_day: openPerDay ? Math.round((1000 * Number(kpiOrders.phut)) / (openPerDay * days)) / 10 : 0,
    },
    doanh_thu: byTime.map((x) => ({ k: x.k, doanh_thu: Number(x.doanh_thu), so_gd: Number(x.so_gd) })),
    lap_day: occ.map((x) => ({ k: x.k, ty_le: openPerDay ? Math.round((1000 * Number(x.phut)) / (openPerDay * perBucket(x.k))) / 10 : 0 })),
    lap_day_san: occCourt.map((x) => ({ san: x.so_hieu_san, ty_le: x.mo ? Math.round((1000 * Number(x.phut)) / (Number(x.mo) * days)) / 10 : 0 })),
    phuong_thuc: byMethod.map((x) => ({ ...x, doanh_thu: Number(x.doanh_thu) })), nhan_vien: emp.map((x) => ({ ...x, doanh_thu: Number(x.doanh_thu) })),
    trang_thai_don: status, gio_cao_diem: peak.map((x) => ({ gio: x.gio, gio_dat: Number(x.gio_dat) })), top_dich_vu: services.map((x) => ({ ...x, tien: Number(x.tien) })),
  };
}
r.get('/stats', h(async (req, res) => res.json(await statsData(req))));

r.get('/stats/export.csv', h(async (req, res) => {
  const d = await statsData(req);
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [['Thời gian', 'Doanh thu', 'Số giao dịch'].map(q).join(',')];
  d.doanh_thu.forEach((x) => lines.push([x.k, x.doanh_thu, x.so_gd].map(q).join(',')));
  lines.push('', ['Phương thức', 'Doanh thu', 'Số giao dịch'].map(q).join(','));
  d.phuong_thuc.forEach((x) => lines.push([x.phuong_thuc, x.doanh_thu, x.so_gd].map(q).join(',')));
  lines.push('', ['Nhân viên', 'Doanh thu', 'Số giao dịch'].map(q).join(','));
  d.nhan_vien.forEach((x) => lines.push([x.ten, x.doanh_thu, x.so_gd].map(q).join(',')));
  lines.push('', ['Tổng doanh thu', d.kpi.doanh_thu].map(q).join(','), ['Hoàn tiền', d.kpi.hoan_tien].map(q).join(','), ['Doanh thu thuần', d.kpi.doanh_thu_thuan].map(q).join(','));
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="doanh-thu_${d.from}_${d.to}.csv"`);
  res.send('\uFEFF' + lines.join('\r\n'));
}));

module.exports = r;
