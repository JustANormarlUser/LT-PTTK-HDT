/* js/khach/tra-cuu.js - KHÁCH TRA CỨU LỊCH SỬ ĐẶT SÂN BẰNG MÃ KHÁCH HÀNG
   Không cần đăng nhập. Mã dạng KH-XXXXXXXX in trên vé điện tử và trong email xác nhận.
   Quên mã: nhập số điện thoại hoặc email, mã được gửi về email đăng ký.
   API: GET /api/tra-cuu?ma_khach=...   và   POST /api/tra-cuu/quen-ma */
let maKhachTraCuu = '';

TRANG['tra-cuu'] = { tai: async () => { } };

function hienDanhSachTraCuu(dsDon) {
    const duLieu = dsDon.map((d) => ({ ...d, mo_ta_lich: moTaCacKhung(d.lich) }));
    doDanhSach(document.getElementById('tc-danh-sach'), duLieu, 'mau-the-don');
}

async function taiLaiTraCuu() {
    hienDanhSachTraCuu(await apiGet(`/tra-cuu?ma_khach=${encodeURIComponent(maKhachTraCuu)}`));
}

FORM['tra-cuu'] = async (form) => {
    const v = docForm(form);
    maKhachTraCuu = v.ma_khach;
    const dsDon = await guiForm(form, () => apiGet(`/tra-cuu?ma_khach=${encodeURIComponent(v.ma_khach)}`));
    if (dsDon) hienDanhSachTraCuu(dsDon);
};

HANH_DONG['tra-cuu-xem'] = (nut) => chayVoiNut(nut, async () => {
    const don = await apiGet(`/tra-cuu/don/${nut.dataset.id}?ma_khach=${encodeURIComponent(maKhachTraCuu)}`);
    moVe(don, { maKhach: maKhachTraCuu, khiDoi: () => taiLaiTraCuu().catch(baoLoi) });
});

/* ---------- Quên mã khách hàng ---------- */
HANH_DONG['mo-quen-ma'] = () => {
    const form = document.querySelector('[data-form="quen-ma"]');
    dienForm(form, null);
    hienLoiForm(form, '');
    hienAn('#quen-ma-ket-qua', false);
    moHopThoai('hop-quen-ma');
};

FORM['quen-ma'] = async (form) => {
    const v = docForm(form);
    const ketQua = await guiForm(form, () => apiPost('/tra-cuu/quen-ma', { lien_he: v.lien_he }));
    if (!ketQua) return;
    // ma_demo chỉ có khi chưa cấu hình email (chạy thử), để người xem demo thấy được mã
    datChu('#quen-ma-ket-qua', ketQua.thong_bao + (ketQua.ma_demo ? `\n[Chế độ demo, chưa cấu hình email] Mã của bạn: ${ketQua.ma_demo}` : ''));
    hienAn('#quen-ma-ket-qua', true);
};