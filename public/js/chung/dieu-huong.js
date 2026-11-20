/* ===========================================================================
   js/chung/dieu-huong.js - CHUYỂN TRANG TRONG MỘT FILE HTML, KIỂM TRA ĐĂNG NHẬP, GIAO DIỆN SÁNG/TỐI

   Mỗi file HTML gồm nhiều <section class="trang" id="trang-xxx">. Chỉ một section hiện ra mỗi lúc.
   Mỗi trang đăng ký phần tải dữ liệu của mình:  TRANG['xxx'] = { tai: async () => { ... } };
   Địa chỉ dạng  nhan-vien.html#don-dat  mở thẳng trang "don-dat".
   =========================================================================== */
const TRANG = {};
let trangMacDinh = '';
let dongHoLap = [];

// Đặt một việc lặp lại theo chu kỳ, tự dừng khi chuyển sang trang khác
function datDongHoLap(ham, mili) {
  dongHoLap.push(setInterval(() => ham().catch(() => {}), mili));
}

async function hienTrang(ten) {
  dongHoLap.forEach(clearInterval);
  dongHoLap = [];
  document.body.classList.remove('menu-mo');
  if (!document.getElementById('trang-' + ten)) ten = trangMacDinh;

  document.querySelectorAll('.trang').forEach((t) => { t.hidden = t.id !== 'trang-' + ten; });
  document.querySelectorAll('.nav').forEach((n) => {
    if (n.dataset.trang === ten) {
      n.setAttribute('aria-current', 'page');
      const tieuDe = document.getElementById('tieu-de-trang');
      if (tieuDe) tieuDe.textContent = n.textContent.trim();
    } else {
      n.removeAttribute('aria-current');
    }
  });
  if (TRANG[ten] && TRANG[ten].tai) {
    try {
      await TRANG[ten].tai();
    } catch (loi) {
      baoLoi(loi);
    }
  }
}

// Tải lại dữ liệu của trang đang xem (dùng sau khi đóng hộp thoại có thay đổi)
const lamMoiTrangHienTai = () => hienTrang(location.hash.slice(1) || trangMacDinh);

HANH_DONG['chuyen-trang'] = (nut) => {
  if (location.hash === '#' + nut.dataset.trang) hienTrang(nut.dataset.trang);
  else location.hash = '#' + nut.dataset.trang;
};
HANH_DONG['mo-menu'] = () => document.body.classList.toggle('menu-mo');
HANH_DONG['doi-giao-dien'] = () => datGiaoDien(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');

function datGiaoDien(kieu) {
  document.documentElement.dataset.theme = kieu;
  try {
    localStorage.setItem('mini9_giao_dien', kieu);
  } catch (loi) {
    // bỏ qua nếu trình duyệt chặn lưu
  }
}

/* Khởi động một trang HTML.
     cacVaiTro: danh sách vai trò được vào trang này (bỏ qua với trang khách).
     trang:     tên trang mở mặc định. */
async function khoiDongTrang({ cacVaiTro, trang }) {
  trangMacDinh = trang;
  let kieu = null;
  try {
    kieu = localStorage.getItem('mini9_giao_dien');
  } catch (loi) {
    kieu = null;
  }
  datGiaoDien(kieu || 'dark');

  if (cacVaiTro) {
    // Kiểm tra ở SERVER xem token còn hợp lệ và đúng vai trò không (ẩn menu thôi thì chưa đủ an toàn)
    if (!layPhien()) return veTrangDangNhap();
    let nguoiDung;
    try {
      nguoiDung = (await apiGet('/tai-khoan/toi')).nguoi_dung;
    } catch (loi) {
      xoaPhien();
      return veTrangDangNhap();
    }
    if (!cacVaiTro.includes(nguoiDung.vai_tro)) {
      hienThongBao('Tài khoản của bạn không có quyền vào trang này', 'bad');
      return setTimeout(() => { location.href = nguoiDung.vai_tro === 'ADMIN' ? 'quan-ly.html' : 'nhan-vien.html'; }, 1200);
    }
    datChu('#ten-nguoi-dung', nguoiDung.ho_ten);
    datChu('#vai-tro-nguoi-dung', nguoiDung.vai_tro === 'ADMIN' ? 'Quản lý' : 'Nhân viên');
    document.querySelectorAll('[data-chi-admin]').forEach((o) => { o.hidden = nguoiDung.vai_tro !== 'ADMIN'; });
  }

  window.addEventListener('hashchange', () => hienTrang(location.hash.slice(1)));
  await hienTrang(location.hash.slice(1) || trang);
}
