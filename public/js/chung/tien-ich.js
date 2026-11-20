/* ===========================================================================
   js/chung/tien-ich.js - HÀM ĐỊNH DẠNG VÀ TIỆN ÍCH DÙNG CHUNG CHO CẢ 3 TRANG
   =========================================================================== */

// Nhãn hiển thị cho trạng thái. Mỗi mục: [chữ hiển thị, màu của nhãn]
const NHAN_TRANG_THAI_DON = {
  HOLDING: ['Đang giữ chỗ', 'warn'],
  CONFIRMED: ['Đã xác nhận', 'info'],
  CHECKED_IN: ['Đang chơi', 'accent'],
  COMPLETED: ['Hoàn thành', 'ok'],
  CANCELLED: ['Đã hủy', 'bad'],
  EXPIRED: ['Hết hạn', 'muted'],
};
const NHAN_THANH_TOAN = {
  PENDING: ['Chưa thanh toán', 'warn'],
  PARTIAL: ['Đã cọc / trả một phần', 'info'],
  PAID: ['Đã thanh toán', 'ok'],
  REFUNDED: ['Đã hoàn tiền', 'muted'],
};
const NHAN_PHUONG_THUC = { CASH: 'Tiền mặt', TRANSFER: 'Chuyển khoản', PAYOS_QR: 'QR (PayOS)' };
const NHAN_LOAI_SAN_PHAM = { DO_UONG: 'Đồ uống', THUE_DO: 'Cho thuê', BAN_LE: 'Bán lẻ' };

const bu0 = (n) => String(n).padStart(2, '0');

function dinhDangTien(n) {
  return Number(n || 0).toLocaleString('vi-VN') + 'đ';
}

// 60000 -> "60k", 37500 -> "37.5k"
function dinhDangRutGon(n) {
  return (n % 1000 === 0 ? n / 1000 : (n / 1000).toFixed(1)) + 'k';
}

// "2026-11-05" -> "05/11/2026"
function dinhDangNgay(ngay) {
  return ngay ? String(ngay).slice(0, 10).split('-').reverse().join('/') : '';
}

// "2026-11-05T18:30:00" -> "18:30 05/11/2026"
function dinhDangGioNgay(iso) {
  return iso ? `${String(iso).slice(11, 16)} ${dinhDangNgay(iso)}` : '';
}

function homNay() {
  const d = new Date();
  return `${d.getFullYear()}-${bu0(d.getMonth() + 1)}-${bu0(d.getDate())}`;
}

function congNgay(ngay, soNgay) {
  const d = new Date(ngay + 'T00:00:00');
  d.setDate(d.getDate() + soNgay);
  return `${d.getFullYear()}-${bu0(d.getMonth() + 1)}-${bu0(d.getDate())}`;
}

function thuTrongTuan(ngay) {
  return ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'][new Date(ngay + 'T00:00:00').getDay()];
}

const phutTuGio = (gio) => Number(gio.split(':')[0]) * 60 + Number(gio.split(':')[1]);
const gioTuPhut = (phut) => `${bu0(Math.floor(phut / 60))}:${bu0(phut % 60)}`;

// Một dòng mô tả khung giờ: "Sân 1: 18:00–20:00 · 05/11/2026"
function moTaKhung(k) {
  return `${k.ten_san}: ${k.tu}–${k.den} · ${dinhDangNgay(k.ngay)}`;
}

const moTaCacKhung = (danhSach) => danhSach.map(moTaKhung).join('\n');
