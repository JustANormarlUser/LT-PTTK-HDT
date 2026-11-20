/* Dữ liệu và API giả để chạy thử giao diện mà không cần SQL Server (dùng bởi scripts/test-giao-dien.js) */
const bu0 = (n) => String(n).padStart(2, '0');
const hom = new Date();
const NGAY = `${hom.getFullYear()}-${bu0(hom.getMonth() + 1)}-${bu0(hom.getDate())}`;

const gia = {};
for (let h = 5; h < 23; h++) { gia[`${bu0(h)}:00`] = h >= 17 ? 60000 : 40000; gia[`${bu0(h)}:30`] = h >= 17 ? 60000 : 40000; }
const san = (id, them = {}) => ({ ma_san: id, so_hieu_san: 'S0' + id, ten_san: 'Sân ' + id, mo: '05:00', dong: '23:00', ten_loai: 'Cầu lông thường', mon: 'BADMINTON', hang: 'THUONG', gia, ban: [], ...them });

const donMau = {
  ma_don: 1, so_don: 'MN261105-01000', kenh_dat: 'POS', loai_don: 'DAT_SAN', ten_khach: 'Lan', sdt_khach: '0901234567', email_khach: 'lan@mail.com',
  trang_thai_don: 'CHECKED_IN', trang_thai_thanh_toan: 'PARTIAL', tong_tien: 160000, tien_coc: 0, da_thanh_toan: 40000, con_phai_thu: 120000, hoan_dang_cho: 0,
  gio_vao: NGAY + 'T18:00:00', gio_ra: null, ly_do_huy: null, ghi_chu: null, chinh_sach_huy: null, qr_check_in: 'data:image/png;base64,AAAA',
  lich: [{ ma_san: 1, ten_san: 'Sân 1', ngay: NGAY, tu: '18:00', den: '20:00', thanh_tien: 120000 }], lich_da_huy: [],
  dich_vu: [{ ma_dich_vu_don: 5, ten_san_pham: 'Thuê vợt', loai_san_pham: 'THUE_DO', don_vi_tinh: 'cây', so_luong: 2, don_gia: 20000, thanh_tien: 40000, so_luong_da_tra: 0 }],
  thanh_toan: [{ ma_thanh_toan: 1, phuong_thuc: 'CASH', so_tien: 40000, trang_thai: 'SUCCESS' }], hoan_tien: [], hoa_don: null,
};

const dichVuMau = [
  { ma_san_pham: 1, ten_san_pham: 'Thuê vợt', loai_san_pham: 'THUE_DO', don_vi_tinh: 'cây', don_gia: 20000, so_luong_ton: 10, kha_dung: 10 },
  { ma_san_pham: 2, ten_san_pham: 'Nước suối', loai_san_pham: 'DO_UONG', don_vi_tinh: 'chai', don_gia: 8000, so_luong_ton: 50, kha_dung: 50 },
  { ma_san_pham: 3, ten_san_pham: 'Khăn', loai_san_pham: 'BAN_LE', don_vi_tinh: 'cái', don_gia: 25000, so_luong_ton: 5, kha_dung: 5 },
];

// Bảng tuyến: [kiểu 'PHƯƠNG THỨC /đường-dẫn' (regex), dữ liệu trả về hoặc hàm]
function taoFetch(tuyChon = {}) {
  const nhatKy = [];
  const bang = [
    [/^GET \/cau-hinh/, { ten_quan: 'Mini9 Court', dia_chi: '123 ABC', sdt: '0987', email: 'a@b.c', phut_giu_cho: 10, ti_le_coc: 30, hoan_100_truoc_gio: 2, hoan_phan_tram_muon: 0, che_do_demo: true }],
    [/^GET \/san$/, [{ ma_san: 1, so_hieu_san: 'S01', ten_san: 'Sân 1', ten_loai: 'Cầu lông', mon: 'BADMINTON', hang: 'THUONG', trang_thai: 'FREE', gia_thap_diem: 40000, gia_cao_diem: 60000 },
      { ma_san: 2, so_hieu_san: 'P01', ten_san: 'Pickleball 1', ten_loai: 'Pickleball', mon: 'PICKLEBALL', hang: 'THUONG', trang_thai: 'PLAYING', gia_thap_diem: 80000, gia_cao_diem: 100000 }]],
    [/^GET \/luoi/, { ngay: NGAY, bay_gio: { ngay: NGAY, gio: '10:12' }, san: [san(1), san(2, { ban: [{ tu: '18:00', den: '19:00', trang_thai: 'da-dat' }] })] }],
    [/^GET \/quay\/luoi/, { ngay: NGAY, bay_gio: { ngay: NGAY, gio: '10:12' }, san: [san(1), san(2, { ban: [{ tu: '18:00', den: '19:00', trang_thai: 'da-dat', ma_don: 1, so_don: 'MN1', ten_khach: 'Lan An' }] })] }],
    [/^GET \/dich-vu/, [{ ma_san_pham: 1, ten_san_pham: 'Thuê vợt', loai_san_pham: 'THUE_DO', don_vi_tinh: 'cây', don_gia: 20000, so_luong_ton: 10, kha_dung: 10 },
      { ma_san_pham: 2, ten_san_pham: 'Nước suối', loai_san_pham: 'DO_UONG', don_vi_tinh: 'chai', don_gia: 8000, so_luong_ton: 50, kha_dung: 50 },
      { ma_san_pham: 3, ten_san_pham: 'Khăn', loai_san_pham: 'BAN_LE', don_vi_tinh: 'cái', don_gia: 25000, so_luong_ton: 5, kha_dung: 5 }]],
    [/^POST \/dat-san$/, { don: { ...donMau, so_don: 'MN261105-01001', trang_thai_don: 'HOLDING', tong_tien: 120000, lich: donMau.lich }, thanh_toan: { so_don: 'MN261105-01001', so_tien: 36000, demo: true, link: null, anh_qr_data: 'data:image/png;base64,BBBB', anh_qr_url: null } }],
    [/^GET \/thanh-toan\/.*\/trang-thai/, () => ({ trang_thai_don: tuyChon.daThanhToan ? 'CONFIRMED' : 'HOLDING', trang_thai_thanh_toan: 'PARTIAL', con_giay: 540 })],
    [/^POST \/thanh-toan\/gia-lap/, () => { tuyChon.daThanhToan = true; return { ok: true }; }],
    [/^GET \/dat-san\/MN/, { ...donMau, trang_thai_don: 'CONFIRMED', chinh_sach_huy: { hoan_phan_tram: 100 } }],
    [/^GET \/tra-cuu\/don/, { ...donMau, trang_thai_don: 'CONFIRMED', chinh_sach_huy: { hoan_phan_tram: 100 } }],
    [/^GET \/tra-cuu\?/, [{ ma_don: 1, so_don: 'MN261105-01000', trang_thai_don: 'CONFIRMED', trang_thai_thanh_toan: 'PARTIAL', tong_tien: 160000, da_thanh_toan: 40000, lich: donMau.lich }]],
    [/^POST \/tai-khoan\/dang-nhap/, { token: 'tok', nguoi_dung: { id: 1, ten_dang_nhap: 'quanly', ho_ten: 'Nguyễn Sơn', vai_tro: tuyChon.vaiTro || 'ADMIN' } }],
    [/^GET \/tai-khoan\/toi/, { nguoi_dung: { id: 1, ten_dang_nhap: 'quanly', ho_ten: 'Nguyễn Sơn', vai_tro: tuyChon.vaiTro || 'ADMIN' } }],
    [/^GET \/quay\/so-do/, [
      { ma_san: 1, so_hieu_san: 'S01', ten_san: 'Sân 1', mon: 'BADMINTON', hang: 'THUONG', trang_thai: 'PLAYING', ma_don: 1, so_don: 'MN1', ten_khach: 'Lan', trang_thai_thanh_toan: 'PARTIAL', den_luc: '20:00' },
      { ma_san: 2, so_hieu_san: 'S02', ten_san: 'Sân 2', mon: 'BADMINTON', hang: 'VIP', trang_thai: 'FREE', ma_don: null, so_don: null, ten_khach: null, trang_thai_thanh_toan: null, den_luc: null },
      { ma_san: 3, so_hieu_san: 'S03', ten_san: 'Sân 3', mon: 'PICKLEBALL', hang: 'THUONG', trang_thai: 'INACTIVE', ma_don: null, so_don: null, ten_khach: null, trang_thai_thanh_toan: null, den_luc: null }]],
    [/^GET \/quay\/dich-vu/, () => tuyChon.dichVu || dichVuMau],
    [/^GET \/quay\/don\/ma\//, donMau],
    [/^GET \/quay\/don\/1$/, () => tuyChon.don || donMau],
    [/^GET \/quay\/don\?/, [{ ma_don: 1, so_don: 'MN261105-01000', kenh_dat: 'POS', loai_don: 'DAT_SAN', ten_khach: 'Lan', sdt_khach: '0901234567', trang_thai_don: 'CHECKED_IN', trang_thai_thanh_toan: 'PARTIAL', tong_tien: 160000, con_phai_thu: 120000, bat_dau: NGAY + 'T18:00', ngay_tao: NGAY + 'T10:00' }]],
    [/^POST \/quay\/don$/, { ...donMau, ma_don: 2, so_don: 'MN261105-01002' }],
    [/^POST \/quay\/don\/1\/thu-tien/, () => ({ ...donMau, trang_thai_thanh_toan: 'PAID', da_thanh_toan: 160000, con_phai_thu: 0 })],
    [/^POST \/quay\/don\/1\/gia-han/, () => ({ ...donMau, tong_tien: 190000 })],
    [/^POST \/quay\/ban-hang/, { ...donMau, loai_don: 'BAN_DICH_VU', lich: [], dich_vu: [{ ten_san_pham: 'Nước suối', so_luong: 2, thanh_tien: 16000 }], tong_tien: 16000, con_phai_thu: 0, trang_thai_don: 'COMPLETED', trang_thai_thanh_toan: 'PAID', hoa_don: { so_hoa_don: 'HD261105-01000' } }],
    [/^GET \/quay\/hoan-tien/, [{ ma_hoan_tien: 7, ma_don: 1, so_don: 'MN1', ten_khach: 'Lan', sdt_khach: '09', so_tien: 50000, phuong_thuc: 'CASH', ly_do: 'Hủy đơn', trang_thai: 'PENDING' }]],
    [/^POST \/quay\/hoan-tien\/7\/xac-nhan/, { ok: true }],
    [/^POST \/quan-ly\/nhan-vien\/\d+\/dat-lai-mat-khau/, { mat_khau_tam: 'abc123DEF4' }],
    [/^POST \/quan-ly\/nhan-vien$/, { id: 9, ten_dang_nhap: 'nv.moi', mat_khau_tam: 'Tam12345AB' }],
    [/^(POST|PUT|DELETE) \/quan-ly\//, { id: 99, ok: true }],
    [/^GET \/quan-ly\/thong-ke/, { tu: NGAY, den: NGAY, nhom: 'ngay',
      tong_quan: { doanh_thu: 1000000, hoan_tien: 50000, doanh_thu_thuan: 950000, so_don: 4, gio_dat: 12, ty_le_lap_day: 8.5 },
      doanh_thu: [{ moc: NGAY, gia_tri: 1000000 }], lap_day: [{ moc: NGAY, gia_tri: 8.5 }],
      phuong_thuc: [{ phuong_thuc: 'CASH', doanh_thu: 400000 }, { phuong_thuc: 'PAYOS_QR', doanh_thu: 600000 }],
      gio_cao_diem: [{ gio: 18, so_gio_dat: 4 }, { gio: 19, so_gio_dat: 3.5 }] }],
    [/^GET \/quan-ly\/loai-san/, [{ ma_loai: 1, ten_loai: 'Cầu lông thường', mon: 'BADMINTON', hang: 'THUONG' }, { ma_loai: 2, ten_loai: 'Pickleball', mon: 'PICKLEBALL', hang: 'THUONG' }]],
    [/^GET \/quan-ly\/san-pham/, [{ ma_san_pham: 1, ten_san_pham: 'Nước suối', loai_san_pham: 'DO_UONG', don_vi_tinh: 'chai', don_gia: 8000, so_luong_ton: 50, dang_kinh_doanh: true }]],
    [/^GET \/quan-ly\/san$/, [{ ma_san: 1, so_hieu_san: 'S01', ten_san: 'Sân 1', ma_loai: 1, ten_loai: 'Cầu lông thường', trang_thai: 'ACTIVE', gio_mo_cua: '05:00', gio_dong_cua: '23:00', mo_ta: null }]],
    [/^GET \/quan-ly\/bang-gia/, [{ ma_bang_gia: 1, ma_loai: 1, ten_loai: 'Cầu lông thường', khung_gio: 'PEAK', gio_bat_dau: '17:00', gio_ket_thuc: '23:00', gia_moi_gio: 60000 }]],
    [/^GET \/quan-ly\/nhan-vien/, [{ ma_nguoi_dung: 1, ten_dang_nhap: 'quanly', ho_ten: 'Sơn', email: null, so_dien_thoai: null, vai_tro: 'ADMIN', dang_hoat_dong: true }, { ma_nguoi_dung: 2, ten_dang_nhap: 'nv.lan', ho_ten: 'Lan', email: 'l@x.vn', so_dien_thoai: '0901', vai_tro: 'STAFF', dang_hoat_dong: false }]],
    [/^GET \/quan-ly\/khach-hang/, [{ sdt: '0901234567', ten: 'Lan', email: 'l@x.vn', so_don: 3, don_hop_le: 2, so_huy: 1, tong_chi_tieu: 300000, gan_nhat: NGAY }]],
    [/^GET \/quan-ly\/nhat-ky/, [{ ma_nhat_ky: 1, hanh_dong: 'SUA', doi_tuong: 'SanDau', ma_doi_tuong: '1', gia_tri_cu: '{"a":1}', gia_tri_moi: '{"a":2}', ho_ten: 'Sơn', ngay: NGAY + 'T10:00:00' }]],
    ...(tuyChon.them || []),
  ];
  const ham = async (url, opt = {}) => {
    const khoa = `${opt.method || 'GET'} ${String(url).replace(/^\/api/, '')}`;
    nhatKy.push({ khoa, body: opt.body ? JSON.parse(opt.body) : null });
    const dong = bang.find(([re]) => re.test(khoa));
    if (!dong) return { ok: false, status: 404, headers: { get: () => 'application/json' }, json: async () => ({ thong_bao: 'no mock for ' + khoa }) };
    const duLieu = typeof dong[1] === 'function' ? dong[1](opt) : dong[1];
    return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => JSON.parse(JSON.stringify(duLieu === undefined ? null : duLieu)) };
  };
  ham.nhatKy = nhatKy;
  return ham;
}

module.exports = { taoFetch, NGAY, donMau, san };
