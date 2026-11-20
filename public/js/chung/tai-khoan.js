/* ===========================================================================
   js/chung/tai-khoan.js - ĐĂNG XUẤT VÀ ĐỔI MẬT KHẨU (dùng ở trang nhân viên và quản lý)
   =========================================================================== */
HANH_DONG['dang-xuat'] = () => {
  xoaPhien();
  location.href = 'index.html';
};

HANH_DONG['mo-doi-mat-khau'] = () => {
  dienForm(document.getElementById('doi-mat-khau-form'), null);
  hienLoiForm(document.getElementById('doi-mat-khau-form'), '');
  moHopThoai('hop-doi-mat-khau');
};

FORM['doi-mat-khau'] = async (form) => {
  const v = docForm(form);
  const xong = await guiForm(form, async () => {
    if (v.mat_khau_moi !== v.nhap_lai) throw new Error('Mật khẩu nhập lại không khớp');
    await apiPost('/tai-khoan/doi-mat-khau', { mat_khau_cu: v.mat_khau_cu, mat_khau_moi: v.mat_khau_moi });
    return true;
  });
  if (xong) {
    dongHopThoai('hop-doi-mat-khau');
    hienThongBao('Đã đổi mật khẩu');
  }
};
