const { HttpError } = require('./db');

const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const RE = {
  date: /^\d{4}-\d{2}-\d{2}$/,
  time: /^([01]\d|2[0-3]):[0-5]\d$/,
  phone: /^0\d{8,10}$/,
  email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
};

function isDate(s) {
  if (!RE.date.test(s || '')) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
}
const bad = (msg) => new HttpError(400, msg);
const int = (v, name = 'Giá trị') => {
  const n = Number(v);
  if (v === '' || v === null || v === undefined || !Number.isInteger(n)) throw bad(`${name} không hợp lệ`);
  return n;
};
const text = (v, max, name, required = true) => {
  const s = (v ?? '').toString().trim();
  if (!s) { if (required) throw bad(`Thiếu ${name}`); return null; }
  if (s.length > max) throw bad(`${name} quá dài (tối đa ${max} ký tự)`);
  return s;
};
const phone = (v, required = true) => {
  const s = (v ?? '').toString().replace(/[\s.\-]/g, '');
  if (!s) { if (required) throw bad('Thiếu số điện thoại'); return null; }
  if (!RE.phone.test(s)) throw bad('Số điện thoại không hợp lệ (9-11 chữ số, bắt đầu bằng 0)');
  return s;
};
const email = (v, required = true) => {
  const s = (v ?? '').toString().trim().toLowerCase();
  if (!s) { if (required) throw bad('Thiếu email'); return null; }
  if (!RE.email.test(s) || s.length > 254) throw bad('Email không hợp lệ');
  return s;
};
const addDays = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const vnd = (n) => Number(n || 0).toLocaleString('vi-VN') + 'đ';

module.exports = { h, RE, isDate, bad, int, text, phone, email, addDays, esc, vnd };
