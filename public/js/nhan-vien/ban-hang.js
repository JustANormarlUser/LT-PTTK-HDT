/* ===========================================================================
   js/nhan-vien/ban-hang.js - BÁN HÀNG LẺ (nước, cầu lông, khăn... không cần đặt sân)
   Giỏ hàng lưu ở trình duyệt. Bấm thanh toán: server tạo đơn, thu tiền, trừ kho, rồi ta in hóa đơn.
   =========================================================================== */
let dsHangBan = [];
const gioHang = new Map(); // ma_san_pham -> số lượng

const timHang = (id) => dsHangBan.find((p) => p.ma_san_pham === Number(id));
const tongGioHang = () => [...gioHang].reduce((tong, [id, sl]) => tong + sl * timHang(id).don_gia, 0);

function veGioHang() {
  const dong = [...gioHang].map(([id, sl]) => {
    const p = timHang(id);
    return { ma_san_pham: id, ten_san_pham: p.ten_san_pham, don_gia: p.don_gia, so_luong: sl, thanh_tien: sl * p.don_gia };
  });
  doDanhSach(document.getElementById('bh-gio'), dong, 'mau-dong-gio');
  datChu('#bh-tong', dinhDangTien(tongGioHang()));

  const tienMat = document.getElementById('bh-phuong-thuc').value === 'CASH';
  document.getElementById('bh-khach-dua').hidden = !tienMat;
  const khachDua = document.getElementById('bh-khach-dua').value;
  const thoi = Number(khachDua) - tongGioHang();
  datChu('#bh-tien-thoi', tienMat && khachDua !== '' && gioHang.size > 0 && thoi >= 0 ? `Tiền thối: ${dinhDangTien(thoi)}` : '');
}

async function taiHangBan() {
  const dsDichVu = await apiGet('/quay/dich-vu');
  // Đồ cho thuê gắn vào đơn đặt sân, không bán lẻ ở đây
  dsHangBan = dsDichVu.filter((p) => p.loai_san_pham !== 'THUE_DO' && p.kha_dung > 0);
  doDanhSach(document.getElementById('bh-san-pham'), dsHangBan, 'mau-san-pham-ban');
  for (const id of [...gioHang.keys()]) if (!timHang(id)) gioHang.delete(id);
  veGioHang();
}

TRANG['ban-hang'] = { tai: taiHangBan };

HANH_DONG['bh-them'] = (nut) => {
  const id = Number(nut.dataset.id);
  const soLuong = (gioHang.get(id) || 0) + 1;
  if (soLuong > timHang(id).kha_dung) return hienThongBao('Vượt quá số lượng còn trong kho', 'warn');
  gioHang.set(id, soLuong);
  veGioHang();
};
HANH_DONG['bh-bot'] = (nut) => {
  const id = Number(nut.dataset.id);
  const soLuong = (gioHang.get(id) || 0) - 1;
  if (soLuong <= 0) gioHang.delete(id);
  else gioHang.set(id, soLuong);
  veGioHang();
};
HANH_DONG['bh-xoa-gio'] = () => { gioHang.clear(); veGioHang(); };
KHI_DOI['bh-tinh-tien-thoi'] = veGioHang;
KHI_GO['bh-tinh-tien-thoi'] = veGioHang;

HANH_DONG['bh-thanh-toan'] = (nut) => {
  if (gioHang.size === 0) return hienThongBao('Giỏ hàng trống', 'warn');
  chayVoiNut(nut, async () => {
    const phuongThuc = document.getElementById('bh-phuong-thuc').value;
    const khachDua = Number(document.getElementById('bh-khach-dua').value);
    const don = await apiPost('/quay/ban-hang', {
      hang: [...gioHang].map(([id, sl]) => ({ ma_san_pham: id, so_luong: sl })),
      ten_khach: document.getElementById('bh-ten-khach').value,
      phuong_thuc: phuongThuc,
      tien_khach_dua: phuongThuc === 'CASH' && khachDua ? khachDua : undefined,
    });
    hienThongBao(`Đã bán ${dinhDangTien(don.tong_tien)}`);
    gioHang.clear();
    document.getElementById('bh-khach-dua').value = '';
    document.getElementById('bh-ten-khach').value = '';
    await taiHangBan();
    inHoaDon(don);
  });
};
