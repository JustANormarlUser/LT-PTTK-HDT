// Kiểm tra nhanh các phần logic không cần database: node scripts/selftest.js
process.env.JWT_SECRET = 'x'.repeat(40);
process.env.PAYOS_CHECKSUM_KEY = 'test-checksum-key';
const assert = require('assert');
const B = require('../server/services/booking');
const P = require('../server/services/payment');
require('../server/services/mail'); require('../server/services/jobs');
require('../server/routes/public'); require('../server/routes/pos'); require('../server/routes/admin'); require('../server/routes/authRoutes');

let n = 0; const ok = (name, fn) => { fn(); n++; console.log('  ✓', name); };

ok('expandSlots tách khung 30 phút', () => {
  const r = B.expandSlots([{ ma_san: 1, ngay: '2026-11-05', tu: '18:00', den: '20:00' }]);
  assert.equal(r.length, 4); assert.equal(r[0].gio_bat_dau, '18:00'); assert.equal(r[3].gio_ket_thuc, '20:00');
});
ok('expandSlots từ chối giờ lẻ / ngược / ngày sai / trùng', () => {
  for (const s of [[{ ma_san: 1, ngay: '2026-11-05', tu: '18:10', den: '19:00' }], [{ ma_san: 1, ngay: '2026-11-05', tu: '19:00', den: '18:00' }],
    [{ ma_san: 1, ngay: '2026-02-30', tu: '18:00', den: '19:00' }],
    [{ ma_san: 1, ngay: '2026-11-05', tu: '18:00', den: '19:00' }, { ma_san: 1, ngay: '2026-11-05', tu: '18:30', den: '19:30' }], []])
    assert.throws(() => B.expandSlots(s));
});
ok('mergeSlotRows gộp các nửa giờ liền nhau', () => {
  const rows = [['18:00', '18:30'], ['18:30', '19:00'], ['19:00', '19:30'], ['21:00', '21:30']].map(([tu, den]) => ({ ma_san: 1, ten_san: 'S1', ngay: '2026-11-05', tu, den, thanh_tien: 30000 }));
  const m = B.mergeSlotRows(rows);
  assert.equal(m.length, 2); assert.equal(m[0].den, '19:30'); assert.equal(m[0].thanh_tien, 90000);
});
ok('tinhGiam phần trăm có trần, số tiền, đơn tối thiểu', () => {
  assert.equal(B.tinhGiam({ loai_giam: 'PERCENT', gia_tri: 10, giam_toi_da: 50000, don_toi_thieu: 0 }, 300000), 30000);
  assert.equal(B.tinhGiam({ loai_giam: 'PERCENT', gia_tri: 10, giam_toi_da: 50000, don_toi_thieu: 0 }, 900000), 50000);
  assert.equal(B.tinhGiam({ loai_giam: 'AMOUNT', gia_tri: 100000, don_toi_thieu: 0 }, 60000), 60000);
  assert.equal(B.tinhGiam({ loai_giam: 'AMOUNT', gia_tri: 20000, don_toi_thieu: 100000 }, 60000), 0);
});
ok('webhook PayOS: chữ ký đúng được chấp nhận, sửa dữ liệu bị từ chối', () => {
  const data = { orderCode: 123, amount: 60000, description: 'MN261105-01000', reference: 'FT123', counterAccountName: null };
  const body = { code: '00', desc: 'success', success: true, data, signature: P.signData(data) };
  assert.equal(P.verifyWebhook(body), true);
  assert.equal(P.verifyWebhook({ ...body, data: { ...data, amount: 1 } }), false);
  assert.equal(P.verifyWebhook({ ...body, signature: 'abc' }), false);
  assert.equal(P.verifyWebhook({}), false);
});
console.log(`\n${n} nhóm kiểm tra đạt.`);
