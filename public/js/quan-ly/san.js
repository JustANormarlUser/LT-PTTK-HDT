/* ===========================================================================
   js/quan-ly/san.js - QUẢN LÝ SÂN VÀ LOẠI SÂN (thêm / sửa / xóa)
   Dùng bộ khoiTaoCrud() trong js/chung/crud.js. HTML (bảng, template, hộp thoại) nằm trong quan-ly.html.
   =========================================================================== */
const NHAN_MON = { BADMINTON: 'Cầu lông', PICKLEBALL: 'Pickleball' };
const NHAN_HANG = { THUONG: 'Thường', VIP: 'VIP' };

// Đổ danh sách loại sân vào ô chọn (dùng ở trang Sân và trang Bảng giá)
function napOLoaiSan(idO, dsLoai) {
  const o = document.getElementById(idO);
  const dangChon = o.value;
  o.replaceChildren(...dsLoai.map((l) => new Option(`${l.ten_loai} (${NHAN_MON[l.mon]})`, l.ma_loai)));
  if (dangChon) o.value = dangChon;
}

const crudLoaiSan = khoiTaoCrud({
  ten: 'loai-san', danhTu: 'loại sân', duongDan: '/quan-ly/loai-san', khoa: 'ma_loai', choXoa: true,
  than: '#loai-than', mau: 'mau-dong-loai', hopThoai: 'hop-loai-san', form: '#loai-form', tieuDe: '#loai-tieu-de',
  hienThi: (d) => ({ nhan_mon: NHAN_MON[d.mon], nhan_hang: NHAN_HANG[d.hang] }),
  sauKhiTai: (ds) => {
    napOLoaiSan('san-chon-loai', ds);
    napOLoaiSan('gia-chon-loai', ds);
  },
});

const crudSan = khoiTaoCrud({
  ten: 'san', danhTu: 'sân', duongDan: '/quan-ly/san', khoa: 'ma_san',
  than: '#san-than', mau: 'mau-dong-san', hopThoai: 'hop-san', form: '#san-form', tieuDe: '#san-tieu-de',
  hienThi: (d) => ({
    gio_mo: `${d.gio_mo_cua}–${d.gio_dong_cua}`,
    nhan_trang_thai: d.trang_thai === 'ACTIVE' ? 'Hoạt động' : 'Ngừng hoạt động',
  }),
});

TRANG['san'] = {
  tai: async () => {
    await crudLoaiSan.tai(); // tải loại sân trước để ô chọn loại trong form sân đã có dữ liệu
    await crudSan.tai();
  },
};
