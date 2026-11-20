/* ===========================================================================
   Chạy thử giao diện cả 3 trang HTML với API giả (không cần SQL Server). Chạy: npm run test:giao-dien
   Kiểm tra: HTML và JS nối đúng id, bấm nút / gửi form chạy đúng, không có lỗi JavaScript.
   =========================================================================== */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { taoFetch, NGAY } = require('./gia-lap-api');

const THU_MUC = path.join(__dirname, '..', 'public');
const loi = [];
let soKiemTra = 0;
const kiemTra = (dieuKien, ten) => {
  soKiemTra++;
  console.log((dieuKien ? '  ✓ ' : '  ✗ ') + ten);
  if (!dieuKien) loi.push('SAI: ' + ten);
};
const doi = (ms) => new Promise((r) => setTimeout(r, ms));

// Mở một trang HTML trong trình duyệt giả, nạp đúng các file script theo thứ tự trong HTML
async function moTrang(tenFile, { phien, hash, fetchGia } = {}) {
  const html = fs.readFileSync(path.join(THU_MUC, tenFile), 'utf8');
  const dom = new JSDOM(html.replace(/<script src="[^"]+"><\/script>/g, '').replace(/<link[^>]+>/g, ''), {
    url: `http://localhost/${tenFile}${hash || ''}`, pretendToBeVisual: true, runScripts: 'dangerously',
  });
  const w = dom.window;
  // jsdom chưa có <dialog>.showModal nên giả lập
  w.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  w.HTMLDialogElement.prototype.close = function () { if (this.hasAttribute('open')) { this.removeAttribute('open'); this.dispatchEvent(new w.Event('close')); } };
  w.fetch = fetchGia;
  w.print = () => {};
  w.addEventListener('error', (e) => loi.push(`${tenFile} lỗi JS: ${e.message}`));
  if (phien) w.sessionStorage.setItem('mini9_phien', JSON.stringify(phien));

  for (const m of html.matchAll(/<script src="([^"]+)"><\/script>/g)) {
    const the = w.document.createElement('script');
    the.textContent = fs.readFileSync(path.join(THU_MUC, m[1]), 'utf8') + `\n//# sourceURL=${m[1]}`;
    w.document.body.appendChild(the);
  }
  w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
  await doi(150);
  const $ = (s) => w.document.querySelector(s);
  const $$ = (s) => [...w.document.querySelectorAll(s)];
  const bam = (s) => { const el = typeof s === 'string' ? $(s) : s; if (!el) throw new Error('Không thấy phần tử ' + s); el.click(); };
  const gui = (s) => { const f = $(s); if (!f) throw new Error('Không thấy form ' + s); f.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); };
  const hienThi = (s) => { const el = $(s); return !!el && !el.hidden && !el.closest('[hidden]'); };
  return { w, $, $$, bam, gui, hienThi };
}

const dsTest = [];
const them = (ten, ham) => dsTest.push([ten, ham]);

/* ------------------------------ TRANG KHÁCH ------------------------------ */
them('index.html (khách)', async () => {
  const fetchGia = taoFetch();
  const t = await moTrang('index.html', { fetchGia });
  kiemTra(t.$$('#gt-danh-sach-san .tile').length === 2, 'trang chủ hiện 2 ô sân');
  kiemTra(t.$('#gt-chinh-sach').textContent.includes('100%'), 'chính sách hủy lấy từ cấu hình');

  t.bam('.nav[data-trang="dat-san"]'); await doi(200);
  kiemTra(t.$$('#mt-than tr').length === 2 && t.$$('#mt-dau th').length > 5, 'lưới có 2 hàng sân và các cột giờ');
  kiemTra(t.$('.mx-c.booked') && t.$('.mx-c.free'), 'lưới có ô trống và ô đã đặt');
  t.bam('button.mx-c.free[data-san="1"][data-gio="18"]');
  t.bam('button.mx-c.free[data-san="1"][data-gio="19"]');
  kiemTra(t.hienThi('#mt-tong-ket') && t.$('#mt-so-gio').textContent === '2 giờ', 'chọn 2 ô -> thanh tổng kết hiện "2 giờ"');
  kiemTra(t.$('#mt-tam-tinh').textContent.includes('120.000'), 'tạm tính 120.000đ (2 giờ cao điểm)');

  t.bam('[data-hanh-dong="mt-tiep-tuc"]'); await doi(200);
  kiemTra(t.$('#hop-thong-tin-dat').open, 'mở hộp thoại nhập thông tin');
  kiemTra(t.$('#dat-tong').textContent.includes('120.000') && t.hienThi('#dat-dong-coc') && t.$('#dat-tien-coc').textContent.includes('36.000'), 'hiện tổng 120.000đ và tiền cọc 30% = 36.000đ');
  kiemTra(t.$$('#dat-ds-dich-vu .svc').length === 3, 'danh sách dịch vụ kèm theo dựng từ template');
  const o = t.$('#dat-ds-dich-vu input[data-id="2"]'); o.value = 2; o.dispatchEvent(new t.w.Event('change', { bubbles: true }));
  kiemTra(t.$('#dat-tong').textContent.includes('136.000'), 'thêm 2 chai nước -> tổng 136.000đ');

  const f = t.$('[data-form="dat-san"]');
  f.elements.ten.value = 'Minh'; f.elements.sdt.value = '0912345678'; f.elements.email.value = 'm@x.com';
  t.gui('[data-form="dat-san"]'); await doi(250);
  const guiDi = fetchGia.nhatKy.find((x) => x.khoa === 'POST /dat-san');
  kiemTra(guiDi && guiDi.body.khoang[0].tu === '18:00' && guiDi.body.khoang[0].den === '20:00' && guiDi.body.dich_vu[0].so_luong === 2, 'gửi đúng khoảng giờ 18:00-20:00 và dịch vụ lên API');
  kiemTra(t.$('#hop-thanh-toan').open && t.$('#tt-so-tien').textContent.includes('36.000') && t.$('#tt-ghi-chu-coc').textContent.includes('Còn lại'), 'hiện màn QR với số tiền cọc và ghi chú còn lại');
  kiemTra(t.hienThi('#tt-nut-gia-lap'), 'chế độ demo có nút giả lập chuyển khoản');

  t.bam('#tt-nut-gia-lap'); await doi(250);
  kiemTra(t.$('#hop-ve').open && !t.$('#hop-thanh-toan').open, 'thanh toán xong -> chuyển sang vé điện tử');
  kiemTra(t.$('#hop-ve .tk-code').textContent.startsWith('MN') && t.hienThi('#hop-ve .tk-qr'), 'vé có mã đơn và QR check-in');
  t.bam('#hop-ve [data-hanh-dong="dong-hop-thoai"]');

  t.bam('.nav[data-trang="tra-cuu"]'); await doi(100);
  t.$('[data-form="tra-cuu"]').elements.lien_he.value = '0901234567';
  t.gui('[data-form="tra-cuu"]'); await doi(200);
  kiemTra(t.$$('#tc-danh-sach .the-don').length === 1, 'tra cứu bằng SĐT hiện 1 đơn');
  t.bam('#tc-danh-sach .the-don'); await doi(200);
  kiemTra(t.$('#hop-ve').open && t.hienThi('#ve-nut-huy'), 'bấm vào đơn mở vé và có nút hủy');

  t.bam('[data-hanh-dong="mo-dang-nhap"]');
  kiemTra(t.$('#hop-dang-nhap').open, 'mở hộp thoại đăng nhập');
});

/* ------------------------------ TRANG NHÂN VIÊN ------------------------------ */
const phienAdmin = { token: 'tok', nguoi_dung: { id: 1, ten_dang_nhap: 'quanly', ho_ten: 'Nguyễn Sơn', vai_tro: 'ADMIN' } };

them('nhan-vien.html (quầy)', async () => {
  const fetchGia = taoFetch();
  const t = await moTrang('nhan-vien.html', { phien: phienAdmin, fetchGia });
  kiemTra(t.$('#ten-nguoi-dung').textContent === 'Nguyễn Sơn', 'hiện tên người đăng nhập');
  kiemTra(t.hienThi('a[href="quan-ly.html"]'), 'quản lý thấy liên kết về trang quản lý');
  kiemTra(t.$$('#sd-luoi .tile').length === 3, 'sơ đồ sân hiện 3 ô');
  kiemTra(t.$('#sd-luoi .tile[data-state="playing"]') && t.$('#sd-luoi .tile[data-state="free"]') && t.$('#sd-luoi .tile[data-state="maint"]'), 'ô sân có đủ màu đang chơi / trống / ngừng hoạt động');

  t.bam('#sd-luoi .tile[data-state="playing"]'); await doi(250);
  kiemTra(t.$('#hop-chi-tiet-don').open && t.$('#hop-chi-tiet-don h3').textContent.startsWith('MN'), 'bấm sân đang chơi mở chi tiết đơn');
  kiemTra(t.hienThi('[data-hanh-dong="ct-thu-tien"]') && t.hienThi('[data-hanh-dong="ct-hoan-thanh"]') && !t.hienThi('[data-hanh-dong="ct-check-in"]'), 'nút theo trạng thái: có Thu tiền, Hoàn thành; không có Check-in');
  kiemTra(t.$$('#ct-ds-dich-vu tr').length === 1 && t.hienThi('[data-hanh-dong="ct-tra-do"]'), 'dịch vụ thuê vợt có nút "Khách trả"');
  kiemTra(t.$('#ct-chon-dich-vu').options.length === 4, 'danh sách chọn dịch vụ có 3 sản phẩm');

  t.bam('[data-hanh-dong="ct-gia-han"][data-phut="30"]'); await doi(200);
  kiemTra(fetchGia.nhatKy.some((x) => x.khoa === 'POST /quay/don/1/gia-han' && x.body.phut === 30), 'gia hạn gửi đúng 30 phút');

  t.bam('[data-hanh-dong="ct-thu-tien"]'); await doi(50);
  const f = t.$('[data-form="thu-tien"]');
  kiemTra(t.$('#hop-thu-tien').open && Number(f.elements.so_tien.value) === 120000, 'mở hộp thoại thu tiền với số còn lại 120.000đ');
  f.elements.tien_khach_dua.value = 150000; f.elements.tien_khach_dua.dispatchEvent(new t.w.Event('input', { bubbles: true }));
  kiemTra(t.$('#thu-tien-thoi').textContent.includes('30.000'), 'tính tiền thối 30.000đ');
  t.gui('[data-form="thu-tien"]'); await doi(250);
  const thu = fetchGia.nhatKy.find((x) => x.khoa === 'POST /quay/don/1/thu-tien');
  kiemTra(thu && thu.body.phuong_thuc === 'CASH' && thu.body.so_tien === 120000 && thu.body.tien_khach_dua === 150000, 'gửi đúng thu tiền mặt lên API');
  kiemTra(!t.$('#hop-thu-tien').open && t.$('#hop-chi-tiet-don .total-price').textContent === '0đ', 'thu xong: đóng hộp thoại, còn phải thu 0đ');
  t.bam('#hop-chi-tiet-don [data-hanh-dong="ct-in-hoa-don"]');
  kiemTra(t.$('#vung-in .receipt') && t.$$('#hd-ds-dong .rc-line').length === 2, 'in hóa đơn điền 2 dòng (lịch + dịch vụ)');
  t.bam('#hop-chi-tiet-don [data-hanh-dong="dong-hop-thoai"]'); await doi(100);

  t.bam('#sd-luoi .tile[data-state="free"]'); await doi(250);
  kiemTra(t.$('#hop-nhan-san').open && t.$('#ns-ten-san').textContent === 'Sân 2', 'bấm sân trống mở hộp thoại nhận sân');
  t.gui('[data-form="nhan-san"]'); await doi(250);
  const nhan = fetchGia.nhatKy.find((x) => x.khoa === 'POST /quay/don');
  kiemTra(nhan && nhan.body.khoang[0].tu === '10:00' && nhan.body.khoang[0].den === '11:00' && nhan.body.check_in === true, 'nhận sân gửi khung 10:00-11:00 (mốc 30 phút gần nhất) và check-in');
  t.bam('#hop-chi-tiet-don [data-hanh-dong="dong-hop-thoai"]');

  t.bam('.nav[data-trang="dat-tai-quay"]'); await doi(250);
  kiemTra(t.$$('#mt-than tr').length === 2 && t.$('#mt-than button.mx-c.booked'), 'đặt tại quầy: lưới có ô đã đặt bấm được (hiện tên khách)');
  t.bam('button.mx-c.free[data-san="1"][data-gio="12"]');
  t.bam('[data-hanh-dong="mt-tiep-tuc"]'); await doi(100);
  t.$('[data-form="tao-don-quay"]').elements.ten.value = 'Hoa';
  t.gui('[data-form="tao-don-quay"]'); await doi(250);
  const quay = fetchGia.nhatKy.filter((x) => x.khoa === 'POST /quay/don').pop();
  kiemTra(quay.body.khach.ten === 'Hoa' && quay.body.khoang[0].tu === '12:00', 'tạo đơn tại quầy gửi đúng khách và giờ');
  t.bam('#hop-chi-tiet-don [data-hanh-dong="dong-hop-thoai"]');

  t.bam('.nav[data-trang="don-dat"]'); await doi(250);
  kiemTra(t.$$('#don-than tr.clickable').length === 1, 'danh sách đơn hiện 1 dòng');

  t.bam('.nav[data-trang="ban-hang"]'); await doi(250);
  kiemTra(t.$$('#bh-san-pham .prod').length === 2, 'bán hàng chỉ liệt kê đồ bán (không có đồ thuê)');
  t.bam('#bh-san-pham .prod[data-id="2"]'); t.bam('#bh-san-pham .prod[data-id="2"]');
  kiemTra(t.$('#bh-tong').textContent === '16.000đ', 'thêm 2 chai nước -> 16.000đ');
  t.bam('[data-hanh-dong="bh-thanh-toan"]'); await doi(300);
  const ban = fetchGia.nhatKy.find((x) => x.khoa === 'POST /quay/ban-hang');
  kiemTra(ban && ban.body.hang[0].so_luong === 2 && ban.body.phuong_thuc === 'CASH', 'bán hàng gửi đúng giỏ hàng');
  kiemTra(t.$('#bh-tong').textContent === '0đ', 'bán xong giỏ hàng được làm trống');

  t.bam('.nav[data-trang="hoan-tien"]'); await doi(250);
  kiemTra(t.$$('#ht-than tr').length === 1 && t.hienThi('[data-hanh-dong="ht-xac-nhan"]'), 'danh sách hoàn tiền có nút "Đã hoàn tiền"');
  t.bam('[data-hanh-dong="ht-xac-nhan"]'); await doi(50);
  t.bam('#xn-dong-y'); await doi(250);
  kiemTra(fetchGia.nhatKy.some((x) => x.khoa === 'POST /quay/hoan-tien/7/xac-nhan'), 'xác nhận đã hoàn tiền gọi đúng API');
});

them('nhan-vien.html (chưa đăng nhập bị chuyển đi)', async () => {
  const t = await moTrang('nhan-vien.html', { fetchGia: taoFetch() });
  kiemTra(t.w.location.href.includes('index.html#dang-nhap') || t.$$('#sd-luoi .tile').length === 0, 'chưa có phiên thì không tải dữ liệu quầy');
});

/* ------------------------------ TRANG QUẢN LÝ ------------------------------ */
them('quan-ly.html (quản lý)', async () => {
  const fetchGia = taoFetch();
  const t = await moTrang('quan-ly.html', { phien: phienAdmin, fetchGia });
  kiemTra(t.$('#tk-doanh-thu').textContent === '1.000.000đ' && t.$('#tk-thuan').textContent === '950.000đ', 'thống kê: doanh thu và doanh thu thuần');
  kiemTra(t.$$('#tk-bd-doanh-thu svg .bar').length === 1 && t.$('#tk-bd-lap-day svg polyline') && t.$$('#tk-bd-gio svg .bar').length === 2, 'có biểu đồ cột doanh thu, đường lấp đầy, cột giờ cao điểm');
  kiemTra(t.$$('#tk-bd-phuong-thuc .hb').length === 2, 'có thanh ngang theo phương thức');
  t.bam('[data-hanh-dong="tk-nhanh"][data-so-ngay="7"]'); await doi(200);
  kiemTra(fetchGia.nhatKy.some((x) => x.khoa.includes('thong-ke') && x.khoa.includes('nhom=ngay')), 'bấm "7 ngày" gọi lại API thống kê');

  t.bam('.nav[data-trang="san"]'); await doi(300);
  kiemTra(t.$$('#san-than tr').length === 1 && t.$$('#loai-than tr').length === 2, 'trang sân: 1 sân, 2 loại sân');
  kiemTra(t.$('#san-than td:nth-child(4)').textContent === '05:00–23:00', 'giờ mở cửa ghép đúng');
  kiemTra(t.$('#san-chon-loai').options.length === 2, 'ô chọn loại sân trong form có 2 lựa chọn');
  t.bam('[data-hanh-dong="san-sua"]'); await doi(50);
  const fs = t.$('#san-form');
  kiemTra(t.$('#hop-san').open && fs.elements.ten_san.value === 'Sân 1' && fs.elements.gio_mo_cua.value === '05:00' && fs.elements.ma_loai.value === '1', 'form sửa sân điền sẵn dữ liệu');
  fs.elements.ten_san.value = 'Sân 1A';
  t.gui('[data-form="san"]'); await doi(250);
  const sua = fetchGia.nhatKy.find((x) => x.khoa === 'POST /quan-ly/san' || x.khoa === 'PUT /quan-ly/san/1');
  kiemTra(sua && sua.khoa === 'PUT /quan-ly/san/1' && sua.body.ten_san === 'Sân 1A', 'lưu sửa gọi PUT /quan-ly/san/1 với tên mới');
  kiemTra(!t.$('#hop-san').open, 'lưu xong đóng hộp thoại');
  t.bam('[data-hanh-dong="san-them"]'); await doi(50);
  kiemTra(t.$('#san-form').elements.ten_san.value === '' && t.$('#san-tieu-de').textContent.startsWith('Thêm'), 'bấm thêm: form trống, tiêu đề "Thêm sân"');
  t.bam('#hop-san [data-hanh-dong="dong-hop-thoai"]');
  t.bam('[data-hanh-dong="loai-san-xoa"][data-id="2"]'); await doi(50);
  t.bam('#xn-dong-y'); await doi(250);
  kiemTra(fetchGia.nhatKy.some((x) => x.khoa === 'DELETE /quan-ly/loai-san/2'), 'xóa loại sân hỏi xác nhận rồi gọi DELETE');

  t.bam('.nav[data-trang="bang-gia"]'); await doi(300);
  kiemTra(t.$('#gia-than tr td:nth-child(4)').textContent === '60.000đ' && t.$('#gia-than tr td:nth-child(3)').textContent === '17:00–23:00', 'bảng giá hiện đúng giờ và giá');

  t.bam('.nav[data-trang="san-pham"]'); await doi(300);
  kiemTra(t.$('#sp-than tr td:nth-child(3)').textContent === '8.000đ/chai' && t.$('#sp-than tr td:nth-child(5)').textContent === 'Có', 'sản phẩm hiện giá/đơn vị và trạng thái kinh doanh');
  t.bam('[data-hanh-dong="san-pham-sua"]'); await doi(50);
  kiemTra(t.$('#san-pham-form').elements.dang_kinh_doanh.checked === true && t.$('#san-pham-form').elements.so_luong_ton.value === '50', 'form sản phẩm điền sẵn tồn kho và ô "đang kinh doanh"');
  t.bam('#hop-san-pham [data-hanh-dong="dong-hop-thoai"]');

  t.bam('.nav[data-trang="nhan-vien"]'); await doi(300);
  kiemTra(t.$$('#nv-than tr').length === 2 && t.$('#nv-than tr:nth-child(2) td:nth-child(5)').textContent === 'Đã khóa', 'danh sách nhân viên, tài khoản bị khóa hiện "Đã khóa"');
  t.bam('[data-hanh-dong="nhan-vien-them"]'); await doi(50);
  const fn = t.$('#nhan-vien-form');
  kiemTra(fn.elements.ten_dang_nhap.disabled === false, 'thêm mới cho nhập tên đăng nhập');
  fn.elements.ten_dang_nhap.value = 'nv.moi'; fn.elements.ho_ten.value = 'Nhân viên mới';
  t.gui('[data-form="nhan-vien"]'); await doi(300);
  kiemTra(t.$('#hop-mat-khau-tam').open && t.$('#mk-mat-khau').textContent === 'Tam12345AB', 'cấp tài khoản xong hiện mật khẩu tạm');
  t.bam('#hop-mat-khau-tam [data-hanh-dong="dong-hop-thoai"]');
  t.bam('[data-hanh-dong="nhan-vien-sua"][data-id="1"]'); await doi(50);
  kiemTra(t.$('#nhan-vien-form').elements.ten_dang_nhap.disabled === true, 'sửa tài khoản: khóa ô tên đăng nhập');
  t.bam('#hop-nhan-vien [data-hanh-dong="dong-hop-thoai"]');
  t.bam('[data-hanh-dong="nhan-vien-dat-lai-mk"][data-id="2"]'); await doi(50);
  t.bam('#xn-dong-y'); await doi(300);
  kiemTra(t.$('#hop-mat-khau-tam').open && t.$('#mk-mat-khau').textContent === 'abc123DEF4', 'đặt lại mật khẩu hiện mật khẩu tạm mới');
  t.bam('#hop-mat-khau-tam [data-hanh-dong="dong-hop-thoai"]');

  t.bam('.nav[data-trang="khach-hang"]'); await doi(300);
  kiemTra(t.$('#kh-than tr td:nth-child(3)').textContent === '2 / 3', 'khách hàng: đơn hợp lệ / tổng');
  t.bam('.nav[data-trang="nhat-ky"]'); await doi(300);
  kiemTra(t.$$('#nk-than tr').length === 1 && t.$('#nk-than tr td:nth-child(2)').textContent === 'Sơn', 'nhật ký thao tác hiện 1 dòng');
});

them('quan-ly.html (nhân viên bị chặn)', async () => {
  const fetchGia = taoFetch({ vaiTro: 'STAFF' });
  const t = await moTrang('quan-ly.html', { phien: { token: 't', nguoi_dung: { vai_tro: 'STAFF' } }, fetchGia });
  kiemTra(!fetchGia.nhatKy.some((x) => x.khoa.includes('/quan-ly/')), 'tài khoản nhân viên không gọi API quản lý nào');
  kiemTra(t.$('#thong-bao').textContent.includes('không có quyền'), 'hiện thông báo không có quyền');
});

const chonTest = process.argv[2];
(async () => {
  for (const [ten, ham] of dsTest) {
    if (chonTest && !ten.includes(chonTest)) continue;
    console.log('\n' + ten);
    try { await ham(); } catch (e) { loi.push(`${ten}: ${e.stack || e.message}`); console.log('  ✗ gặp lỗi: ' + e.message); }
  }
  console.log(`\n${soKiemTra} kiểm tra.`);
  console.log(loi.length ? '\nLỖI:\n' + loi.join('\n') : 'Không có lỗi.');
  process.exit(loi.length ? 1 : 0);
})();
