/* ===========================================================================
   server/crud.js - BỘ "THÊM / SỬA / XÓA" DÙNG CHUNG CHO CÁC MÀN QUẢN TRỊ
   Mỗi tài nguyên (sân, loại sân, bảng giá, sản phẩm) chỉ cần khai báo:
     - tên bảng, tên cột khóa chính
     - câu SQL lấy danh sách
     - các cột cho phép nhập, kiểu dữ liệu và ràng buộc
   Bộ này tự tạo 4 API: GET (danh sách), POST (thêm), PUT /:id (sửa), DELETE /:id (xóa),
   đồng thời kiểm tra dữ liệu và ghi nhật ký thao tác.
   =========================================================================== */
const { layNhieuDong, layMotDong, thucThi, LoiHttp } = require('./db');
const { baoVeLoi, loiNhap, laNgayHopLe, MAU } = require('./tien-ich');
const { ghiNhatKy } = require('./services/nhatKy');

// Kiểm tra và đổi một giá trị theo đặc tả của cột
function epKieu(dacTa, giaTri, nhan) {
  const trong = giaTri === undefined || giaTri === null || giaTri === '';
  if (trong) {
    if (dacTa.batBuoc) throw loiNhap(`Thiếu ${nhan}`);
    return dacTa.kieu === 'bool' ? 0 : null;
  }
  switch (dacTa.kieu) {
    case 'chuoi': {
      const s = String(giaTri).trim();
      if (s.length > (dacTa.toiDa || 255)) throw loiNhap(`${nhan} quá dài`);
      return s;
    }
    case 'int': {
      const n = Number(giaTri);
      if (!Number.isInteger(n) || (dacTa.nhoNhat !== undefined && n < dacTa.nhoNhat)) throw loiNhap(`${nhan} không hợp lệ`);
      return n;
    }
    case 'bool':
      return giaTri === true || giaTri === 1 || giaTri === '1' || giaTri === 'true' ? 1 : 0;
    case 'gio': {
      const s = String(giaTri).slice(0, 5);
      if (!MAU.gio.test(s)) throw loiNhap(`${nhan} không hợp lệ (định dạng HH:MM)`);
      return s + ':00';
    }
    case 'ngay':
      if (!laNgayHopLe(String(giaTri))) throw loiNhap(`${nhan} không hợp lệ (định dạng YYYY-MM-DD)`);
      return String(giaTri);
    case 'chon':
      if (!dacTa.giaTri.includes(giaTri)) throw loiNhap(`${nhan} không hợp lệ`);
      return giaTri;
    default:
      return giaTri;
  }
}

function taoCrud(router, duongDan, cauHinh) {
  // Lấy các cột hợp lệ từ dữ liệu gửi lên. Thêm mới: bỏ qua ô trống để SQL dùng giá trị mặc định.
  function layGiaTri(body, themMoi) {
    const ketQua = {};
    for (const [ten, dacTa] of Object.entries(cauHinh.cot)) {
      if (!themMoi && body[ten] === undefined) continue;
      const giaTri = epKieu(dacTa, body[ten], dacTa.nhan || ten);
      if (giaTri === null && (themMoi || dacTa.khongChoNull)) continue;
      ketQua[ten] = giaTri;
    }
    return ketQua;
  }

  router.get(duongDan, baoVeLoi(async (req, res) => res.json(await layNhieuDong(cauHinh.danhSach))));

  router.post(duongDan, baoVeLoi(async (req, res) => {
    let giaTri = layGiaTri(req.body || {}, true);
    if (cauHinh.truocKhiLuu) giaTri = await cauHinh.truocKhiLuu(giaTri, null);
    const cot = Object.keys(giaTri);
    const dong = await layMotDong(
      `INSERT INTO ${cauHinh.bang} (${cot.join(', ')}) OUTPUT inserted.${cauHinh.khoa} AS id VALUES (${cot.map((c) => '@' + c).join(', ')})`, giaTri);
    await ghiNhatKy(req, 'TAO', cauHinh.bang.replace('dbo.', ''), dong.id, null, giaTri);
    res.status(201).json({ id: dong.id });
  }));

  router.put(`${duongDan}/:id`, baoVeLoi(async (req, res) => {
    const cu = await layMotDong(`SELECT * FROM ${cauHinh.bang} WHERE ${cauHinh.khoa} = @id`, { id: req.params.id });
    if (!cu) throw new LoiHttp(404, 'Không tìm thấy bản ghi');
    let giaTri = layGiaTri(req.body || {}, false);
    if (cauHinh.truocKhiLuu) giaTri = await cauHinh.truocKhiLuu(giaTri, req.params.id);
    const cot = Object.keys(giaTri);
    if (cot.length === 0) throw loiNhap('Không có gì để cập nhật');
    await thucThi(`UPDATE ${cauHinh.bang} SET ${cot.map((c) => `${c} = @${c}`).join(', ')} WHERE ${cauHinh.khoa} = @id`, { ...giaTri, id: req.params.id });
    await ghiNhatKy(req, 'SUA', cauHinh.bang.replace('dbo.', ''), req.params.id, Object.fromEntries(cot.map((c) => [c, cu[c]])), giaTri);
    res.json({ ok: true });
  }));

  if (cauHinh.choXoa) {
    router.delete(`${duongDan}/:id`, baoVeLoi(async (req, res) => {
      const cu = await layMotDong(`SELECT * FROM ${cauHinh.bang} WHERE ${cauHinh.khoa} = @id`, { id: req.params.id });
      if (!cu) throw new LoiHttp(404, 'Không tìm thấy bản ghi');
      await thucThi(`DELETE FROM ${cauHinh.bang} WHERE ${cauHinh.khoa} = @id`, { id: req.params.id });
      await ghiNhatKy(req, 'XOA', cauHinh.bang.replace('dbo.', ''), req.params.id, cu, null);
      res.json({ ok: true });
    }));
  }
}

module.exports = { taoCrud };
