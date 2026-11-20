/* ===========================================================================
   js/quan-ly/thong-ke.js - DASHBOARD DOANH THU THEO NGÀY / THÁNG VÀ TỶ LỆ LẤP ĐẦY
   Dữ liệu từ API GET /api/quan-ly/thong-ke (xem module4-pos-thongke.js, hàm tinhThongKe).
   =========================================================================== */
const sachDoiSo = (n) => Number(n || 0).toLocaleString('vi-VN');

function thamSoThongKe() {
  const tu = document.getElementById('tk-tu').value;
  const den = document.getElementById('tk-den').value;
  const nhom = document.getElementById('tk-nhom').value;
  return `tu=${tu}&den=${den}&nhom=${nhom}`;
}

async function taiThongKe() {
  if (!document.getElementById('tk-tu').value) {
    document.getElementById('tk-den').value = homNay();
    document.getElementById('tk-tu').value = congNgay(homNay(), -29);
  }
  const tk = await apiGet('/quan-ly/thong-ke?' + thamSoThongKe());
  const q = tk.tong_quan;

  datChu('#tk-doanh-thu', dinhDangTien(q.doanh_thu));
  datChu('#tk-hoan-tien', dinhDangTien(q.hoan_tien));
  datChu('#tk-thuan', dinhDangTien(q.doanh_thu_thuan));
  datChu('#tk-lap-day', `${q.ty_le_lap_day}%`);
  datChu('#tk-so-gio', `${Math.round(q.gio_dat)} giờ được đặt`);
  datChu('#tk-so-don', sachDoiSo(q.so_don));

  veBieuDoCot(document.getElementById('tk-bd-doanh-thu'), tk.doanh_thu.map((x) => ({ nhan: nhanMocThoiGian(x.moc), gia_tri: x.gia_tri })), dinhDangTien);
  veBieuDoDuong(document.getElementById('tk-bd-lap-day'), tk.lap_day.map((x) => ({ nhan: nhanMocThoiGian(x.moc), gia_tri: x.gia_tri })));
  veBieuDoCot(document.getElementById('tk-bd-gio'), tk.gio_cao_diem.map((x) => ({ nhan: `${x.gio}h`, gia_tri: x.so_gio_dat })), (v) => `${v} giờ`);
  veThanhNgang(document.getElementById('tk-bd-phuong-thuc'), tk.phuong_thuc.map((x) => ({ nhan: NHAN_PHUONG_THUC[x.phuong_thuc] || x.phuong_thuc, gia_tri: x.doanh_thu })), dinhDangTien);
}

TRANG['thong-ke'] = { tai: taiThongKe };

KHI_DOI['tk-tai'] = () => {
  if (document.getElementById('tk-tu').value && document.getElementById('tk-den').value) taiThongKe().catch(baoLoi);
};
HANH_DONG['tk-nhanh'] = (nut) => {
  document.getElementById('tk-den').value = homNay();
  document.getElementById('tk-tu').value = congNgay(homNay(), -(Number(nut.dataset.soNgay) - 1));
  taiThongKe().catch(baoLoi);
};
HANH_DONG['tk-xuat-csv'] = (nut) => chayVoiNut(nut, () => taiTep(
  '/quan-ly/thong-ke/xuat-csv?' + thamSoThongKe(),
  `doanh-thu_${document.getElementById('tk-tu').value}_${document.getElementById('tk-den').value}.csv`));
