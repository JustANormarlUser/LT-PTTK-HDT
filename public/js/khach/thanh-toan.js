/* ===========================================================================
   js/khach/thanh-toan.js - HỘP THOẠI QUÉT QR VÀ CHỜ THANH TOÁN

   Trong lúc hộp thoại mở, cứ 3 giây hỏi server một lần (GET /api/thanh-toan/:soDon/trang-thai).
   Khi webhook của PayOS báo tiền đã về, server đổi đơn sang CONFIRMED -> ta chuyển sang vé điện tử.
   =========================================================================== */
let thanhToanDangMo = null; // { soDon, sdt, hanChot, dongHoDem, dongHoHoi }

function dungChoThanhToan() {
  if (!thanhToanDangMo) return;
  clearInterval(thanhToanDangMo.dongHoDem);
  clearInterval(thanhToanDangMo.dongHoHoi);
  thanhToanDangMo.daDung = true;
}

function moHopThanhToan({ don, thanh_toan: tt }) {
  dungChoThanhToan();
  const hop = document.getElementById('hop-thanh-toan');
  thanhToanDangMo = { soDon: don.so_don, sdt: don.sdt_khach, hanChot: Date.now() + CAU_HINH_WEB.phut_giu_cho * 60000, daDung: false };

  datChu('#tt-so-don', don.so_don);
  datChu('#tt-lich', moTaCacKhung(don.lich));
  datChu('#tt-so-tien', dinhDangTien(tt.so_tien));
  document.getElementById('tt-anh-qr').src = tt.anh_qr_url || tt.anh_qr_data;
  datChu('#tt-trang-thai', 'Đang chờ thanh toán…');

  const lienKet = document.getElementById('tt-lien-ket');
  lienKet.hidden = !tt.link;
  if (tt.link) lienKet.href = tt.link;
  document.getElementById('tt-nut-gia-lap').hidden = !tt.demo;

  const laCoc = tt.so_tien < don.tong_tien;
  hienAn('#tt-ghi-chu-coc', laCoc);
  if (laCoc) datChu('#tt-ghi-chu-coc', `Đây là tiền đặt cọc. Còn lại ${dinhDangTien(don.tong_tien - tt.so_tien)} thanh toán tại quầy.`);

  thanhToanDangMo.dongHoDem = setInterval(capNhatDemNguoc, 500);
  thanhToanDangMo.dongHoHoi = setInterval(() => hoiTrangThai().catch(() => {}), 3000);
  hop.onclose = dungChoThanhToan;
  moHopThoai('hop-thanh-toan');
  hoiTrangThai().catch(() => {});
}

function capNhatDemNguoc() {
  const giay = Math.max(0, Math.round((thanhToanDangMo.hanChot - Date.now()) / 1000));
  datChu('#tt-dem-nguoc', `${bu0(Math.floor(giay / 60))}:${bu0(giay % 60)}`);
}

async function hoiTrangThai() {
  const p = thanhToanDangMo;
  if (!p || p.daDung) return;
  const tt = await apiGet(`/thanh-toan/${p.soDon}/trang-thai`);
  if (tt.con_giay !== null && tt.con_giay !== undefined) p.hanChot = Date.now() + tt.con_giay * 1000;

  if (tt.trang_thai_don === 'CONFIRMED' || tt.trang_thai_don === 'CHECKED_IN') {
    dungChoThanhToan();
    dongHopThoai('hop-thanh-toan');
    const don = await apiGet(`/dat-san/${p.soDon}?sdt=${encodeURIComponent(p.sdt)}`);
    hienThongBao('Thanh toán thành công! Vé điện tử đã được gửi về email.');
    moVe(don, { sdt: p.sdt });
  } else if (['EXPIRED', 'CANCELLED'].includes(tt.trang_thai_don)) {
    dungChoThanhToan();
    dongHopThoai('hop-thanh-toan');
    hienThongBao('Đơn đã hết hạn giữ chỗ hoặc đã bị hủy. Nếu bạn đã chuyển khoản, quán sẽ hoàn tiền lại.', 'warn');
  }
}

// Chế độ DEMO: giả lập khách đã chuyển khoản
HANH_DONG['tt-gia-lap'] = (nut) => chayVoiNut(nut, async () => {
  await apiPost(`/thanh-toan/gia-lap/${thanhToanDangMo.soDon}`);
  await hoiTrangThai();
});

HANH_DONG['tt-huy'] = async () => {
  if (!(await hoiXacNhan('Hủy giữ chỗ và nhả sân này?', { nhanDongY: 'Hủy giữ chỗ', nhanKhong: 'Tiếp tục thanh toán', nguyHiem: true }))) return;
  chayVoiNut(null, async () => {
    const p = thanhToanDangMo;
    dungChoThanhToan();
    await apiPost(`/dat-san/${p.soDon}/huy`, { sdt: p.sdt, ly_do: 'Khách hủy giữ chỗ' });
    dongHopThoai('hop-thanh-toan');
    hienThongBao('Đã hủy giữ chỗ');
    MaTran.taiLai().catch(() => {});
  });
};
