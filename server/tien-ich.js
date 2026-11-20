/* ===========================================================================
   server/tien-ich.js - CÁC HÀM KIỂM TRA DỮ LIỆU VÀ TIỆN ÍCH DÙNG CHUNG
   =========================================================================== */
const { LoiHttp } = require('./db');

// Bọc hàm async của route để lỗi tự chuyển sang bộ xử lý lỗi chung
const baoVeLoi = (ham) => (req, res, next) => Promise.resolve(ham(req, res, next)).catch(next);

const MAU = {
  ngay: /^\d{4}-\d{2}-\d{2}$/,
  gio: /^([01]\d|2[0-3]):[0-5]\d$/,
  sdt: /^0\d{8,10}$/,
  email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
};

const loiNhap = (thongBao) => new LoiHttp(400, thongBao);

function laNgayHopLe(chuoi) {
  if (!MAU.ngay.test(chuoi || '')) return false;
  const d = new Date(chuoi + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === chuoi;
}

function soNguyen(giaTri, ten = 'Giá trị') {
  const n = Number(giaTri);
  if (giaTri === '' || giaTri === null || giaTri === undefined || !Number.isInteger(n)) {
    throw loiNhap(`${ten} không hợp lệ`);
  }
  return n;
}

function chuoi(giaTri, toiDa, ten, batBuoc = true) {
  const s = (giaTri === undefined || giaTri === null ? '' : String(giaTri)).trim();
  if (!s) {
    if (batBuoc) throw loiNhap(`Thiếu ${ten}`);
    return null;
  }
  if (s.length > toiDa) throw loiNhap(`${ten} quá dài (tối đa ${toiDa} ký tự)`);
  return s;
}

function soDienThoai(giaTri, batBuoc = true) {
  const s = (giaTri === undefined || giaTri === null ? '' : String(giaTri)).replace(/[\s.\-]/g, '');
  if (!s) {
    if (batBuoc) throw loiNhap('Thiếu số điện thoại');
    return null;
  }
  if (!MAU.sdt.test(s)) throw loiNhap('Số điện thoại không hợp lệ (9-11 chữ số, bắt đầu bằng 0)');
  return s;
}

function emailHopLe(giaTri, batBuoc = true) {
  const s = (giaTri === undefined || giaTri === null ? '' : String(giaTri)).trim().toLowerCase();
  if (!s) {
    if (batBuoc) throw loiNhap('Thiếu email');
    return null;
  }
  if (!MAU.email.test(s) || s.length > 254) throw loiNhap('Email không hợp lệ');
  return s;
}

function congNgay(ngay, soNgay) {
  const d = new Date(ngay + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + soNgay);
  return d.toISOString().slice(0, 10);
}

const thoatHtml = (s) => String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dinhDangTien = (n) => Number(n || 0).toLocaleString('vi-VN') + 'đ';

module.exports = { baoVeLoi, MAU, loiNhap, laNgayHopLe, soNguyen, chuoi, soDienThoai, emailHopLe, congNgay, thoatHtml, dinhDangTien };
