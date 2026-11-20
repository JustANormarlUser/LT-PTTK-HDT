/* ===========================================================================
   js/nhan-vien/chi-tiet-don.js - HỘP THOẠI CHI TIẾT ĐƠN (nơi nhân viên làm hầu hết thao tác)

   Mỗi nút trong hộp thoại gọi một API của module 4 (/api/quay/don/:id/...). API trả về đơn
   đã cập nhật, ta vẽ lại hộp thoại từ dữ liệu đó. Nút nào hiện hay ẩn phụ thuộc trạng thái đơn
   (các cờ co_the_... tính trong hienChiTiet, HTML dùng data-hien-neu để ẩn / hiện).
   =========================================================================== */
let donDangXem = null;
let dichVuCoThe = [];

async function moChiTietDon(maDon) {
  const [don, dsDichVu] = await Promise.all([apiGet(`/quay/don/${maDon}`), apiGet('/quay/dich-vu')]);
  dichVuCoThe = dsDichVu;
  hienChiTiet(don);
  moHopThoai('hop-chi-tiet-don');
}

function hienChiTiet(don) {
  donDangXem = don;
  const hop = document.getElementById('hop-chi-tiet-don');
  const dangHoatDong = ['CONFIRMED', 'CHECKED_IN'].includes(don.trang_thai_don);
  const laDatSan = don.loai_don === 'DAT_SAN';

  const dongTien = [];
  don.thanh_toan.filter((p) => p.trang_thai === 'SUCCESS').forEach((p) => dongTien.push(`Đã thu ${dinhDangTien(p.so_tien)} (${NHAN_PHUONG_THUC[p.phuong_thuc]})`));
  don.hoan_tien.forEach((h) => dongTien.push(`Hoàn ${dinhDangTien(h.so_tien)} (${h.trang_thai === 'DONE' ? 'đã hoàn' : 'chờ hoàn'})`));

  dienDuLieu(hop, {
    ...don,
      thong_tin_khach: `${don.kenh_dat === 'ONLINE' ? 'Đặt online' : 'Đặt tại quầy'} · Khách: ${don.ten_khach || 'Khách lẻ'} ${don.sdt_khach || ''} ${don.email_khach || ''}` +
          `${don.ma_khach_day_du ? ' · Mã KH: ' + don.ma_khach_day_du : ''}` +
          `${don.gio_vao ? ' · vào ' + don.gio_vao.slice(11, 16) : ''}${don.gio_ra ? ' · ra ' + don.gio_ra.slice(11, 16) : ''}${don.ly_do_huy ? ' · lý do hủy: ' + don.ly_do_huy : ''}`,
    co_lich: don.lich.length > 0,
    co_lich_huy: don.lich_da_huy.length > 0,
    mo_ta_lich_huy: moTaCacKhung(don.lich_da_huy).replace(/\n/g, '; '),
    co_the_sua_dich_vu: dangHoatDong,
    co_the_check_in: don.trang_thai_don === 'CONFIRMED' && laDatSan,
    co_the_thu_tien: dangHoatDong && Number(don.con_phai_thu) > 0,
    co_the_gia_han: dangHoatDong && laDatSan,
    co_the_hoan_thanh: don.trang_thai_don === 'CHECKED_IN',
    co_the_huy: ['HOLDING', 'CONFIRMED'].includes(don.trang_thai_don),
    tom_tat_tien: dongTien.join('\n'),
  });

  doDanhSach(document.getElementById('ct-ds-lich'), don.lich.map((l) => ({ ...l, mo_ta: moTaKhung(l) })), 'mau-dong-lich');
  doDanhSach(document.getElementById('ct-ds-dich-vu'), don.dich_vu.map((d) => {
    const laDoThue = d.loai_san_pham === 'THUE_DO';
    return {
      ...d,
      la_do_thue: laDoThue,
      so_luong_hien_thi: laDoThue ? `${d.so_luong} (đã trả ${d.so_luong_da_tra})` : d.so_luong,
      co_the_tra: dangHoatDong && laDoThue && d.so_luong_da_tra < d.so_luong,
      co_the_xoa: ['HOLDING', 'CONFIRMED', 'CHECKED_IN'].includes(don.trang_thai_don),
    };
  }), 'mau-dong-dich-vu');

  const chon = document.getElementById('ct-chon-dich-vu');
  chon.replaceChildren(new Option('+ Chọn dịch vụ cần thêm…', ''));
  dichVuCoThe.filter((p) => p.kha_dung > 0)
    .forEach((p) => chon.appendChild(new Option(`${p.ten_san_pham} – ${dinhDangTien(p.don_gia)} (còn ${p.kha_dung})`, p.ma_san_pham)));
}

// Gọi một thao tác trên đơn đang xem rồi vẽ lại hộp thoại
function thaoTacTrenDon(nut, duongDan, duLieu, thongBao) {
  return chayVoiNut(nut, async () => {
    const don = await apiPost(`/quay/don/${donDangXem.ma_don}${duongDan}`, duLieu);
    hienChiTiet(don);
    if (thongBao) hienThongBao(thongBao);
    return don;
  });
}

HANH_DONG['ct-check-in'] = (nut) => thaoTacTrenDon(nut, '/check-in', {}, 'Đã check-in, bắt đầu tính giờ');
HANH_DONG['ct-gia-han'] = (nut) => thaoTacTrenDon(nut, '/gia-han', { phut: Number(nut.dataset.phut) }, 'Đã gia hạn thêm giờ');

HANH_DONG['ct-hoan-thanh'] = async (nut) => {
  if (!(await hoiXacNhan('Khách đã chơi xong và trả sân? Đơn phải được thanh toán đủ mới hoàn thành được.', { nhanDongY: 'Hoàn thành' }))) return;
  thaoTacTrenDon(nut, '/hoan-thanh', {}, 'Đã hoàn thành đơn, sân đã trống');
};

HANH_DONG['ct-them-dich-vu'] = (nut) => {
  const maSanPham = Number(document.getElementById('ct-chon-dich-vu').value);
  if (!maSanPham) return hienThongBao('Hãy chọn dịch vụ cần thêm', 'warn');
  thaoTacTrenDon(nut, '/dich-vu', { ma_san_pham: maSanPham, so_luong: Number(document.getElementById('ct-so-luong').value) || 1 }, 'Đã thêm dịch vụ')
    .then(async () => { dichVuCoThe = await apiGet('/quay/dich-vu'); hienChiTiet(donDangXem); });
};

HANH_DONG['ct-tra-do'] = (nut) => thaoTacTrenDon(nut, `/dich-vu/${nut.dataset.id}/tra`, {}, 'Đã nhận lại đồ thuê');

HANH_DONG['ct-xoa-dich-vu'] = async (nut) => {
  if (!(await hoiXacNhan('Xóa dịch vụ này khỏi đơn? Hàng đã bán sẽ được trả lại kho.', { nguyHiem: true, nhanDongY: 'Xóa' }))) return;
  chayVoiNut(nut, async () => {
    hienChiTiet(await apiXoa(`/quay/don/${donDangXem.ma_don}/dich-vu/${nut.dataset.id}`));
    dichVuCoThe = await apiGet('/quay/dich-vu');
    hienChiTiet(donDangXem);
  });
};

HANH_DONG['ct-in-hoa-don'] = () => inHoaDon(donDangXem);

/* ---------- Thu tiền ---------- */
function tinhTienThoi() {
  const form = document.querySelector('[data-form="thu-tien"]');
  const tienMat = form.elements.phuong_thuc.value === 'CASH';
  document.getElementById('thu-khung-khach-dua').hidden = !tienMat;
  const thoi = Number(form.elements.tien_khach_dua.value) - Number(form.elements.so_tien.value);
  datChu('#thu-tien-thoi', tienMat && thoi >= 0 && form.elements.tien_khach_dua.value !== '' ? `Tiền thối: ${dinhDangTien(thoi)}` : '');
}
KHI_DOI['thu-tinh-tien-thoi'] = tinhTienThoi;
KHI_GO['thu-tinh-tien-thoi'] = tinhTienThoi;

HANH_DONG['ct-thu-tien'] = () => {
  const form = document.querySelector('[data-form="thu-tien"]');
  const conLai = Number(donDangXem.con_phai_thu);
  dienForm(form, { phuong_thuc: 'CASH', so_tien: conLai, tien_khach_dua: conLai });
  form.elements.so_tien.max = conLai;
  hienLoiForm(form, '');
  datChu('#thu-ghi-chu', `Đơn ${donDangXem.so_don} còn phải thu ${dinhDangTien(conLai)}. Có thể thu một phần (ví dụ khách đặt cọc thêm).`);
  tinhTienThoi();
  moHopThoai('hop-thu-tien');
};

FORM['thu-tien'] = async (form) => {
  const v = docForm(form);
  const don = await guiForm(form, () => apiPost(`/quay/don/${donDangXem.ma_don}/thu-tien`, {
    phuong_thuc: v.phuong_thuc, so_tien: v.so_tien, tien_khach_dua: v.phuong_thuc === 'CASH' ? v.tien_khach_dua : undefined,
  }));
  if (!don) return;
  dongHopThoai('hop-thu-tien');
  hienChiTiet(don);
  hienThongBao(Number(don.con_phai_thu) <= 0 ? 'Đã thanh toán đủ. Bấm "In hóa đơn" nếu khách cần.' : 'Đã ghi nhận thanh toán');
};

/* ---------- Hủy đơn ---------- */
HANH_DONG['ct-huy'] = () => {
  const form = document.querySelector('[data-form="huy-don"]');
  const chinhSach = donDangXem.chinh_sach_huy;
  dienForm(form, null);
  hienLoiForm(form, '');
  const daThu = Number(donDangXem.da_thanh_toan);
  datChu('#huy-chinh-sach', daThu > 0
    ? `Đơn đã thu ${dinhDangTien(daThu)}. Theo chính sách sẽ tạo yêu cầu hoàn ${chinhSach ? chinhSach.hoan_phan_tram : 0}% (${dinhDangTien(Math.floor((daThu * (chinhSach ? chinhSach.hoan_phan_tram : 0)) / 100))}) ở mục Hoàn tiền.`
    : 'Đơn chưa thu tiền nên không có khoản hoàn.');
  moHopThoai('hop-huy-don');
};

FORM['huy-don'] = async (form) => {
  const v = docForm(form);
  const ketQua = await guiForm(form, () => apiPost(`/quay/don/${donDangXem.ma_don}/huy`, { ly_do: v.ly_do }));
  if (!ketQua) return;
  dongHopThoai('hop-huy-don');
  hienChiTiet(ketQua.don);
  hienThongBao(`Đã hủy đơn${ketQua.so_tien_hoan ? `, tạo yêu cầu hoàn ${dinhDangTien(ketQua.so_tien_hoan)} (xem mục Hoàn tiền)` : ''}`);
};
