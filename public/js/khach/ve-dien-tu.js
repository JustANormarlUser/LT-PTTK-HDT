/* ===========================================================================
   js/khach/ve-dien-tu.js - VÉ ĐIỆN TỬ (hộp thoại #hop-ve trong index.html)
   Dùng ở hai nơi: sau khi thanh toán xong, và khi khách tra cứu lịch sử đơn.
   =========================================================================== */
let veHienTai = null; // { don, nguCanh }  nguCanh: { sdt } hoặc { lienHe }, kèm khiDoi() để tải lại danh sách

function moVe(don, nguCanh) {
  veHienTai = { don, nguCanh: nguCanh || {} };
  const hop = document.getElementById('hop-ve');
  const conHieuLuc = ['CONFIRMED', 'CHECKED_IN'].includes(don.trang_thai_don);

  dienDuLieu(hop, {
    ...don,
    mo_ta_lich: moTaCacKhung(don.lich.length ? don.lich : don.lich_da_huy),
    co_dich_vu: don.dich_vu.length > 0,
    hien_con_lai: conHieuLuc && Number(don.con_phai_thu) > 0,
  });
  doDanhSach(document.getElementById('ve-ds-dich-vu'), don.dich_vu, 'mau-dong-dich-vu-ve');
  if (don.qr_check_in) document.getElementById('ve-qr').src = don.qr_check_in;
  document.getElementById('ve-nut-huy').hidden = !don.chinh_sach_huy;
  moHopThoai('hop-ve');
}

HANH_DONG['ve-in'] = () => window.print();

HANH_DONG['ve-huy'] = async () => {
  const { don, nguCanh } = veHienTai;
  const chinhSach = don.chinh_sach_huy;
  const soTienHoan = Math.floor((Number(don.da_thanh_toan) * chinhSach.hoan_phan_tram) / 100);
  const noiDung = Number(don.da_thanh_toan) > 0
    ? `Hủy đơn ${don.so_don}? Theo chính sách bạn được hoàn ${chinhSach.hoan_phan_tram}% số tiền đã trả (${dinhDangTien(soTienHoan)}). Quán sẽ chuyển lại tiền cho bạn sau khi xử lý.`
    : `Hủy đơn ${don.so_don}?`;
  if (!(await hoiXacNhan(noiDung, { tieuDe: 'Hủy đặt sân', nhanDongY: 'Hủy đơn', nhanKhong: 'Giữ lại', nguyHiem: true }))) return;

  chayVoiNut(null, async () => {
      const ketQua = nguCanh.maKhach
          ? await apiPost(`/tra-cuu/don/${don.so_don}/huy`, { ma_khach: nguCanh.maKhach })
      : await apiPost(`/dat-san/${don.so_don}/huy`, { sdt: don.sdt_khach });
    dongHopThoai('hop-ve');
    hienThongBao('Đã hủy đơn' + (ketQua.so_tien_hoan ? `, sẽ hoàn ${dinhDangTien(ketQua.so_tien_hoan)}` : ''));
    if (nguCanh.khiDoi) nguCanh.khiDoi();
  });
};
