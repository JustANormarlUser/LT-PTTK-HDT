// Chạy thử toàn bộ giao diện với API giả (cần: npm install). Dùng: npm run test:ui
const { JSDOM } = require('jsdom');
const fs = require('fs'), path = require('path').join(__dirname, '..', 'public') + '/';
const errors = [];
const hh = (h) => String(h).padStart(2, '0');
const gia = {}; for (let h = 5; h < 23; h++) { gia[hh(h) + ':00'] = h >= 17 ? 60000 : 40000; gia[hh(h) + ':30'] = h >= 17 ? 60000 : 40000; }
const today = new Date(); const D = `${today.getFullYear()}-${hh(today.getMonth() + 1)}-${hh(today.getDate())}`;
const court = (id, extra = {}) => ({ ma_san: id, so_hieu_san: 'S0' + id, ten_san: 'Sân ' + id, anh: null, mo_ta: null, mo: '05:00', dong: '23:00', ten_loai: 'Cầu lông thường', mon: 'BADMINTON', hang: 'THUONG', gia, busy: [], maint: [], ...extra });
const order = { ma_don: 1, so_don: 'MN261105-01000', kenh_dat: 'POS', loai_don: 'DAT_SAN', ten_khach: 'Lan', sdt_khach: '0901234567', email_khach: null, trang_thai_don: 'CHECKED_IN', trang_thai_thanh_toan: 'PARTIAL',
  tong_tien: 120000, giam_gia: 0, phai_thu: 120000, da_thanh_toan: 40000, con_phai_thu: 80000, hoan_dang_cho: 0, ma_code: null, gio_vao: '2026-11-05T18:00:00', gio_ra: null,
  lich: [{ ma_san: 1, ten_san: 'Sân 1', ngay: D, tu: '18:00', den: '20:00', thanh_tien: 120000 }], lich_huy: [], dich_vu: [{ ma_dich_vu_don: 5, ten_san_pham: 'Thuê vợt', loai_san_pham: 'THUE_DO', don_vi_tinh: 'cây', so_luong: 2, don_gia: 20000, thanh_tien: 40000, so_luong_da_tra: 0 }],
  thanh_toan: [{ ma_thanh_toan: 1, phuong_thuc: 'CASH', so_tien: 40000, trang_thai: 'SUCCESS' }], hoan_tien: [], hoa_don: null, chinh_sach_huy: { hoan_phan_tram: 100, phut_den_gio_choi: 300 } };
const R = [
  [/^GET \/config/, { ten_quan: 'Mini9 Court', hold_min: 10, huy_hoan_100_gio: 2, huy_hoan_muon: 0, phan_tram_coc: 0, demo: true }],
  [/^GET \/courts/, [{ ma_san: 1, so_hieu_san: 'S01', ten_san: 'Sân 1', ten_loai: 'Cầu lông', mon: 'BADMINTON', hang: 'THUONG', trang_thai: 'FREE', gia_thap_diem: 40000, gia_cao_diem: 60000 }]],
  [/^GET \/grid/, { ngay: D, now: { d: D, t: '10:12' }, courts: [court(1), court(2, { busy: [{ tu: '18:00', den: '19:00', st: 'booked' }] }), court(3, { maint: [{ tu: '05:00', den: '24:00' }] })] }],
  [/^GET \/pos\/grid/, { ngay: D, now: { d: D, t: '10:12' }, courts: [court(1), court(2, { busy: [{ tu: '18:00', den: '19:00', st: 'booked', ma_don: 1, so_don: 'MN1', ten_khach: 'Lan An' }] })] }],
  [/^GET \/products/, [{ ma_san_pham: 1, ten_san_pham: 'Thuê vợt', loai_san_pham: 'THUE_DO', don_vi_tinh: 'cây', don_gia: 20000, kha_dung: 10 }]],
  [/^POST \/auth\/login/, { token: 't', user: { id: 1, ten_dang_nhap: 'quanly', ho_ten: 'Nguyễn Sơn', vai_tro: 'ADMIN', must: false } }],
  [/^GET \/pos\/shift/, null],
  [/^GET \/pos\/floor/, [{ ma_san: 1, so_hieu_san: 'S01', ten_san: 'Sân 1', ten_loai: 'x', mon: 'BADMINTON', hang: 'THUONG', st: 'PLAYING', so_don: 'MN1', ma_don: 1, ten_khach: 'Lan', pay: 'PARTIAL', den_luc: '20:00' }, { ma_san: 2, so_hieu_san: 'S02', ten_san: 'Sân 2', mon: 'PICKLEBALL', hang: 'VIP', st: 'FREE' }]],
  [/^GET \/pos\/dashboard/, { no_show: [{ ma_don: 2, so_don: 'MN2', ten_khach: 'A', sdt_khach: '09', bat_dau: '2026-11-05T09:00', phut_tre: 20 }], hoan_cho: { n: 1, tien: 5 }, sap_het_hang: [{ ten_san_pham: 'Nước', kha_dung: 2, don_vi_tinh: 'chai' }], hom_nay: { don_hom_nay: 3, thu_hom_nay: 500000 }, dang_choi_chua_tt: [{ ma_don: 1, so_don: 'MN1', ten_khach: 'Lan', con_phai_thu: 80000 }] }],
  [/^GET \/pos\/orders\/1$/, order],
  [/^GET \/pos\/orders\?/, [{ ma_don: 1, so_don: 'MN1', kenh_dat: 'POS', loai_don: 'DAT_SAN', ten_khach: 'Lan', sdt_khach: '09', trang_thai_don: 'CHECKED_IN', trang_thai_thanh_toan: 'PARTIAL', phai_thu: 1, con_phai_thu: 1, bat_dau: '2026-11-05T18:00', ngay_tao: '2026-11-05T10:00' }]],
  [/^GET \/pos\/products/, [{ ma_san_pham: 1, ten_san_pham: 'Nước suối', loai_san_pham: 'DO_UONG', don_vi_tinh: 'chai', don_gia: 8000, so_luong_ton: 50, kha_dung: 50 }, { ma_san_pham: 2, ten_san_pham: 'Thuê vợt', loai_san_pham: 'THUE_DO', don_vi_tinh: 'cây', don_gia: 20000, so_luong_ton: 5, kha_dung: 5 }]],
  [/^GET \/pos\/recurring/, [{ ma_dat_co_dinh: 1, ten_khach: 'A', sdt_khach: '09', ten_san: 'Sân 1', thu_trong_tuan: 2, tu: '19:00', den: '21:00', tu_ngay: D, den_ngay: null, trang_thai: 'ACTIVE' }]],
  [/^GET \/pos\/refunds/, [{ ma_hoan_tien: 1, ma_don: 1, so_don: 'MN1', ten_khach: 'A', so_tien: 50000, phuong_thuc: 'CASH', ly_do: 'Hủy', trang_thai: 'PENDING' }]],
  [/^GET \/admin\/stats/, { from: D, to: D, group: 'day', kpi: { doanh_thu: 1000000, hoan_tien: 0, doanh_thu_thuan: 1000000, so_don: 4, tien_san: 800000, tien_dich_vu: 200000, giam_gia: 0, gio_dat: 12, ty_le_lap_day: 8.5 }, doanh_thu: [{ k: D, doanh_thu: 1000000, so_gd: 4 }], lap_day: [{ k: D, ty_le: 8.5 }], lap_day_san: [{ san: 'S01', ty_le: 20 }], phuong_thuc: [{ phuong_thuc: 'CASH', doanh_thu: 1, so_gd: 1 }], nhan_vien: [{ ten: 'Lan', doanh_thu: 1, so_gd: 1 }], trang_thai_don: [{ st: 'COMPLETED', n: 3 }], gio_cao_diem: [{ gio: 18, gio_dat: 4 }], top_dich_vu: [{ ten: 'Nước', sl: 3, tien: 24000 }] }],
  [/^GET \/admin\/lookups/, { loai: [{ id: 1, ten: 'Cầu lông thường', mon: 'BADMINTON' }], san: [{ id: 1, ten: 'Sân 1', trang_thai: 'ACTIVE' }], sanpham: [{ id: 1, ten: 'Nước' }] }],
  [/^GET \/admin\/courts/, [{ ma_san: 1, so_hieu_san: 'S01', ten_san: 'Sân 1', ma_loai: 1, ten_loai: 'Cầu lông thường', trang_thai: 'ACTIVE', gio_mo_cua: '05:00', gio_dong_cua: '23:00', mo_ta: null, anh_dai_dien: null, thu_tu: 1 }]],
  [/^GET \/admin\/court-types/, [{ ma_loai: 1, ten_loai: 'Cầu lông thường', mon: 'BADMINTON', hang: 'THUONG', mo_ta: null }]],
  [/^GET \/admin\/pricing/, [{ ma_bang_gia: 1, ma_loai: 1, ten_loai: 'Cầu lông thường', ma_san: null, ten_san: null, loai_khung_gio: 'PEAK', loai_ngay: 'CUOI_TUAN', gio_bat_dau: '17:00', gio_ket_thuc: '23:00', gia_moi_gio: 70000, ap_dung_tu_ngay: D, ap_dung_den_ngay: null }]],
  [/^GET \/admin\/holidays/, [{ ngay: D, ten: 'Lễ' }]],
  [/^GET \/admin\/maintenance\/conflicts/, []],
  [/^GET \/admin\/maintenance/, [{ ma_bao_tri: 1, ma_san: 1, ten_san: 'Sân 1', bat_dau: D + 'T08:00', ket_thuc: D + 'T12:00', ly_do: 'Sửa lưới', don_xung_dot: 0 }]],
  [/^GET \/admin\/products/, [{ ma_san_pham: 1, ten_san_pham: 'Nước', loai_san_pham: 'DO_UONG', don_vi_tinh: 'chai', don_gia: 8000, so_luong_ton: 3, muc_canh_bao_ton: 5, dang_kinh_doanh: true, kha_dung: 3 }]],
  [/^GET \/admin\/promos/, [{ ma_khuyen_mai: 1, ma_code: 'ONLINE10', ten: 'x', loai_giam: 'PERCENT', gia_tri: 10, giam_toi_da: 50000, don_toi_thieu: 0, ap_dung_kenh: 'ONLINE', tu_ngay: D, den_ngay: null, so_luot_toi_da: null, so_luot_da_dung: 2, dang_hoat_dong: true }]],
  [/^GET \/admin\/staff/, [{ ma_nguoi_dung: 1, ten_dang_nhap: 'quanly', ho_ten: 'Sơn', email: null, so_dien_thoai: null, vai_tro: 'ADMIN', dang_hoat_dong: true, bat_buoc_doi_mat_khau: false, dang_bi_khoa: 0, dang_nhap_cuoi: null }]],
  [/^GET \/admin\/customers/, [{ sdt: '09', ten: 'A', email: 'a@b.c', so_don: 3, don_hop_le: 2, so_no_show: 1, so_huy: 0, tong_chi_tieu: 1, gan_nhat: D }]],
  [/^GET \/admin\/audit/, [{ ma_nhat_ky: 1, hanh_dong: 'SUA', doi_tuong: 'SanDau', ma_doi_tuong: '1', gia_tri_cu: '{"a":1}', gia_tri_moi: '{"a":2}', ho_ten: 'Sơn', ngay: D + 'T10:00:00' }]],
  [/^GET \/admin\/settings/, [{ khoa: 'THOI_GIAN_GIU_CHO_PHUT', gia_tri: '10', mo_ta: 'x' }]],
  [/^GET \/admin\/shifts/, []],
];
const hits = [];
async function fakeFetch(url, opt = {}) {
  const key = `${opt.method || 'GET'} ${String(url).replace(/^\/api/, '')}`;
  hits.push(key);
  const hit = R.find(([re]) => re.test(key));
  if (!hit) return { ok: false, status: 404, headers: { get: () => 'application/json' }, json: async () => ({ message: 'no mock for ' + key }) };
  return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => JSON.parse(JSON.stringify(hit[1])) };
}
(async () => {
  const dom = new JSDOM(fs.readFileSync(path + 'index.html', 'utf8').replace(/<script src="[^"]+"><\/script>/g, '').replace(/<link[^>]+>/g, ''), { url: 'http://localhost/', pretendToBeVisual: true, runScripts: 'outside-only' });
  const w = dom.window;
  w.fetch = fakeFetch; w.matchMedia = () => ({ matches: false }); w.print = () => {}; w.scrollTo = () => {};
  w.addEventListener('error', (e) => errors.push('window error: ' + e.message));
  w.console.error = (...a) => errors.push('console.error: ' + a.join(' '));
  for (const f of ['core', 'customer', 'staff', 'admin']) w.eval(fs.readFileSync(path + `js/${f}.js`, 'utf8'));
  w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const M9 = w.M9, $ = (s) => w.document.querySelector(s);
  const ok = (cond, msg) => { console.log((cond ? '  ✓ ' : '  ✗ ') + msg); if (!cond) errors.push('FAILED: ' + msg); };
  await sleep(150);
  ok($('#view .hero'), 'trang chủ hiển thị hero');
  ok(w.document.querySelectorAll('#home-grid .tile').length === 1, 'trang chủ có ô sân');
  M9.go('book'); await sleep(150);
  ok(w.document.querySelectorAll('.mx tbody tr').length === 3, 'ma trận có 3 hàng sân');
  ok($('.mx-c.maint') && $('.mx-c.booked') && $('.mx-c.free'), 'ma trận có đủ ô trống / đã đặt / bảo trì');
  for (const h of ['18', '19']) $(`button.mx-c.free[data-c="1"][data-h="${h}"]`).click();
  ok($('#mx-sum').textContent.includes('2 giờ') && $('#mx-sum').textContent.includes('120.000'), 'chọn 2 ô 18h-20h → tạm tính 120.000đ');
  $('[data-act="mx-next"]').click(); await sleep(150);
  ok($('#co-form') && $('#co-sum').textContent.includes('120.000'), 'mở form đặt sân với tổng đúng');
  M9.closeModal();
  M9.go('lookup'); await sleep(100);
  ok($('#lk1'), 'trang tra cứu hiển thị bước nhập SĐT/email');
  M9.ACT.login(); await sleep(50);
  ok($('form input[name="username"]'), 'mở popup đăng nhập');
  $('input[name="username"]').value = 'quanly'; $('input[name="password"]').value = 'x';
  $('.dialog form').dispatchEvent(new w.Event('submit', { cancelable: true })); await sleep(200);
  ok(M9.user && M9.user.vai_tro === 'ADMIN', 'đăng nhập admin thành công');
  for (const r of ['a-dash', 's-floor', 's-book', 's-orders', 's-sell', 's-recurring', 's-refunds', 's-shift', 'a-courts', 'a-pricing', 'a-maint', 'a-products', 'a-promos', 'a-staff', 'a-customers', 'a-audit', 'a-settings']) {
    M9.go(r); await sleep(200);
    const bad = $('#view .card .txt-bad:not(td .txt-bad)') && $('#view .card b.txt-bad');
    ok(!bad && $('#view').children.length && !$('#view .loading'), `trang ${r} hiển thị`);
    if (bad) errors.push(r + ': ' + bad.parentElement.textContent.slice(0, 200));
  }
  M9.go('a-dash'); await sleep(200);
  ok($('#d-body svg .bar') && $('#d-body .kpi'), 'dashboard có biểu đồ và KPI');
  M9.go('s-floor'); await sleep(200);
  $('.tile[data-state="playing"]').click(); await sleep(200);
  ok($('.dialog [data-act="od-checkout"]') && $('.dialog [data-act="od-pay"]') && $('.dialog [data-act="od-return"]'), 'modal đơn có nút trả sân, thu tiền, trả đồ thuê');
  $('[data-act="od-pay"]').click(); await sleep(100);
  ok(w.document.querySelectorAll('.overlay').length === 2 && $('input[name="so_tien"]'), 'mở form thu tiền chồng trên modal đơn');
  M9.closeModal(); M9.closeModal();
  M9.go('a-courts'); await sleep(200);
  $('[data-act="cr-edit"]').click(); await sleep(100);
  ok($('input[name="ten_san"]').value === 'Sân 1', 'form sửa sân điền sẵn dữ liệu');
  M9.closeModal();
  console.log('\nAPI đã gọi:', new Set(hits).size, 'endpoint khác nhau');
  console.log(errors.length ? '\nLỖI:\n' + errors.join('\n') : '\nKhông có lỗi runtime.');
  w.close(); process.exit(errors.length ? 1 : 0);
})();
