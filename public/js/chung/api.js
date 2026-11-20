/* ===========================================================================
   js/chung/api.js - GỌI MÁY CHỦ (API) VÀ LƯU PHIÊN ĐĂNG NHẬP
   Phiên đăng nhập lưu trong sessionStorage (đóng tab là mất), gồm token và thông tin người dùng.
   =========================================================================== */
const KHOA_PHIEN = 'mini9_phien';

function layPhien() {
  try {
    return JSON.parse(sessionStorage.getItem(KHOA_PHIEN));
  } catch (loi) {
    return null;
  }
}

function luuPhien(token, nguoiDung) {
  sessionStorage.setItem(KHOA_PHIEN, JSON.stringify({ token, nguoi_dung: nguoiDung }));
}

function xoaPhien() {
  sessionStorage.removeItem(KHOA_PHIEN);
}

function veTrangDangNhap() {
  location.href = 'index.html#dang-nhap';
}

// Gọi API. Lỗi (mã khác 2xx) được ném ra với thông báo tiếng Việt từ máy chủ.
async function goiApi(phuongThuc, duongDan, duLieu) {
  const phien = layPhien();
  const tieuDe = {};
  if (duLieu !== undefined) tieuDe['Content-Type'] = 'application/json';
  if (phien) tieuDe.Authorization = 'Bearer ' + phien.token;

  let phanHoi;
  try {
    phanHoi = await fetch('/api' + duongDan, {
      method: phuongThuc,
      headers: tieuDe,
      body: duLieu !== undefined ? JSON.stringify(duLieu) : undefined,
    });
  } catch (loi) {
    throw new Error('Không kết nối được máy chủ. Kiểm tra mạng và thử lại.');
  }

  const laJson = (phanHoi.headers.get('content-type') || '').includes('json');
  const ketQua = laJson ? await phanHoi.json().catch(() => ({})) : null;

  if (!phanHoi.ok) {
    const loi = new Error((ketQua && ketQua.thong_bao) || `Lỗi ${phanHoi.status}`);
    loi.maTrangThai = phanHoi.status;
    loi.them = ketQua;
    // Phiên hết hạn khi đang dùng trang nội bộ: đưa về trang đăng nhập
    if (phanHoi.status === 401 && phien) {
      xoaPhien();
      veTrangDangNhap();
    }
    throw loi;
  }
  return ketQua;
}

const apiGet = (duongDan) => goiApi('GET', duongDan);
const apiPost = (duongDan, duLieu) => goiApi('POST', duongDan, duLieu === undefined ? {} : duLieu);
const apiPut = (duongDan, duLieu) => goiApi('PUT', duongDan, duLieu);
const apiXoa = (duongDan) => goiApi('DELETE', duongDan);

// Tải file (ví dụ CSV) cần kèm token nên không dùng thẻ <a> thông thường
async function taiTep(duongDan, tenTep) {
  const phien = layPhien();
  const phanHoi = await fetch('/api' + duongDan, { headers: phien ? { Authorization: 'Bearer ' + phien.token } : {} });
  if (!phanHoi.ok) {
    const loi = await phanHoi.json().catch(() => ({}));
    throw new Error(loi.thong_bao || 'Không tải được file');
  }
  const url = URL.createObjectURL(await phanHoi.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = tenTep;
  a.click();
  URL.revokeObjectURL(url);
}
