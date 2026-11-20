const B = require('./booking');
const M = require('./mail');

let running = false;
async function tick() {
  if (running) return;
  running = true;
  try {
    const n = await B.expireHolds();
    if (n) console.log(`[job] đã nhả ${n} đơn giữ chỗ hết hạn`);
    await M.queueReminders();
    await M.sendQueue();
  } catch (e) { console.error('[job tick]', e.message); }
  finally { running = false; }
}
async function recurring() {
  try {
    const r = await B.generateRecurring(4);
    if (r.tao || r.bo_qua.length) console.log(`[job] đặt cố định: tạo ${r.tao}, bỏ qua ${r.bo_qua.length}`);
  } catch (e) { console.error('[job recurring]', e.message); }
}
function start() {
  setInterval(tick, 60 * 1000);
  setInterval(recurring, 6 * 3600 * 1000);
  setTimeout(() => { tick(); recurring(); }, 3000);
}
module.exports = { start, tick, recurring };
