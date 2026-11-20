/* ===========================================================================
   js/quan-ly/bang-gia.js - QUẢN LÝ BẢNG GIÁ THEO GIỜ (cao điểm / thấp điểm) CỦA TỪNG LOẠI SÂN
   Server từ chối nếu hai dòng giá của cùng một loại sân bị chồng giờ (module2-datsan.js).
   =========================================================================== */
const crudGia = khoiTaoCrud({
  ten: 'gia', danhTu: 'dòng giá', duongDan: '/quan-ly/bang-gia', khoa: 'ma_bang_gia', choXoa: true,
  than: '#gia-than', mau: 'mau-dong-gia', hopThoai: 'hop-gia', form: '#gia-form', tieuDe: '#gia-tieu-de',
  hienThi: (d) => ({
    nhan_khung: d.khung_gio === 'PEAK' ? 'Giờ cao điểm' : 'Giờ thường',
    gio: `${d.gio_bat_dau}–${d.gio_ket_thuc}`,
  }),
});

TRANG['bang-gia'] = {
  tai: async () => {
    napOLoaiSan('gia-chon-loai', await apiGet('/quan-ly/loai-san'));
    await crudGia.tai();
  },
};
