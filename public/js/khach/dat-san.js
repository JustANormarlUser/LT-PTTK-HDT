/* ===========================================================================
   js/khach/dat-san.js - ĐẶT SÂN: chọn giờ trên lưới -> nhập thông tin -> giữ chỗ

   Phần lưới nằm ở js/chung/ma-tran.js. Khi khách bấm "Tiếp tục", hàm moHopThongTinDat()
   mở hộp thoại nhập thông tin. Bấm "Giữ chỗ & thanh toán" sẽ gọi POST /api/dat-san:
   server tạo đơn HOLDING (giữ sân tạm), trả về mã QR để chuyển sang hộp thoại thanh toán.
   =========================================================================== */
let luaChonDat = null; // kết quả khách vừa chọn trên lưới: { khoang, moTa, tongTien, ngay }

TRANG['dat-san'] = {
  tai: async () => MaTran.khoiTao({ cheDoQuay: false, khiTiepTuc: moHopThongTinDat }),
};

// Công thức giống hệt server (services/datSan.js: tinhTienCoc) để hiện số tiền cọc cho khách xem trước
function tinhTienCocHienThi(tongTien) {
  const tiLe = CAU_HINH_WEB.ti_le_coc;
  if (!tiLe || tiLe >= 100) return tongTien;
  return Math.min(tongTien, Math.max(2000, Math.ceil((tongTien * tiLe) / 100)));
}

function layDichVuDaChon() {
  return [...document.querySelectorAll('#dat-ds-dich-vu input')]
    .map((o) => ({ ma_san_pham: Number(o.dataset.id), so_luong: Number(o.value) || 0, gia: Number(o.dataset.gia) }))
    .filter((x) => x.so_luong > 0);
}

function tinhTienDat() {
  const dichVu = layDichVuDaChon();
  const tienDichVu = dichVu.reduce((tong, x) => tong + x.so_luong * x.gia, 0);
  const tong = luaChonDat.tongTien + tienDichVu;
  const coc = tinhTienCocHienThi(tong);

  datChu('#dat-tien-san', dinhDangTien(luaChonDat.tongTien));
  datChu('#dat-tien-dich-vu', dinhDangTien(tienDichVu));
  datChu('#dat-tong', dinhDangTien(tong));
  datChu('#dat-tien-coc', dinhDangTien(coc));
  hienAn('#dat-dong-dich-vu', tienDichVu > 0);
  hienAn('#dat-dong-coc', coc < tong);
}
KHI_DOI['dat-tinh-tien'] = tinhTienDat;

async function moHopThongTinDat(luaChon) {
  luaChonDat = luaChon;
  const dsDichVu = await apiGet('/dich-vu');
  const form = document.querySelector('[data-form="dat-san"]');

  dienForm(form, null);
  hienLoiForm(form, '');
  datChu('#dat-mo-ta', luaChon.moTa.map((m) => `${m}  (${dinhDangNgay(luaChon.ngay)})`).join('\n'));
  doDanhSach(document.getElementById('dat-ds-dich-vu'), dsDichVu, 'mau-dich-vu-chon', (dong, dv) => {
    const o = dong.querySelector('input');
    o.max = Math.min(dv.kha_dung, 20);
    o.dataset.gia = dv.don_gia;
    o.value = 0;
  });
  hienAn('#dat-khung-dich-vu', dsDichVu.length > 0);

  const c = CAU_HINH_WEB;
  datChu('#dat-chinh-sach',
    `Sân được giữ ${c.phut_giu_cho} phút để bạn thanh toán.` +
    `${c.ti_le_coc && c.ti_le_coc < 100 ? ` Bạn chỉ cần đặt cọc ${c.ti_le_coc}%, phần còn lại thanh toán tại quầy.` : ''}`);
  tinhTienDat();
  moHopThoai('hop-thong-tin-dat');
}

FORM['dat-san'] = async (form) => {
  const v = docForm(form);
  const ketQua = await guiForm(form, () => apiPost('/dat-san', {
    khach: { ten: v.ten, sdt: v.sdt, email: v.email },
    khoang: luaChonDat.khoang,
    dich_vu: layDichVuDaChon().map((x) => ({ ma_san_pham: x.ma_san_pham, so_luong: x.so_luong })),
  }));
  if (ketQua) {
    dongHopThoai('hop-thong-tin-dat');
    MaTran.boChon();
    moHopThanhToan(ketQua);
  }
  // Dù thành công hay lỗi (ví dụ sân vừa bị người khác đặt) đều tải lại lưới để thấy tình trạng mới
  MaTran.taiLai().catch(() => {});
};
