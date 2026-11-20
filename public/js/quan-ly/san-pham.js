/* ===========================================================================
   js/quan-ly/san-pham.js - QUẢN LÝ SẢN PHẨM VÀ DỊCH VỤ (nước uống, thuê vợt / giày, hàng bán lẻ)
   =========================================================================== */
const crudSanPham = khoiTaoCrud({
  ten: 'san-pham', danhTu: 'sản phẩm', duongDan: '/quan-ly/san-pham', khoa: 'ma_san_pham',
  than: '#sp-than', mau: 'mau-dong-san-pham', hopThoai: 'hop-san-pham', form: '#san-pham-form', tieuDe: '#sp-tieu-de',
  hienThi: (d) => ({
    nhan_loai: NHAN_LOAI_SAN_PHAM[d.loai_san_pham],
    gia_hien_thi: `${dinhDangTien(d.don_gia)}/${d.don_vi_tinh}`,
    nhan_kinh_doanh: d.dang_kinh_doanh ? 'Có' : 'Không',
  }),
});

TRANG['san-pham'] = { tai: crudSanPham.tai };
