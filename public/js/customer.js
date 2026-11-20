(() => {
  'use strict';
  const { $, $$, esc, vnd, fmtK, fmtDate, toMin, ACT, VIEWS } = M9;
  const hh = (h) => String(h).padStart(2, '0') + ':00';
  const hhalf = (h) => String(h).padStart(2, '0') + ':30';
  const STATE_LABEL = { booked: 'Đã đặt', holding: 'Đang giữ', playing: 'Đang chơi', maint: 'Bảo trì', past: '–', na: '–' };

  /* ====================================================================
     MA TRẬN SÂN × KHUNG GIỜ (dùng chung cho khách và nhân viên)
     ==================================================================== */
  function createMatrix(root, opt) {
    const st = { ngay: M9.today(), mon: '', data: null, sel: new Set() };
    const base = opt.staff ? '/pos' : '';
    const mx = { st };
    M9.mx = mx;

    function cell(c, h) {
      const s = h * 60, e = s + 60;
      if (s < toMin(c.mo) || e > toMin(c.dong)) return { k: 'na' };
      if (c.maint.some((m) => toMin(m.tu) < e && toMin(m.den) > s)) return { k: 'maint' };
      const bs = c.busy.filter((b) => toMin(b.tu) < e && toMin(b.den) > s);
      if (bs.length) {
        const pri = ['playing', 'booked', 'holding'];
        bs.sort((a, b) => pri.indexOf(a.st) - pri.indexOf(b.st));
        return { k: bs[0].st, b: bs[0] };
      }
      const now = st.data.now;
      if (st.ngay < now.d) return { k: 'past' };
      if (st.ngay === now.d) {
        const nm = toMin(now.t);
        if (opt.staff ? e <= nm : s < nm) return { k: 'past' };
      }
      const p1 = c.gia[hh(h)], p2 = c.gia[hhalf(h)];
      if (p1 == null || p2 == null) return { k: 'na' };
      return { k: 'free', price: (p1 + p2) / 2 };
    }

    async function load() {
      st.data = await M9.get(`${base}/grid?ngay=${st.ngay}${st.mon ? '&mon=' + st.mon : ''}`);
      for (const key of [...st.sel]) {
        const [id, h] = key.split('|');
        const c = st.data.courts.find((x) => x.ma_san === Number(id));
        if (!c || cell(c, Number(h)).k !== 'free') st.sel.delete(key);
      }
      paint();
    }

    function selection() {
      const byCourt = new Map();
      for (const key of st.sel) {
        const [id, h] = key.split('|');
        if (!byCourt.has(id)) byCourt.set(id, []);
        byCourt.get(id).push(Number(h));
      }
      const slots = []; let total = 0; const lines = [];
      for (const [id, hours] of byCourt) {
        const c = st.data.courts.find((x) => x.ma_san === Number(id));
        hours.sort((a, b) => a - b);
        let a = hours[0], prev = a;
        const flush = (from, to) => { slots.push({ ma_san: Number(id), ngay: st.ngay, tu: hh(from), den: hh(to + 1) }); lines.push(`${c.ten_san}: ${hh(from)}–${hh(to + 1)}`); };
        for (let i = 1; i < hours.length; i++) { if (hours[i] !== prev + 1) { flush(a, prev); a = hours[i]; } prev = hours[i]; }
        flush(a, prev);
        hours.forEach((h) => { total += cell(c, h).price || 0; });
      }
      return { slots, total, lines, count: st.sel.size };
    }

    function paint() {
      const d = st.data;
      if (!d.courts.length) { $('#mx-body', root).innerHTML = '<div class="card">Hiện chưa có sân phù hợp.</div>'; return; }
      const minH = Math.min(...d.courts.map((c) => Math.floor(toMin(c.mo) / 60)));
      const maxH = Math.max(...d.courts.map((c) => Math.ceil(toMin(c.dong) / 60)));
      const hours = []; for (let h = minH; h < maxH; h++) hours.push(h);
      const head = `<thead><tr><th class="mx-court">Sân</th>${hours.map((h) => `<th>${hh(h).slice(0, 2)}h</th>`).join('')}</tr></thead>`;
      const body = d.courts.map((c) => `<tr><th class="mx-court"><b>${esc(c.ten_san)}</b><span class="t-tag ${c.hang === 'VIP' ? 'vip' : ''}">${c.mon === 'PICKLEBALL' ? 'Pickleball' : c.hang === 'VIP' ? 'VIP' : 'Cầu lông'}</span></th>${hours.map((h) => {
        const x = cell(c, h), key = `${c.ma_san}|${h}`;
        if (x.k === 'free') return `<td><button class="mx-c free${st.sel.has(key) ? ' sel' : ''}" data-act="mx-pick" data-c="${c.ma_san}" data-h="${h}" aria-pressed="${st.sel.has(key)}" title="${esc(c.ten_san)} ${hh(h)}–${hh(h + 1)}">${fmtK(x.price)}</button></td>`;
        if (opt.staff && x.b && x.b.ma_don) return `<td><button class="mx-c ${x.k}" data-act="mx-order" data-id="${x.b.ma_don}" title="${esc(x.b.so_don)}">${esc((x.b.ten_khach || '').split(' ').pop().slice(0, 6) || STATE_LABEL[x.k])}</button></td>`;
        return `<td><span class="mx-c ${x.k}">${STATE_LABEL[x.k] || ''}</span></td>`;
      }).join('')}</tr>`).join('');
      $('#mx-body', root).innerHTML = `<div class="mx-wrap"><table class="mx">${head}<tbody>${body}</tbody></table></div>`;
      const sel = selection();
      $('#mx-sum', root).innerHTML = sel.count
        ? `<div><b>${sel.count} giờ</b> · ${esc(sel.lines.join(' · '))}<div class="total-price">Tạm tính ${vnd(sel.total)}</div></div><div class="actions"><button class="btn" data-act="mx-clear">Bỏ chọn</button><button class="btn primary" data-act="mx-next">Tiếp tục</button></div>`
        : `<span class="sub-text">Chạm vào các ô xanh để chọn giờ chơi. Có thể chọn nhiều sân, nhiều khung giờ.</span>`;
    }

    root.innerHTML = `<div class="wrap">
      <div class="card mx-controls">
        <div class="row">
          <button class="btn sm" data-act="mx-day" data-d="-1" aria-label="Ngày trước">‹</button>
          <label class="f inline"><span class="sr">Ngày</span><input type="date" id="mx-date" value="${st.ngay}" min="${opt.staff ? '' : M9.today()}" data-change="mx-date"></label>
          <button class="btn sm" data-act="mx-day" data-d="1" aria-label="Ngày sau">›</button>
          <span class="sub-text" id="mx-dow">${M9.dow(st.ngay)}</span>
          <span class="flex-1"></span>
          <div class="chips"><button class="chip on" data-act="mx-mon" data-m="">Tất cả</button><button class="chip" data-act="mx-mon" data-m="BADMINTON">Cầu lông</button><button class="chip" data-act="mx-mon" data-m="PICKLEBALL">Pickleball</button></div>
        </div>
        <div class="legend"><i class="lg free"></i>Còn trống <i class="lg sel"></i>Đang chọn <i class="lg booked"></i>Đã đặt <i class="lg holding"></i>Đang giữ chỗ <i class="lg playing"></i>Đang chơi <i class="lg maint"></i>Bảo trì</div>
      </div>
      <div id="mx-body"><div class="loading">Đang tải lịch sân…</div></div>
      <div class="mx-bar" id="mx-sum"></div>
    </div>`;

    mx.load = load;
    mx.setDay = (d) => { st.ngay = d; st.sel.clear(); $('#mx-date', root).value = d; $('#mx-dow', root).textContent = M9.dow(d); return load(); };
    mx.pick = (id, h) => { const key = `${id}|${h}`; if (st.sel.has(key)) st.sel.delete(key); else { if (st.sel.size >= 48) return M9.toast('Mỗi đơn tối đa 48 giờ', 'warn'); st.sel.add(key); } paint(); };
    mx.next = () => { const s = selection(); if (s.slots.length) opt.onContinue(s, st); };
    mx.clear = () => { st.sel.clear(); paint(); };
    mx.reload = load;
    M9.every(opt.staff ? 15000 : 20000, load);
    return load().then(() => mx);
  }

  ACT['mx-pick'] = (el) => M9.mx.pick(el.dataset.c, Number(el.dataset.h));
  ACT['mx-clear'] = () => M9.mx.clear();
  ACT['mx-next'] = () => M9.mx.next();
  ACT['mx-day'] = (el) => { const d = M9.addDays(M9.mx.st.ngay, Number(el.dataset.d)); if (!M9.staffMode && d < M9.today()) return; M9.run(el, () => M9.mx.setDay(d)); };
  ACT['mx-date'] = (el) => { if (el.value) M9.run(null, () => M9.mx.setDay(el.value)); };
  ACT['mx-mon'] = (el) => { $$('.chip').forEach((c) => c.classList.toggle('on', c === el)); M9.mx.st.mon = el.dataset.m; M9.run(null, () => M9.mx.reload()); };
  M9.createMatrix = createMatrix;

  /* ====================================================================
     VÉ ĐIỆN TỬ
     ==================================================================== */
  function ticketHtml(o) {
    const E = esc;
    const dv = o.dich_vu.length ? `<div class="tk-sec"><b>Dịch vụ</b>${o.dich_vu.map((d) => `<div class="kv"><span>${E(d.ten_san_pham)} × ${d.so_luong}</span><span>${vnd(d.thanh_tien)}</span></div>`).join('')}</div>` : '';
    return `<div class="ticket">
      <div class="tk-head"><div><div class="sub-text">Mã đơn</div><div class="tk-code">${E(o.so_don)}</div></div><div class="tk-pills">${M9.stPill(o.trang_thai_don)} ${M9.payPill(o.trang_thai_thanh_toan)}</div></div>
      ${o.qr_checkin ? `<div class="tk-qr"><img src="${o.qr_checkin}" alt="Mã QR check-in ${E(o.so_don)}" width="170" height="170"><div class="sub-text">Đưa mã này cho nhân viên khi đến sân</div></div>` : ''}
      <div class="tk-sec"><b>Lịch chơi</b>${(o.lich.length ? o.lich : o.lich_huy).map((l) => `<div class="kv"><span>${M9.lichText(l)}</span><span>${vnd(l.thanh_tien)}</span></div>`).join('')}</div>
      ${dv}
      <div class="tk-sec"><div class="kv"><span>Tạm tính</span><span>${vnd(o.tong_tien)}</span></div>${o.giam_gia > 0 ? `<div class="kv"><span>Giảm giá${o.ma_code ? ' (' + E(o.ma_code) + ')' : ''}</span><span>−${vnd(o.giam_gia)}</span></div>` : ''}
        <div class="kv strong"><span>Tổng thanh toán</span><span>${vnd(o.phai_thu)}</span></div><div class="kv"><span>Đã thanh toán</span><span>${vnd(o.da_thanh_toan)}</span></div>
        ${o.con_phai_thu > 0 && ['CONFIRMED', 'CHECKED_IN'].includes(o.trang_thai_don) ? `<div class="kv txt-warn"><span>Còn lại thanh toán tại quầy</span><span>${vnd(o.con_phai_thu)}</span></div>` : ''}
        ${o.hoan_dang_cho > 0 ? `<div class="kv txt-warn"><span>Đang chờ hoàn lại</span><span>${vnd(o.hoan_dang_cho)}</span></div>` : ''}</div>
      <div class="tk-sec sub-text">Khách: ${E(o.ten_khach || '')} · ${E(o.sdt_khach || '')} · ${E(o.email_khach || '')}</div></div>`;
  }
  M9.ticketHtml = ticketHtml;

  function showTicket(o, ctx = {}) {
    const policy = o.chinh_sach_huy;
    const canCancel = policy && ['CONFIRMED', 'HOLDING'].includes(o.trang_thai_don);
    const ov = M9.modal(`${ticketHtml(o)}<div class="actions right"><button class="btn" data-act="tk-print">In vé</button>${canCancel ? '<button class="btn danger-o" data-act="tk-cancel">Hủy đơn</button>' : ''}<button class="btn primary" data-act="closeModal">Đóng</button></div>`, { wide: true });
    ACT['tk-print'] = () => M9.print(`<div class="print-ticket">${ticketHtml(o)}</div>`);
    ACT['tk-cancel'] = async () => {
      const refund = Math.floor((o.da_thanh_toan * policy.hoan_phan_tram) / 100);
      const ok = await M9.confirm(o.da_thanh_toan > 0
        ? `Hủy đơn <b>${esc(o.so_don)}</b>? Theo chính sách, bạn sẽ được hoàn <b>${policy.hoan_phan_tram}%</b> (${vnd(refund)}). Quán sẽ chuyển lại tiền cho bạn sau khi xử lý.`
        : `Hủy đơn <b>${esc(o.so_don)}</b>?`, { title: 'Hủy đặt sân', yes: 'Hủy đơn', no: 'Giữ lại', danger: true });
      if (!ok) return;
      M9.run(null, async () => {
        const r = ctx.lookup
          ? await M9.post(`/lookup/orders/${o.so_don}/cancel`, {}, { token: M9.lookupToken })
          : await M9.post(`/orders/${o.so_don}/cancel`, { sdt: o.sdt_khach });
        M9.closeModal(ov);
        M9.toast('Đã hủy đơn' + (r.so_tien_hoan ? `, sẽ hoàn ${vnd(r.so_tien_hoan)}` : ''));
        if (ctx.onChange) ctx.onChange();
      });
    };
  }
  M9.showTicket = showTicket;

  /* ====================================================================
     ĐẶT SÂN: THÔNG TIN KHÁCH → GIỮ CHỖ → THANH TOÁN QR → VÉ
     ==================================================================== */
  async function openCheckout(sel) {
    const products = await M9.get('/products').catch(() => []);
    const cfg = M9.config;
    let promo = null;
    const ov = M9.modal(`<h3>Xác nhận đặt sân</h3>
      <div class="sumbox">${sel.lines.map((l) => `<div>• ${esc(l)} <span class="sub-text">(${M9.fmtDate(M9.mx.st.ngay)})</span></div>`).join('')}</div>
      <form class="form-grid" id="co-form" novalidate>
        <label class="f"><span>Họ tên *</span><input name="ten" required maxlength="100" autocomplete="name"></label>
        <label class="f"><span>Số điện thoại *</span><input name="sdt" required inputmode="tel" maxlength="12" autocomplete="tel" placeholder="09xxxxxxxx"></label>
        <label class="f full"><span>Email nhận vé *</span><input name="email" type="email" required autocomplete="email" placeholder="ten@email.com"></label>
        ${products.length ? `<div class="full"><b>Dịch vụ kèm theo</b><div class="svc-list">${products.map((p) => `<label class="svc"><span>${esc(p.ten_san_pham)} <span class="sub-text">${vnd(p.don_gia)}/${esc(p.don_vi_tinh)}${p.loai_san_pham === 'THUE_DO' ? ' · thuê' : ''}</span></span>
          <input type="number" min="0" max="${Math.min(p.kha_dung, 20)}" value="0" data-id="${p.ma_san_pham}" data-price="${p.don_gia}" data-change="co-calc" aria-label="Số lượng ${esc(p.ten_san_pham)}"></label>`).join('')}</div></div>` : ''}
        <div class="full promo-row"><input id="co-code" placeholder="Mã giảm giá (nếu có)" maxlength="30"><button type="button" class="btn" data-act="co-promo">Áp dụng</button></div>
        <div class="full sumbox" id="co-sum"></div>
        <p class="txt-err full" id="co-err" hidden></p>
       <p class="sub-text full">Sân được giữ <b>${cfg.hold_min || 10} phút</b> để bạn thanh toán. Bạn chỉ cần đặt cọc ${cfg.phan_tram_coc || 10}%, phần còn lại thanh toán tại quầy.</p>
        <div class="actions right full"><button type="button" class="btn" data-act="closeModal">Quay lại</button><button class="btn primary" id="co-submit">Giữ chỗ &amp; thanh toán</button></div>
      </form>`, { wide: true });
    const form = $('#co-form', ov);
    const svc = () => $$('input[data-id]', ov).map((i) => ({ ma_san_pham: Number(i.dataset.id), so_luong: Number(i.value) || 0, price: Number(i.dataset.price) })).filter((x) => x.so_luong > 0);
    const calc = async () => {
      const dvTotal = svc().reduce((a, x) => a + x.so_luong * x.price, 0), tong = sel.total + dvTotal;
      let giam = 0;
      if (promo) { try { giam = (await M9.get(`/promo/check?code=${encodeURIComponent(promo)}&tong=${tong}`)).giam; } catch { promo = null; M9.toast('Mã giảm giá không còn áp dụng được cho đơn này', 'warn'); } }
      $('#co-sum', ov).innerHTML = `<div class="kv"><span>Tiền sân</span><span>${vnd(sel.total)}</span></div>${dvTotal ? `<div class="kv"><span>Dịch vụ</span><span>${vnd(dvTotal)}</span></div>` : ''}${giam ? `<div class="kv txt-ok"><span>Giảm giá (${esc(promo)})</span><span>−${vnd(giam)}</span></div>` : ''}<div class="kv strong"><span>Tổng cộng</span><span class="total-price">${vnd(tong - giam)}</span></div>`;
    };
    ACT['co-calc'] = () => M9.run(null, calc);
    ACT['co-promo'] = (el) => M9.run(el, async () => {
      const code = $('#co-code', ov).value.trim();
      if (!code) { promo = null; return calc(); }
      const dvTotal = svc().reduce((a, x) => a + x.so_luong * x.price, 0);
      const r = await M9.get(`/promo/check?code=${encodeURIComponent(code)}&tong=${sel.total + dvTotal}`);
      promo = r.ma_code; M9.toast(`Đã áp dụng "${r.ten}"`); await calc();
    });
    calc();
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const err = $('#co-err', ov), btn = $('#co-submit', ov);
      err.hidden = true; btn.disabled = true; btn.textContent = 'Đang giữ chỗ…';
      try {
        const res = await M9.post('/orders', {
          slots: sel.slots, khach: { ten: form.elements.ten.value, sdt: form.elements.sdt.value, email: form.elements.email.value },
          dich_vu: svc().map(({ ma_san_pham, so_luong }) => ({ ma_san_pham, so_luong })), ma_code: promo,
        });
        M9.closeModal(ov);
        M9.mx.st.sel.clear();
        showPayment(res);
      } catch (ex) { err.textContent = ex.message; err.hidden = false; btn.disabled = false; btn.textContent = 'Giữ chỗ & thanh toán'; M9.mx.reload(); }
    });
  }

  function showPayment({ order: o, payment: p }) {
    let deadline = Date.now() + (M9.config.hold_min || 10) * 60000, poll, tick, done = false;
      const qr = p.qr_image_url ? `<img class="pay-qr" src="DACSN/public/images/qr-code.jpg" alt="Mã QR thanh toán" width="240" height="240">` : `<img class="pay-qr" src="DACSN/public/images/qr-code.jpg" alt="Mã QR thanh toán" width="240" height="240">`;
    const ov = M9.modal(`<h3>Thanh toán để giữ sân</h3>
      <div class="pay-grid"><div class="txt-center">${qr}<div class="timer">Còn lại <b id="pay-timer">--:--</b></div></div>
      <div><div class="kv"><span>Mã đơn</span><b>${esc(o.so_don)}</b></div>
        ${o.lich.map((l) => `<div class="kv"><span>${M9.lichText(l)}</span></div>`).join('')}
        <div class="kv strong"><span>Số tiền cần chuyển</span><span class="total-price">${vnd(p.amount)}</span></div>
        ${p.amount < o.phai_thu ? `<div class="sub-text">Đây là tiền đặt cọc. Còn lại ${vnd(o.phai_thu - p.amount)} thanh toán tại quầy.</div>` : ''}
        <ol class="steps"><li>Mở app ngân hàng hoặc ví, quét mã QR.</li><li>Giữ nguyên số tiền và nội dung chuyển khoản.</li><li>Trang này tự chuyển sang vé khi quán nhận được tiền.</li></ol>
        <div id="pay-msg" class="sub-text" role="status">Đang chờ thanh toán…</div>
        ${p.checkout_url ? `<a class="btn block" href="${esc(p.checkout_url)}" target="_blank" rel="noopener noreferrer">Mở trang thanh toán</a>` : ''}
        ${p.mock ? '<button class="btn block mt-10" data-act="pay-mock">Giả lập: khách đã chuyển khoản (chế độ demo)</button>' : ''}
        <button class="btn block mt-10 danger-o" data-act="pay-cancel">Hủy giữ chỗ</button></div></div>`, { wide: true, locked: true, onClose: () => { done = true; clearInterval(poll); clearInterval(tick); } });
    const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    const stop = () => { done = true; clearInterval(poll); clearInterval(tick); };
    const check = async () => {
      if (done) return;
      const s = await M9.get(`/orders/${o.so_don}/status`);
      if (s.con_giay != null) deadline = Date.now() + s.con_giay * 1000;
      if (s.st === 'CONFIRMED' || s.st === 'CHECKED_IN') {
        stop(); M9.closeModal(ov);
        const full = await M9.get(`/orders/${o.so_don}?sdt=${encodeURIComponent(o.sdt_khach)}`);
        M9.toast('Thanh toán thành công! Vé điện tử đã được gửi về email.');
        showTicket(full);
      } else if (['EXPIRED', 'CANCELLED'].includes(s.st)) {
        stop();
        M9.setModal(ov, `<h3>Đơn đã ${s.st === 'EXPIRED' ? 'hết hạn giữ chỗ' : 'được hủy'}</h3><p class="mt-10">Sân đã được nhả. Nếu bạn đã chuyển khoản, quán sẽ hoàn tiền lại. Bạn có thể đặt lại sân khác.</p><div class="actions right"><button class="btn primary" data-act="closeModal">Đóng</button></div>`);
        ov._locked = false;
      }
    };
    tick = setInterval(() => { const s = Math.max(0, Math.round((deadline - Date.now()) / 1000)); const t = $('#pay-timer', ov); if (t) t.textContent = fmt(s); }, 500);
    poll = setInterval(() => check().catch(() => {}), 3000);
    ACT['pay-mock'] = (el) => M9.run(el, async () => { await M9.post(`/dev/mock-pay/${o.so_don}`); await check(); });
    ACT['pay-cancel'] = async () => {
      if (!(await M9.confirm('Hủy giữ chỗ và nhả sân này?', { yes: 'Hủy giữ chỗ', no: 'Tiếp tục thanh toán', danger: true }))) return;
      M9.run(null, async () => { stop(); await M9.post(`/orders/${o.so_don}/cancel`, { sdt: o.sdt_khach, ly_do: 'Khách hủy giữ chỗ' }); M9.closeModal(ov); M9.toast('Đã hủy giữ chỗ'); });
    };
    check().catch(() => {});
  }

  /* ====================================================================
     TRANG KHÁCH
     ==================================================================== */
  VIEWS.home = {
    render: async (root) => {
      const courts = await M9.get('/courts');
      const c = M9.config;
      const ST = { FREE: ['free', 'Còn trống'], BOOKED: ['booked', 'Đã đặt'], PLAYING: ['playing', 'Đang chơi'], MAINTENANCE: ['maint', 'Bảo trì'], INACTIVE: ['maint', 'Ngừng hoạt động'] };
      root.innerHTML = `<div class="wrap">
        <section class="hero"><span class="eyebrow">Sân cầu lông &amp; Pickleball</span>
          <h1>Chất lượng – <em>Hiện đại</em> – Tiện nghi</h1>
          <p>Chọn sân, chọn giờ, thanh toán bằng QR và nhận vé điện tử ngay. Không cần tạo tài khoản.</p>
          <div class="actions mt-20"><button class="btn primary" data-act="go" data-r="book">Đặt sân ngay</button><button class="btn" data-act="go" data-r="lookup">Tra cứu đơn của tôi</button></div></section>
        <section><h2 class="sec-title">Tình trạng sân lúc này</h2>
          <div class="grid cols-4" id="home-grid">${courts.map((x) => { const [s, l] = ST[x.trang_thai] || ST.FREE; return `<button class="tile" data-state="${s}" data-act="go" data-r="book"><div class="t-top"><span class="t-num">${esc(x.so_hieu_san.replace(/^\D+/, '') || x.so_hieu_san)}</span><span class="t-tag ${x.hang === 'VIP' ? 'vip' : ''}">${x.mon === 'PICKLEBALL' ? 'Pickleball' : x.hang === 'VIP' ? 'VIP' : 'Cầu lông'}</span></div><span class="t-state">${l}</span><span class="t-sub">${x.gia_thap_diem ? vnd(x.gia_thap_diem) : '—'} – ${x.gia_cao_diem ? vnd(x.gia_cao_diem) : '—'}/giờ</span></button>`; }).join('')}</div>
          <p class="sub-text mt-10">Giá thấp điểm – cao điểm (hôm nay). Giá cuối tuần và ngày lễ có thể cao hơn, xem khi chọn giờ.</p></section>
        <section class="grid cols-3">
          <div class="card"><h3>Đặt nhanh</h3><p class="mt-10">Chọn nhiều sân, nhiều khung giờ trong cùng một đơn. Sân được giữ ${c.hold_min || 10} phút để bạn thanh toán.</p></div>
          <div class="card"><h3>Chính sách hủy</h3><p class="mt-10">Hủy trước giờ chơi ${c.huy_hoan_100_gio || 2} giờ: hoàn 100%. ${c.huy_hoan_muon ? `Muộn hơn: hoàn ${c.huy_hoan_muon}%.` : 'Muộn hơn: không hoàn tiền.'}</p></div>
          <div class="card"><h3>Liên hệ</h3><p class="mt-10">${esc(c.dia_chi || '')}<br>${c.sdt ? '☎ ' + esc(c.sdt) : ''}<br>${esc(c.email || '')}</p></div>
        </section></div>`;
    },
  };

  VIEWS.book = {
    render: async (root) => {
      M9.staffMode = false;
      await createMatrix(root, { staff: false, onContinue: (sel) => openCheckout(sel) });
    },
  };

  /* ====================================================================
     TRA CỨU ĐƠN (OTP)
     ==================================================================== */
  VIEWS.lookup = {
    render: async (root) => {
      const step1 = (msg) => {
        root.innerHTML = `<div class="wrap narrow"><div class="card"><h3>Tra cứu đơn đặt sân</h3>
          <p class="sub-text mt-10">Nhập số điện thoại hoặc email đã dùng khi đặt. Chúng tôi sẽ gửi mã OTP về email của đơn để xác thực.</p>
          <form class="form-grid" id="lk1" novalidate><label class="f full"><span>Số điện thoại hoặc email</span><input name="contact" required autocomplete="username" placeholder="09xxxxxxxx hoặc ten@email.com"></label>
          <p class="txt-err full" ${msg ? '' : 'hidden'}>${esc(msg || '')}</p><div class="actions right full"><button class="btn primary">Gửi mã OTP</button></div></form></div></div>`;
        $('#lk1').addEventListener('submit', (e) => {
          e.preventDefault();
          const contact = e.target.elements.contact.value.trim(), btn = $('button.primary', e.target);
          M9.run(btn, async () => { const r = await M9.post('/lookup/otp', { contact }); M9.toast(r.message, 'info'); step2(contact, r.dev_otp); });
        });
      };
      const step2 = (contact, devOtp) => {
        root.innerHTML = `<div class="wrap narrow"><div class="card"><h3>Nhập mã OTP</h3><p class="sub-text mt-10">Mã gồm 6 chữ số, có hiệu lực vài phút. Kiểm tra cả hộp thư rác.</p>
          ${devOtp ? `<p class="demo-box mt-10">Chế độ phát triển (chưa cấu hình email) – mã OTP: <b>${esc(devOtp)}</b></p>` : ''}
          <form class="form-grid" id="lk2" novalidate><label class="f full"><span>Mã OTP</span><input name="otp" required inputmode="numeric" maxlength="6" autocomplete="one-time-code"></label>
          <p class="txt-err full" hidden></p><div class="actions right full"><button type="button" class="btn" id="lk-back">Quay lại</button><button class="btn primary">Xác nhận</button></div></form></div></div>`;
        $('#lk-back').addEventListener('click', () => step1());
        $('#lk2').addEventListener('submit', (e) => {
          e.preventDefault();
          const err = $('.txt-err', e.target), btn = $('button.primary', e.target);
          btn.disabled = true;
          M9.post('/lookup/verify', { contact, otp: e.target.elements.otp.value }).then((r) => { M9.lookupToken = r.token; list(); })
            .catch((ex) => { err.textContent = ex.message; err.hidden = false; btn.disabled = false; });
        });
      };
      const list = async () => {
        let orders;
        try { orders = await M9.get('/lookup/orders', { token: M9.lookupToken }); } catch (e) { M9.lookupToken = null; return step1('Phiên tra cứu đã hết hạn, vui lòng xác thực lại'); }
        root.innerHTML = `<div class="wrap"><div class="row"><h3 class="flex-1">Đơn của bạn (${orders.length})</h3><button class="btn sm" data-act="lk-out">Thoát tra cứu</button></div>
          ${orders.length ? `<div class="grid cols-2">${orders.map((o) => `<button class="card order-card" data-act="lk-open" data-so="${esc(o.so_don)}"><div class="row"><b class="flex-1">${esc(o.so_don)}</b>${M9.stPill(o.trang_thai_don)}</div>
            ${o.lich.map((l) => `<div class="sub-text">${M9.lichText(l)}</div>`).join('')}<div class="row mt-10"><span>${vnd(o.phai_thu)}</span>${M9.payPill(o.trang_thai_thanh_toan)}</div></button>`).join('')}</div>` : '<div class="card">Chưa có đơn đặt sân nào.</div>'}</div>`;
        ACT['lk-open'] = (el) => M9.run(el, async () => showTicket(await M9.get(`/lookup/orders/${el.dataset.so}`, { token: M9.lookupToken }), { lookup: true, onChange: list }));
        ACT['lk-out'] = () => { M9.lookupToken = null; step1(); };
      };
      if (M9.lookupToken) list(); else step1();
    },
  };
})();
