/* ===========================================================================
   js/nhan-vien/so-do-san.js - SƠ ĐỒ SÂN LÚC NÀY
   Mỗi sân là một ô, màu theo trạng thái. Tự cập nhật mỗi 15 giây.
     Sân trống  -> bấm để nhận khách vãng lai (hộp thoại #hop-nhan-san)
     Sân có khách -> bấm để mở chi tiết đơn
   =========================================================================== */
const MAU_O_SAN = {
  FREE: ['free', 'Còn trống'],
  BOOKED: ['booked', 'Đã đặt'],
  PLAYING: ['playing', 'Đang chơi'],
  INACTIVE: ['maint', 'Ngừng hoạt động'],
};
let thoiDiemNhanSan = null; // { ngay, gio } lấy từ server khi mở hộp thoại nhận sân

async function veSoDo() {
  const dsSan = await apiGet('/quay/so-do');
  const duLieu = dsSan.map((s) => ({
    ...s,
    so: s.so_hieu_san.replace(/^\D+/, '') || s.so_hieu_san,
    nhan_loai: s.mon === 'PICKLEBALL' ? 'Pickleball' : s.hang === 'VIP' ? 'VIP' : 'Cầu lông',
    nhan_trang_thai: MAU_O_SAN[s.trang_thai][1] + (s.ten_khach ? ' · ' + s.ten_khach : ''),
    mo_ta_phu: (s.den_luc ? 'đến ' + s.den_luc : '') + (s.so_don ? (s.trang_thai_thanh_toan === 'PAID' ? ' · đã thanh toán' : ' · chưa thanh toán đủ') : ''),
  }));
  doDanhSach(document.getElementById('sd-luoi'), duLieu, 'mau-o-so-do', (the, s) => {
    the.dataset.state = MAU_O_SAN[s.trang_thai][0];
    the.dataset.trangThai = s.trang_thai;
    the.dataset.san = s.ma_san;
    the.dataset.tenSan = s.ten_san;
    the.dataset.id = s.ma_don || '';
    if (s.hang === 'VIP') the.querySelector('.t-tag').classList.add('vip');
  });
}

TRANG['so-do-san'] = {
  tai: async () => {
    await veSoDo();
    datDongHoLap(veSoDo, 15000);
  },
};

HANH_DONG['sd-chon-san'] = (nut) => chayVoiNut(nut, async () => {
  if (nut.dataset.id) return moChiTietDon(nut.dataset.id);
  if (nut.dataset.trangThai === 'INACTIVE') return hienThongBao('Sân này đang ngừng hoạt động', 'warn');

  // Sân trống: nhận khách vãng lai, bắt đầu từ mốc 30 phút gần nhất (giờ lấy từ server)
  const luoi = await apiGet(`/quay/luoi?ngay=${homNay()}`);
  const phut = phutTuGio(luoi.bay_gio.gio);
  const gioBatDau = gioTuPhut(phut - (phut % 30));
  thoiDiemNhanSan = { ngay: luoi.bay_gio.ngay, gio: gioBatDau };

  const form = document.querySelector('[data-form="nhan-san"]');
  dienForm(form, { ma_san: nut.dataset.san, gio_bat_dau: gioBatDau, phut: 60, check_in: true });
  hienLoiForm(form, '');
  datChu('#ns-ten-san', nut.dataset.tenSan);
  datChu('#ns-gio-bat-dau', gioBatDau);
  moHopThoai('hop-nhan-san');
});

FORM['nhan-san'] = async (form) => {
  const v = docForm(form);
  const phut = Number(v.phut);
  const don = await guiForm(form, () => apiPost('/quay/don', {
    khach: { ten: v.ten, sdt: v.sdt },
    khoang: [{ ma_san: Number(v.ma_san), ngay: thoiDiemNhanSan.ngay, tu: thoiDiemNhanSan.gio, den: gioTuPhut(phutTuGio(thoiDiemNhanSan.gio) + phut) }],
    check_in: v.check_in,
  }));
  if (!don) return;
  dongHopThoai('hop-nhan-san');
  hienThongBao('Đã nhận sân');
  moChiTietDon(don.ma_don).catch(baoLoi);
  veSoDo().catch(() => {});
};

// Quét mã vạch / nhập mã đơn để mở nhanh
FORM['quet-ma'] = (form) => chayVoiNut(null, async () => {
  const ma = form.elements.ma.value.trim();
  if (!ma) return;
  const don = await apiGet(`/quay/don/ma/${encodeURIComponent(ma)}`);
  form.elements.ma.value = '';
  await moChiTietDon(don.ma_don);
});
