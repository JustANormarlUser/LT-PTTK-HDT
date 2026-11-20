/* ===========================================================================
   js/quan-ly/khach-hang.js - DANH SÁCH KHÁCH HÀNG (tổng hợp từ các đơn đặt theo số điện thoại)
   =========================================================================== */
let henTimKhach = null;

async function taiKhachHang() {
  const ds = await apiGet('/quan-ly/khach-hang?q=' + encodeURIComponent(document.getElementById('kh-tim').value));
  doDanhSach(document.getElementById('kh-than'), ds.map((k) => ({
    ...k,
    don_hop_le_tren_tong: `${k.don_hop_le} / ${k.so_don}`,
    gan_nhat_hien_thi: dinhDangNgay(k.gan_nhat),
  })), 'mau-dong-khach');
}

TRANG['khach-hang'] = { tai: taiKhachHang };

KHI_GO['kh-tim'] = () => {
  clearTimeout(henTimKhach);
  henTimKhach = setTimeout(() => taiKhachHang().catch(baoLoi), 300);
};
