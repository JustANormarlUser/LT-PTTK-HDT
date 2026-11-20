/* ===========================================================================
   js/nhan-vien/don-dat.js - DANH SÁCH ĐƠN: tìm theo mã / tên / số điện thoại, lọc theo trạng thái và ngày
   =========================================================================== */
let hen = null;

async function taiDanhSachDon() {
  const thamSo = new URLSearchParams({
    q: document.getElementById('don-tim').value,
    trang_thai: document.getElementById('don-trang-thai').value,
    ngay: document.getElementById('don-ngay').value,
  });
  const dsDon = await apiGet('/quay/don?' + thamSo);
  const duLieu = dsDon.map((d) => ({
    ...d,
    nhan_kenh: (d.kenh_dat === 'ONLINE' ? 'Online' : 'Quầy') + (d.loai_don === 'BAN_DICH_VU' ? ' · bán lẻ' : ''),
    gio_choi: d.bat_dau && d.loai_don === 'DAT_SAN' ? dinhDangGioNgay(d.bat_dau) : '—',
  }));
  doDanhSach(document.getElementById('don-than'), duLieu, 'mau-dong-don');
}

TRANG['don-dat'] = { tai: taiDanhSachDon };

// Gõ phím thì đợi 300ms rồi mới tìm để không gọi server liên tục
const locDon = () => {
  clearTimeout(hen);
  hen = setTimeout(() => taiDanhSachDon().catch(baoLoi), 300);
};
KHI_GO['don-loc'] = locDon;
KHI_DOI['don-loc'] = locDon;

HANH_DONG['don-xoa-loc'] = () => {
  document.getElementById('don-tim').value = '';
  document.getElementById('don-trang-thai').value = '';
  document.getElementById('don-ngay').value = '';
  taiDanhSachDon().catch(baoLoi);
};
HANH_DONG['don-mo'] = (dong) => chayVoiNut(null, () => moChiTietDon(dong.dataset.id));
