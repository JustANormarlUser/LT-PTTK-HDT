/* ===========================================================================
   js/quan-ly/nhan-vien.js - QUẢN LÝ TÀI KHOẢN NHÂN VIÊN (chỉ quản lý được cấp tài khoản)
   Cấp mới / đặt lại mật khẩu: server tạo mật khẩu tạm ngẫu nhiên và chỉ trả về MỘT LẦN.
   =========================================================================== */
function hienMatKhauTam(tenDangNhap, matKhau) {
  datChu('#mk-ten', tenDangNhap);
  datChu('#mk-mat-khau', matKhau);
  moHopThoai('hop-mat-khau-tam');
}

const crudNhanVien = khoiTaoCrud({
  ten: 'nhan-vien', danhTu: 'tài khoản', duongDan: '/quan-ly/nhan-vien', khoa: 'ma_nguoi_dung',
  than: '#nv-than', mau: 'mau-dong-nhan-vien', hopThoai: 'hop-nhan-vien', form: '#nhan-vien-form', tieuDe: '#nv-tieu-de',
  hienThi: (d) => ({
    nhan_vai_tro: d.vai_tro === 'ADMIN' ? 'Quản lý' : 'Nhân viên',
    nhan_trang_thai: d.dang_hoat_dong ? 'Hoạt động' : 'Đã khóa',
  }),
  // Tên đăng nhập chỉ nhập khi tạo mới, không cho đổi khi sửa
  khiMoForm: (form, dong) => { form.elements.ten_dang_nhap.disabled = !!dong; },
  sauKhiLuu: (ketQua, laSua) => { if (!laSua) hienMatKhauTam(ketQua.ten_dang_nhap, ketQua.mat_khau_tam); },
});

TRANG['nhan-vien'] = { tai: crudNhanVien.tai };

HANH_DONG['nhan-vien-dat-lai-mk'] = async (nut) => {
  const nv = crudNhanVien.layDanhSach().find((d) => String(d.ma_nguoi_dung) === nut.dataset.id);
  if (!(await hoiXacNhan(`Đặt lại mật khẩu cho "${nv.ten_dang_nhap}"? Mật khẩu cũ sẽ không dùng được nữa.`, { nhanDongY: 'Đặt lại' }))) return;
  chayVoiNut(nut, async () => {
    const ketQua = await apiPost(`/quan-ly/nhan-vien/${nv.ma_nguoi_dung}/dat-lai-mat-khau`);
    hienMatKhauTam(nv.ten_dang_nhap, ketQua.mat_khau_tam);
  });
};
