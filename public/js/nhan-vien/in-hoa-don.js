/* ===========================================================================
   js/nhan-vien/in-hoa-don.js - IN HÓA ĐƠN 80mm
   Khung hóa đơn nằm sẵn trong nhan-vien.html (thẻ #vung-in). Hàm này điền dữ liệu rồi gọi lệnh in.
   Khi in, CSS (components.css, phần @media print) ẩn toàn bộ giao diện, chỉ để lại hóa đơn.
   =========================================================================== */
function inHoaDon(don) {
  const dongHang = [
    ...don.lich.map((l) => ({ nhan: `${l.ten_san} ${l.tu}-${l.den} ${dinhDangNgay(l.ngay)}`, tien: l.thanh_tien })),
    ...don.dich_vu.map((d) => ({ nhan: `${d.ten_san_pham} x${d.so_luong}`, tien: d.thanh_tien })),
  ];
  const daThu = don.thanh_toan
    .filter((p) => p.trang_thai === 'SUCCESS')
    .map((p) => ({ nhan: NHAN_PHUONG_THUC[p.phuong_thuc] || p.phuong_thuc, tien: p.so_tien }));

  dienDuLieu(document.getElementById('vung-in'), {
    ten_quan: CAU_HINH_WEB.ten_quan,
    dia_chi: CAU_HINH_WEB.dia_chi,
    sdt: CAU_HINH_WEB.sdt,
    so_hoa_don: don.hoa_don ? don.hoa_don.so_hoa_don : '(tạm tính)',
    so_don: don.so_don,
    ngay_in: new Date().toLocaleString('vi-VN'),
    ten_khach: don.ten_khach || 'Khách lẻ',
    tong_tien: don.tong_tien,
    con_phai_thu: Number(don.con_phai_thu),
  });
  doDanhSach(document.getElementById('hd-ds-dong'), dongHang, 'mau-dong-hoa-don');
  doDanhSach(document.getElementById('hd-ds-thanh-toan'), daThu, 'mau-dong-hoa-don');

  document.body.classList.add('in-hoa-don');
  window.print();
  document.body.classList.remove('in-hoa-don');
}
