/* ===========================================================================
   js/quan-ly/nhat-ky.js - NHẬT KÝ THAO TÁC (ai đã làm gì, lúc nào)
   =========================================================================== */
TRANG['nhat-ky'] = {
  tai: async () => {
    const ds = await apiGet('/quan-ly/nhat-ky');
    doDanhSach(document.getElementById('nk-than'), ds.map((x) => ({
      ...x,
      ngay_hien_thi: dinhDangGioNgay(x.ngay),
      ho_ten_hien_thi: x.ho_ten || 'Khách / hệ thống',
      doi_tuong_hien_thi: `${x.doi_tuong} #${x.ma_doi_tuong || ''}`,
      chi_tiet: ((x.gia_tri_cu ? 'Cũ: ' + x.gia_tri_cu + '  ' : '') + (x.gia_tri_moi ? 'Mới: ' + x.gia_tri_moi : '')).slice(0, 220),
    })), 'mau-dong-nhat-ky');
  },
};
