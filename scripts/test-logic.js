/* Kiểm tra nhanh các phần logic không cần database. Chạy: npm test */
process.env.JWT_SECRET = 'x'.repeat(40);
process.env.PAYOS_CHECKSUM_KEY = 'khoa-kiem-thu';
const assert = require('assert');
const DAT_SAN = require('../server/services/datSan');
const THANH_TOAN = require('../server/services/thanhToan');
['../server/routes/module1-taikhoan', '../server/routes/module2-datsan', '../server/routes/module3-thanhtoan', '../server/routes/module4-pos-thongke', '../server/services/email', '../server/services/viecNen'].forEach(require);

let dem = 0;
const kiemTra = (ten, ham) => { ham(); dem++; console.log('  ✓', ten); };

kiemTra('chiaKhungGio tách khoảng 18:00-20:00 thành 4 khung 30 phút', () => {
  const r = DAT_SAN.chiaKhungGio([{ ma_san: 1, ngay: '2026-11-05', tu: '18:00', den: '20:00' }]);
  assert.equal(r.length, 4);
  assert.equal(r[0].gio_bat_dau, '18:00');
  assert.equal(r[3].gio_ket_thuc, '20:00');
});
kiemTra('chiaKhungGio từ chối giờ lẻ, giờ ngược, ngày sai, khung trùng, danh sách rỗng', () => {
  const xauCases = [
    [{ ma_san: 1, ngay: '2026-11-05', tu: '18:10', den: '19:00' }],
    [{ ma_san: 1, ngay: '2026-11-05', tu: '19:00', den: '18:00' }],
    [{ ma_san: 1, ngay: '2026-02-30', tu: '18:00', den: '19:00' }],
    [{ ma_san: 1, ngay: '2026-11-05', tu: '18:00', den: '19:00' }, { ma_san: 1, ngay: '2026-11-05', tu: '18:30', den: '19:30' }],
    [],
  ];
  xauCases.forEach((c) => assert.throws(() => DAT_SAN.chiaKhungGio(c)));
});
kiemTra('chiaKhungGio giới hạn số giờ tối đa mỗi đơn', () => {
  assert.throws(() => DAT_SAN.chiaKhungGio([{ ma_san: 1, ngay: '2026-11-05', tu: '05:00', den: '19:00' }]));
});
kiemTra('gopKhung gộp các khung 30 phút liền nhau', () => {
  const ds = [['18:00', '18:30'], ['18:30', '19:00'], ['19:00', '19:30'], ['21:00', '21:30']]
    .map(([tu, den]) => ({ ma_san: 1, ten_san: 'S1', ngay: '2026-11-05', tu, den, thanh_tien: 30000 }));
  const g = DAT_SAN.gopKhung(ds);
  assert.equal(g.length, 2);
  assert.equal(g[0].den, '19:30');
  assert.equal(g[0].thanh_tien, 90000);
});
kiemTra('tinhTienCoc: cọc 30%, không thấp hơn mức tối thiểu của PayOS, không vượt tổng tiền', () => {
  assert.equal(DAT_SAN.tinhTienCoc(200000), 60000);
  assert.equal(DAT_SAN.tinhTienCoc(5000), 2000);
  assert.equal(DAT_SAN.tinhTienCoc(1500), 1500);
});
kiemTra('webhook PayOS: chữ ký đúng được chấp nhận, dữ liệu bị sửa thì bị từ chối', () => {
  const data = { orderCode: 123, amount: 60000, description: 'MN261105-01000', reference: 'FT123', counterAccountName: null };
  const body = { code: '00', desc: 'success', success: true, data, signature: THANH_TOAN.kyDuLieuWebhook(data) };
  assert.equal(THANH_TOAN.kiemTraChuKyWebhook(body), true);
  assert.equal(THANH_TOAN.kiemTraChuKyWebhook({ ...body, data: { ...data, amount: 1 } }), false);
  assert.equal(THANH_TOAN.kiemTraChuKyWebhook({ ...body, signature: 'abc' }), false);
  assert.equal(THANH_TOAN.kiemTraChuKyWebhook({}), false);
});
console.log(`\n${dem} nhóm kiểm tra đạt.`);
