/* ===========================================================================
   js/chung/crud.js - BỘ "XEM / THÊM / SỬA / XÓA" DÙNG CHO CÁC TRANG QUẢN LÝ
   Mỗi trang quản lý (sân, giá, sản phẩm...) có sẵn trong HTML: một bảng + một mẫu dòng + một hộp thoại có form.
   File JS của trang chỉ cần khai báo tên các phần tử đó bằng khoiTaoCrud().

   Quy ước: nút trong dòng mẫu đặt data-hanh-dong="<ten>-sua" và "<ten>-xoa" (data-truong-id="<cột khóa>").
   Nút "Thêm" ở đầu trang đặt data-hanh-dong="<ten>-them".
   =========================================================================== */
function khoiTaoCrud(cfg) {
  // cfg: { ten, danhTu, duongDan, khoa, than, mau, hopThoai, form, tieuDe, choXoa, khiMoForm, chuyenGoi, hienThi, sauKhiTai, sauKhiLuu }
  let danhSach = [];
  let dangSua = null;
  const form = () => document.querySelector(cfg.form);

  async function tai() {
    danhSach = await apiGet(cfg.duongDan);
    // hienThi(dong) bổ sung các trường chỉ để hiển thị (nhãn, ghép chữ...) mà không làm đổi dữ liệu gốc dùng cho form sửa
    const duLieu = cfg.hienThi ? danhSach.map((d) => ({ ...d, ...cfg.hienThi(d) })) : danhSach;
    doDanhSach(document.querySelector(cfg.than), duLieu, cfg.mau);
    if (cfg.sauKhiTai) cfg.sauKhiTai(danhSach);
  }

  function moForm(dong) {
    dangSua = dong;
    dienForm(form(), dong);
    hienLoiForm(form(), '');
    if (cfg.tieuDe) document.querySelector(cfg.tieuDe).textContent = (dong ? 'Sửa ' : 'Thêm ') + cfg.danhTu;
    if (cfg.khiMoForm) cfg.khiMoForm(form(), dong);
    moHopThoai(cfg.hopThoai);
  }

  const timDong = (id) => danhSach.find((d) => String(d[cfg.khoa]) === String(id));

  HANH_DONG[`${cfg.ten}-them`] = () => moForm(null);
  HANH_DONG[`${cfg.ten}-sua`] = (nut) => moForm(timDong(nut.dataset.id));
  if (cfg.choXoa) {
    HANH_DONG[`${cfg.ten}-xoa`] = async (nut) => {
      if (!(await hoiXacNhan('Xóa bản ghi này? Không thể hoàn tác.', { nguyHiem: true, nhanDongY: 'Xóa' }))) return;
      chayVoiNut(nut, async () => {
        await apiXoa(`${cfg.duongDan}/${nut.dataset.id}`);
        hienThongBao('Đã xóa');
        await tai();
      });
    };
  }
  FORM[cfg.ten] = async (f) => {
    const giaTri = cfg.chuyenGoi ? cfg.chuyenGoi(docForm(f), dangSua) : docForm(f);
    const laSua = !!dangSua;
    const xong = await guiForm(f, async () => (laSua
      ? apiPut(`${cfg.duongDan}/${dangSua[cfg.khoa]}`, giaTri)
      : apiPost(cfg.duongDan, giaTri)));
    if (xong) {
      dongHopThoai(cfg.hopThoai);
      hienThongBao(laSua ? 'Đã lưu thay đổi' : 'Đã thêm mới');
      await tai();
      if (cfg.sauKhiLuu) cfg.sauKhiLuu(xong, laSua);
    }
  };
  return { tai, layDanhSach: () => danhSach };
}
