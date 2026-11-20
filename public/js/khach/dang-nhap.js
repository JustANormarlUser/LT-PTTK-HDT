/* ===========================================================================
   js/khach/dang-nhap.js - ĐĂNG NHẬP CỦA NHÂN VIÊN / QUẢN LÝ
   Đăng nhập xong được chuyển sang nhan-vien.html hoặc quan-ly.html tùy vai trò.
   =========================================================================== */
HANH_DONG['mo-dang-nhap'] = () => {
  const form = document.querySelector('[data-form="dang-nhap"]');
  dienForm(form, null);
  hienLoiForm(form, '');
  moHopThoai('hop-dang-nhap');
};

FORM['dang-nhap'] = async (form) => {
  const v = docForm(form);
  const ketQua = await guiForm(form, () => apiPost('/tai-khoan/dang-nhap', { ten_dang_nhap: v.ten_dang_nhap, mat_khau: v.mat_khau }));
  if (!ketQua) return;
  luuPhien(ketQua.token, ketQua.nguoi_dung);
  location.href = ketQua.nguoi_dung.vai_tro === 'ADMIN' ? 'quan-ly.html' : 'nhan-vien.html';
};
