/* ===========================================================================
   js/nhan-vien/hoan-tien.js - DANH SÁCH HOÀN TIỀN
   Hủy đơn đã thanh toán -> hệ thống tạo dòng "chờ hoàn". Nhân viên hoàn tiền cho khách (tiền mặt hoặc
   chuyển khoản) rồi bấm "Đã hoàn tiền". Trạng thái thanh toán của đơn tự chuyển thành "Đã hoàn tiền".
   =========================================================================== */
let locHoanTien = 'PENDING';

async function taiHoanTien() {
  const ds = await apiGet(`/quay/hoan-tien?trang_thai=${locHoanTien}`);
  const duLieu = ds.map((h) => ({
    ...h,
    nhan_phuong_thuc: NHAN_PHUONG_THUC[h.phuong_thuc] || h.phuong_thuc,
    nhan_trang_thai: h.trang_thai === 'DONE' ? `Đã hoàn ${dinhDangGioNgay(h.ngay_hoan)}` : 'Chờ hoàn',
    cho_xu_ly: h.trang_thai === 'PENDING',
  }));
  doDanhSach(document.getElementById('ht-than'), duLieu, 'mau-dong-hoan-tien');
}

TRANG['hoan-tien'] = { tai: taiHoanTien };

HANH_DONG['ht-loc'] = (nut) => {
  locHoanTien = nut.dataset.trangThai;
  document.querySelectorAll('[data-hanh-dong="ht-loc"]').forEach((c) => c.classList.toggle('on', c === nut));
  taiHoanTien().catch(baoLoi);
};

HANH_DONG['ht-xac-nhan'] = async (nut) => {
  if (!(await hoiXacNhan('Xác nhận bạn đã hoàn tiền cho khách?', { nhanDongY: 'Đã hoàn tiền' }))) return;
  chayVoiNut(nut, async () => {
    await apiPost(`/quay/hoan-tien/${nut.dataset.id}/xac-nhan`);
    hienThongBao('Đã ghi nhận hoàn tiền');
    await taiHoanTien();
  });
};
