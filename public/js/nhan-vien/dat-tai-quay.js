/* ===========================================================================
   js/nhan-vien/dat-tai-quay.js - ĐẶT SÂN TẠI QUẦY (khách gọi điện hoặc đến đặt trước)
   Dùng lại lưới sân x giờ (js/chung/ma-tran.js) ở chế độ quầy: ô đã đặt hiện tên khách, bấm để mở đơn.
   Đơn tạo tại quầy có trạng thái "Đã xác nhận" ngay, thu tiền sau.
   =========================================================================== */
let luaChonQuay = null;

TRANG['dat-tai-quay'] = {
  tai: async () => MaTran.khoiTao({ cheDoQuay: true, khiTiepTuc: moHopTaoDonQuay, khiMoDon: (maDon) => moChiTietDon(maDon).catch(baoLoi) }),
};

function moHopTaoDonQuay(luaChon) {
  luaChonQuay = luaChon;
  const form = document.querySelector('[data-form="tao-don-quay"]');
  dienForm(form, null);
  hienLoiForm(form, '');
  datChu('#tq-mo-ta', luaChon.moTa.map((m) => `${m}  (${dinhDangNgay(luaChon.ngay)})`).join('\n') + `\nTạm tính: ${dinhDangTien(luaChon.tongTien)}`);
  hienAn('#tq-khung-check-in', luaChon.ngay === homNay());
  moHopThoai('hop-tao-don-quay');
}

FORM['tao-don-quay'] = async (form) => {
  const v = docForm(form);
  const don = await guiForm(form, () => apiPost('/quay/don', {
    khach: { ten: v.ten, sdt: v.sdt, email: v.email },
    khoang: luaChonQuay.khoang,
    ghi_chu: v.ghi_chu,
    check_in: v.check_in && luaChonQuay.ngay === homNay(),
  }));
  if (don) {
    dongHopThoai('hop-tao-don-quay');
    MaTran.boChon();
    hienThongBao(`Đã tạo đơn ${don.so_don}`);
    moChiTietDon(don.ma_don).catch(baoLoi);
  }
  MaTran.taiLai().catch(() => {});
};
