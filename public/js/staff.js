(() => {
  'use strict';
  const { $, $$, esc, vnd, fmtDate, ACT, VIEWS } = M9;
  const isAdmin = () => M9.user && M9.user.vai_tro === 'ADMIN';
  const ACTIVE = ['CONFIRMED', 'CHECKED_IN'];
  const floor30 = (t) => { const m = M9.toMin(t); const f = m - (m % 30); return `${String(Math.floor(f / 60)).padStart(2, '0')}:${String(f % 60).padStart(2, '0')}`; };
  const addMin = (t, n) => { const m = M9.toMin(t) + n; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
  const shiftBanner = (s) => (s ? '' : `<div class="banner warn">Bạn chưa mở ca làm việc – cần mở ca trước khi thu tiền, bán hàng hoặc tạo đơn tại quầy. <button class="btn sm" data-act="go" data-r="s-shift">Mở ca</button></div>`);
  const table = (head, rows) => `<div class="tbl"><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows || `<tr><td colspan="${head.length}" class="txt-center sub-text">Không có dữ liệu</td></tr>`}</tbody></table></div>`;

  /* ====================================================================
     HÓA ĐƠN
     ==================================================================== */
  function receiptHtml(o) {
    const c = M9.config, E = esc, now = new Date();
    return `<div class="receipt"><div class="txt-center"><b class="rc-title">${E(c.ten_quan || 'Mini9 Court')}</b><div>${E(c.dia_chi || '')}</div><div>${E(c.sdt || '')}</div></div>
      <hr><div class="txt-center"><b>HÓA ĐƠN</b></div><div>Số HĐ: ${E(o.hoa_don ? o.hoa_don.so_hoa_don : '(tạm tính)')}</div><div>Mã đơn: ${E(o.so_don)}</div>
      <div>Ngày: ${now.toLocaleString('vi-VN')}</div><div>Khách: ${E(o.ten_khach || 'Khách lẻ')}</div><hr>
      ${o.lich.map((l) => `<div class="rc-line"><span>${E(l.ten_san)} ${l.tu}-${l.den} ${fmtDate(l.ngay)}</span><span>${vnd(l.thanh_tien)}</span></div>`).join('')}
      ${o.dich_vu.map((d) => `<div class="rc-line"><span>${E(d.ten_san_pham)} x${d.so_luong}</span><span>${vnd(d.thanh_tien)}</span></div>`).join('')}<hr>
      <div class="rc-line"><span>Tạm tính</span><span>${vnd(o.tong_tien)}</span></div>
      ${o.giam_gia > 0 ? `<div class="rc-line"><span>Giảm giá</span><span>-${vnd(o.giam_gia)}</span></div>` : ''}
      <div class="rc-line"><b>TỔNG CỘNG</b><b>${vnd(o.phai_thu)}</b></div>
      ${o.thanh_toan.filter((p) => p.trang_thai === 'SUCCESS').map((p) => `<div class="rc-line"><span>${M9.METHOD[p.phuong_thuc] || p.phuong_thuc}</span><span>${vnd(p.so_tien)}</span></div>${p.tien_thoi > 0 ? `<div class="rc-line"><span>Tiền thối</span><span>${vnd(p.tien_thoi)}</span></div>` : ''}`).join('')}
      ${o.con_phai_thu > 0 ? `<div class="rc-line"><b>Còn phải thu</b><b>${vnd(o.con_phai_thu)}</b></div>` : ''}<hr><div class="txt-center">Cảm ơn quý khách – Hẹn gặp lại!</div></div>`;
  }
  M9.printReceipt = (o) => {
    M9.print(receiptHtml(o));
    if (o.hoa_don) M9.post(`/pos/orders/${o.ma_don}/invoice/print`).catch(() => {});
  };

  /* ====================================================================
     CHI TIẾT ĐƠN (trung tâm thao tác của nhân viên)
     ==================================================================== */
  let products = null;
  const getProducts = async (force) => (products && !force ? products : (products = await M9.get('/pos/products')));

  function orderHtml(o) {
    const E = esc, active = ACTIVE.includes(o.trang_thai_don), open = active || o.trang_thai_don === 'HOLDING';
    const svcRows = o.dich_vu.map((d) => `<tr><td>${E(d.ten_san_pham)}${d.loai_san_pham === 'THUE_DO' ? ' <span class="pill muted">thuê</span>' : ''}</td><td>${d.so_luong}${d.loai_san_pham === 'THUE_DO' ? ` (đã trả ${d.so_luong_da_tra})` : ''}</td><td>${vnd(d.thanh_tien)}</td>
      <td class="nowrap">${open && d.loai_san_pham === 'THUE_DO' && d.so_luong_da_tra < d.so_luong ? `<button class="btn sm" data-act="od-return" data-dv="${d.ma_dich_vu_don}">Khách trả</button> ` : ''}${open ? `<button class="btn sm danger-o" data-act="od-rmsvc" data-dv="${d.ma_dich_vu_don}" aria-label="Xóa dịch vụ">✕</button>` : ''}</td></tr>`).join('');
    const prodOpts = products ? products.filter((p) => p.kha_dung > 0).map((p) => `<option value="${p.ma_san_pham}">${E(p.ten_san_pham)} – ${vnd(p.don_gia)} (còn ${p.kha_dung})</option>`).join('') : '';
    return `<div class="row"><h3 class="flex-1">${E(o.so_don)}</h3>${M9.stPill(o.trang_thai_don)} ${M9.payPill(o.trang_thai_thanh_toan)}<button class="btn sm" data-act="closeModal">Đóng</button></div>
      <div class="sub-text mt-10">${o.kenh_dat === 'ONLINE' ? 'Đặt online' : 'Đặt tại quầy'}${o.ma_dat_co_dinh ? ' · đặt cố định' : ''} · Khách: <b>${E(o.ten_khach || 'Khách lẻ')}</b> ${E(o.sdt_khach || '')} ${E(o.email_khach || '')}${o.gio_vao ? ` · vào ${o.gio_vao.slice(11, 16)}` : ''}${o.gio_ra ? ` · ra ${o.gio_ra.slice(11, 16)}` : ''}${o.ly_do_huy ? ` · lý do hủy: ${E(o.ly_do_huy)}` : ''}</div>
      ${o.lich.length ? `<div class="tk-sec"><b>Lịch chơi</b>${o.lich.map((l) => `<div class="kv"><span>${M9.lichText(l)}</span><span>${vnd(l.thanh_tien)}</span></div>`).join('')}</div>` : ''}
      ${o.lich_huy.length ? `<div class="tk-sec sub-text"><b>Đã hủy / nhả:</b> ${o.lich_huy.map((l) => `${E(l.ten_san)} ${l.tu}-${l.den} ${fmtDate(l.ngay)}`).join('; ')}</div>` : ''}
      <div class="tk-sec"><b>Dịch vụ</b>${o.dich_vu.length ? `<div class="tbl"><table><tbody>${svcRows}</tbody></table></div>` : '<div class="sub-text">Chưa có dịch vụ</div>'}
        ${open ? `<div class="row mt-10"><select id="od-prod" class="flex-1"><option value="">+ Thêm dịch vụ…</option>${prodOpts}</select><input id="od-qty" type="number" min="1" max="50" value="1" class="input-qty" aria-label="Số lượng"><button class="btn" data-act="od-addsvc">Thêm</button></div>` : ''}</div>
      <div class="tk-sec"><div class="kv"><span>Tạm tính</span><span>${vnd(o.tong_tien)}</span></div>${o.giam_gia > 0 ? `<div class="kv"><span>Giảm giá${o.ma_code ? ' (' + E(o.ma_code) + ')' : ''}</span><span>−${vnd(o.giam_gia)}</span></div>` : ''}
        <div class="kv strong"><span>Phải thu</span><span>${vnd(o.phai_thu)}</span></div><div class="kv"><span>Đã thu (ròng)</span><span>${vnd(o.da_thanh_toan)}</span></div>
        <div class="kv strong ${o.con_phai_thu > 0 ? 'txt-warn' : 'txt-ok'}"><span>Còn lại</span><span>${vnd(o.con_phai_thu)}</span></div>
        ${o.thanh_toan.length ? `<div class="sub-text mt-10">${o.thanh_toan.map((p) => `${M9.METHOD[p.phuong_thuc]} ${vnd(p.so_tien)} (${p.trang_thai === 'SUCCESS' ? 'đã nhận' : p.trang_thai === 'PENDING' ? 'đang chờ' : p.trang_thai === 'CANCELLED' ? 'đã hủy' : p.trang_thai})`).join(' · ')}</div>` : ''}
        ${o.hoan_tien.length ? `<div class="sub-text">Hoàn tiền: ${o.hoan_tien.map((h) => `${vnd(h.so_tien)} (${h.trang_thai === 'DONE' ? 'đã hoàn' : h.trang_thai === 'PENDING' ? 'chờ hoàn' : 'lỗi'})`).join(' · ')}</div>` : ''}</div>
      <div class="actions wrap-actions mt-15">
        ${o.trang_thai_don === 'CONFIRMED' ? '<button class="btn primary" data-act="od-checkin">Check-in</button>' : ''}
        ${open && o.con_phai_thu > 0 && o.trang_thai_don !== 'HOLDING' ? '<button class="btn primary" data-act="od-pay">Thu tiền</button>' : ''}
        ${o.trang_thai_don === 'CHECKED_IN' ? '<button class="btn" data-act="od-extend" data-m="30">+30 phút</button><button class="btn" data-act="od-extend" data-m="60">+1 giờ</button><button class="btn" data-act="od-move">Đổi sân</button><button class="btn accent" data-act="od-checkout">Trả sân</button>' : ''}
        ${o.trang_thai_don === 'CONFIRMED' ? '<button class="btn" data-act="od-extend" data-m="30">+30 phút</button><button class="btn" data-act="od-move">Đổi sân</button>' : ''}
        ${open && o.trang_thai_don !== 'HOLDING' ? '<button class="btn" data-act="od-discount">Giảm giá</button>' : ''}
        ${o.hoa_don || o.trang_thai_thanh_toan === 'PAID' ? '<button class="btn" data-act="od-print">In hóa đơn</button>' : '<button class="btn" data-act="od-print">In tạm tính</button>'}
        ${o.trang_thai_don === 'CONFIRMED' ? '<button class="btn danger-o" data-act="od-noshow">Vắng mặt</button>' : ''}
        ${['CONFIRMED', 'HOLDING'].includes(o.trang_thai_don) ? '<button class="btn danger-o" data-act="od-cancel">Hủy đơn</button>' : ''}
      </div>`;
  }

  async function openOrder(id, onClose) {
    const [o] = await Promise.all([M9.get(`/pos/orders/${id}`), getProducts()]);
    const cur = { o, ov: null };
    cur.ov = M9.modal('', { wide: true, onClose });
    cur.paint = () => M9.setModal(cur.ov, orderHtml(cur.o));
    cur.set = (x) => { cur.o = x; cur.paint(); };
    M9.cur = cur;
    cur.paint();
    return cur;
  }
  M9.openOrder = openOrder;

  const oact = (el, path, body, msg) => M9.run(el, async () => {
    const cur = M9.cur, r = await M9.post(`/pos/orders/${cur.o.ma_don}${path}`, body);
    cur.set(r);
    if (msg) M9.toast(msg);
    return r;
  });

  ACT['od-checkin'] = (el) => oact(el, '/checkin', {}, 'Đã check-in, bắt đầu tính giờ');
  ACT['od-extend'] = (el) => oact(el, '/extend', { phut: Number(el.dataset.m) }, 'Đã gia hạn');
  ACT['od-noshow'] = async (el) => { if (await M9.confirm('Đánh dấu khách vắng mặt và nhả sân? Tiền đã thu (nếu có) sẽ không hoàn lại.', { danger: true, yes: 'Vắng mặt' })) oact(el, '/no-show', {}, 'Đã đánh dấu vắng mặt'); };
  ACT['od-addsvc'] = (el) => {
    const id = Number($('#od-prod').value), qty = Number($('#od-qty').value);
    if (!id) return M9.toast('Chọn dịch vụ cần thêm', 'warn');
    oact(el, '/services', { ma_san_pham: id, so_luong: qty }, 'Đã thêm dịch vụ').then(() => getProducts(true).then(() => M9.cur.paint()));
  };
  ACT['od-rmsvc'] = async (el) => {
    if (!(await M9.confirm('Xóa dịch vụ này khỏi đơn? Hàng bán sẽ được hoàn lại kho.', { danger: true, yes: 'Xóa' }))) return;
    M9.run(el, async () => { const cur = M9.cur; cur.set(await M9.del(`/pos/orders/${cur.o.ma_don}/services/${el.dataset.dv}`)); getProducts(true); });
  };
  ACT['od-return'] = (el) => oact(el, `/services/${el.dataset.dv}/return`, {}, 'Đã nhận lại đồ thuê');
  ACT['od-print'] = () => M9.printReceipt(M9.cur.o);

  ACT['od-move'] = async () => {
    const cur = M9.cur, courts = await M9.get('/courts');
    M9.form('Đổi sân', [{ k: 'ma_san', label: 'Chuyển các khung giờ chưa chơi sang sân', type: 'select', num: true, req: true, opts: courts.map((c) => ({ v: c.ma_san, l: `${c.ten_san} (${c.ten_loai})` })) }],
      { submit: 'Đổi sân', note: 'Giá sẽ được tính lại theo sân mới. Hệ thống từ chối nếu sân mới đã có người đặt.', onSubmit: async (v) => { cur.set(await M9.post(`/pos/orders/${cur.o.ma_don}/move`, { ma_san: v.ma_san })); } })
      .then((r) => r && M9.toast('Đã đổi sân'));
  };

  ACT['od-discount'] = () => {
    const cur = M9.cur;
    const fields = [{ k: 'ma_code', label: 'Mã giảm giá', placeholder: 'VD: ONLINE10' }];
    if (isAdmin()) fields.push({ k: 'so_tien', label: 'Hoặc giảm thủ công (đồng)', type: 'number', min: 0 }, { k: 'ly_do', label: 'Lý do giảm thủ công' });
    M9.form('Giảm giá đơn ' + cur.o.so_don, fields, {
      submit: 'Áp dụng', note: isAdmin() ? 'Nhập mã giảm giá, hoặc để trống mã và nhập số tiền giảm (có ghi nhật ký).' : 'Nhân viên chỉ được dùng mã giảm giá. Giảm thủ công cần quản lý.',
      onSubmit: async (v) => {
        if (!v.ma_code && !(isAdmin() && v.so_tien != null)) throw new Error('Nhập mã giảm giá' + (isAdmin() ? ' hoặc số tiền giảm' : ''));
        cur.set(await M9.post(`/pos/orders/${cur.o.ma_don}/discount`, { ma_code: v.ma_code, so_tien: v.so_tien, ly_do: v.ly_do }));
      },
    }).then((r) => r && M9.toast('Đã cập nhật giảm giá'));
  };

  ACT['od-cancel'] = () => {
    const cur = M9.cur, p = cur.o.chinh_sach_huy;
    const fields = [{ k: 'ly_do', label: 'Lý do hủy', req: true }];
    if (isAdmin() && cur.o.da_thanh_toan > 0) fields.push({ k: 'hoan', label: `Tỷ lệ hoàn tiền % (để trống = theo chính sách ${p ? p.hoan_phan_tram : 0}%)`, type: 'number', min: 0, max: 100 });
    M9.form('Hủy đơn ' + cur.o.so_don, fields, {
      submit: 'Hủy đơn', danger: true,
      note: cur.o.da_thanh_toan > 0 ? `Đã thu ${vnd(cur.o.da_thanh_toan)}. ${isAdmin() ? '' : `Theo chính sách sẽ tạo yêu cầu hoàn <b>${p ? p.hoan_phan_tram : 0}%</b>.`}` : '',
      onSubmit: async (v) => {
        const r = await M9.post(`/pos/orders/${cur.o.ma_don}/cancel`, { ly_do: v.ly_do, hoan_phan_tram: v.hoan === null || v.hoan === undefined ? undefined : v.hoan });
        cur.set(r.order); return r;
      },
    }).then((r) => r && M9.toast(`Đã hủy đơn${r.so_tien_hoan ? `, tạo yêu cầu hoàn ${vnd(r.so_tien_hoan)} (xem mục Hoàn tiền)` : ''}`));
  };

  ACT['od-checkout'] = async (el) => {
    const cur = M9.cur;
    const msg = cur.o.con_phai_thu > 0
      ? 'Trả sân ngay bây giờ? Đơn chưa thanh toán đủ nên sẽ <b>tính tiền theo thời gian đã chơi</b> và nhả phần giờ còn lại.'
      : 'Xác nhận khách đã trả sân?';
    if (!(await M9.confirm(msg, { yes: 'Trả sân' }))) return;
    M9.run(el, async () => {
      const r = await M9.post(`/pos/orders/${cur.o.ma_don}/checkout`, {});
      cur.set(r);
      if (r.con_phai_thu > 0) { M9.toast(`Cần thu thêm ${vnd(r.con_phai_thu)} để hoàn tất`, 'warn'); ACT['od-pay'](); }
      else M9.toast('Đã trả sân, đơn hoàn thành');
    });
  };

  ACT['od-pay'] = () => {
    const cur = M9.cur, con = cur.o.con_phai_thu;
    M9.form('Thu tiền đơn ' + cur.o.so_don, [
      { k: 'phuong_thuc', label: 'Hình thức', type: 'select', value: 'CASH', opts: [{ v: 'CASH', l: 'Tiền mặt' }, { v: 'TRANSFER', l: 'Chuyển khoản (đã nhận được tiền)' }, { v: 'QR', l: 'Mã QR PayOS (khách quét tại quầy)' }] },
      { k: 'so_tien', label: `Số tiền thu (còn lại ${vnd(con)})`, type: 'number', min: 1, max: con, value: con, req: true },
      { k: 'tien_khach_dua', label: 'Tiền khách đưa (tiền mặt)', type: 'number', min: 0, value: con },
      { k: 'n', type: 'note', html: '<b id="chg" class="txt-ok"></b>' },
    ], {
      submit: 'Xác nhận thu',
      onOpen: (form) => {
        const upd = () => { const el = form.elements, cash = el.phuong_thuc.value === 'CASH', g = Number(el.tien_khach_dua.value) - Number(el.so_tien.value); $('#chg', form).textContent = cash && g >= 0 ? `Tiền thối: ${vnd(g)}` : ''; el.tien_khach_dua.closest('label').hidden = !cash; };
        form.addEventListener('input', upd); form.addEventListener('change', upd); upd();
      },
      onSubmit: async (v) => {
        if (v.phuong_thuc === 'QR') { const q = await M9.post(`/pos/orders/${cur.o.ma_don}/pay-qr`, { so_tien: v.so_tien }); return { qr: q }; }
        const r = await M9.post(`/pos/orders/${cur.o.ma_don}/pay`, { phuong_thuc: v.phuong_thuc, so_tien: v.so_tien, tien_khach_dua: v.phuong_thuc === 'CASH' ? v.tien_khach_dua : undefined });
        cur.set(r); return { done: true };
      },
    }).then((r) => {
      if (!r) return;
      if (r.qr) return showCounterQr(r.qr);
      M9.toast(cur.o.trang_thai_don === 'COMPLETED' ? 'Đã thanh toán đủ, đơn hoàn thành' : cur.o.con_phai_thu <= 0 ? 'Đã thanh toán đủ' : 'Đã ghi nhận thanh toán');
      if (cur.o.con_phai_thu <= 0 && cur.o.hoa_don && cur.o.trang_thai_don === 'COMPLETED') M9.printReceipt(cur.o);
    });
  };

  function showCounterQr(q) {
    const cur = M9.cur;
    let poll;
    const img = q.qr_image_url ? `<img class="pay-qr" src="${esc(q.qr_image_url)}" width="240" height="240" alt="QR">` : `<img class="pay-qr" src="${q.qr_data_url}" width="240" height="240" alt="QR">`;
    const ov = M9.modal(`<div class="txt-center"><h3>Khách quét mã để thanh toán</h3>${img}<div class="total-price mt-10">${vnd(q.amount)}</div><p class="sub-text" id="cq-msg">Đang chờ ngân hàng xác nhận…</p>
      ${q.mock ? '<button class="btn mt-10" data-act="cq-mock">Giả lập: đã nhận tiền (demo)</button>' : ''}<div class="actions center mt-10"><button class="btn" data-act="cq-close">Đóng</button></div></div>`, { onClose: () => clearInterval(poll) });
    const check = async () => {
      const x = await M9.get(`/pos/orders/${cur.o.ma_don}`);
      if (x.thanh_toan.some((p) => p.ma_thanh_toan === q.ma_thanh_toan && p.trang_thai === 'SUCCESS')) {
        clearInterval(poll); cur.set(x); M9.closeModal(ov); M9.toast('Đã nhận tiền qua QR');
        if (x.con_phai_thu <= 0 && x.hoa_don) M9.printReceipt(x);
      }
    };
    poll = setInterval(() => check().catch(() => {}), 3000);
    ACT['cq-close'] = () => M9.closeModal(ov);
    ACT['cq-mock'] = (el) => M9.run(el, async () => { await M9.post(`/pos/orders/${cur.o.ma_don}/mock-pay`); await check(); });
  }

  /* ====================================================================
     SƠ ĐỒ SÂN
     ==================================================================== */
  const FST = { FREE: ['free', 'Còn trống'], BOOKED: ['booked', 'Đã đặt'], PLAYING: ['playing', 'Đang chơi'], MAINTENANCE: ['maint', 'Bảo trì'], INACTIVE: ['maint', 'Ngừng hoạt động'] };

  VIEWS['s-floor'] = {
    role: 'staff',
    render: async (root) => {
      root.innerHTML = `<div class="wrap"><form class="card row" id="scan" novalidate><label class="f flex-1 inline"><span class="sr">Mã đơn</span><input name="code" placeholder="Quét hoặc nhập mã đơn (VD: MN261105-01000) rồi Enter" autocomplete="off"></label><button class="btn primary">Mở đơn</button></form><div id="floor-body"><div class="loading">Đang tải…</div></div></div>`;
      $('#scan').addEventListener('submit', (e) => {
        e.preventDefault();
        const code = e.target.elements.code.value.trim();
        if (!code) return;
        M9.run(null, async () => { const o = await M9.get(`/pos/orders/by-code/${encodeURIComponent(code)}`); e.target.elements.code.value = ''; openOrder(o.ma_don, draw); });
      });
      async function draw() {
        const [floor, dash, shift] = await Promise.all([M9.get('/pos/floor'), M9.get('/pos/dashboard'), M9.get('/pos/shift')]);
        const body = $('#floor-body');
        if (!body) return;
        body.innerHTML = `${shiftBanner(shift)}
          <div class="kpis"><div class="card kpi"><span class="sub-text">Đơn hôm nay</span><b>${dash.hom_nay.don_hom_nay}</b></div><div class="card kpi"><span class="sub-text">Thu hôm nay</span><b>${vnd(dash.hom_nay.thu_hom_nay)}</b></div>
            <button class="card kpi btn-card" data-act="go" data-r="s-refunds"><span class="sub-text">Hoàn tiền chờ xử lý</span><b class="${dash.hoan_cho.n ? 'txt-warn' : ''}">${dash.hoan_cho.n}</b></button></div>
          <div class="grid cols-4">${floor.map((c) => { const [s, l] = FST[c.st] || FST.FREE; return `<button class="tile" data-state="${s}" data-act="fl-tile" data-st="${c.st}" data-id="${c.ma_don || ''}" data-san="${c.ma_san}">
            <div class="t-top"><span class="t-num">${esc(c.so_hieu_san.replace(/^\D+/, '') || c.so_hieu_san)}</span><span class="t-tag ${c.hang === 'VIP' ? 'vip' : ''}">${c.mon === 'PICKLEBALL' ? 'Pickleball' : c.hang === 'VIP' ? 'VIP' : 'Cầu lông'}</span></div>
            <span class="t-state">${l}${c.ten_khach ? ' · ' + esc(c.ten_khach) : ''}</span><span class="t-sub">${c.den_luc ? 'đến ' + c.den_luc : ''}${!c.den_luc && c.ke_tiep ? 'kế tiếp ' + c.ke_tiep : ''}${c.pay === 'PAID' ? ' · đã TT' : c.so_don ? ' · chưa TT' : ''}</span></button>`; }).join('')}</div>
          ${dash.no_show.length ? `<div class="card"><h3>Khách quá giờ chưa check-in</h3>${table(['Mã đơn', 'Khách', 'Giờ chơi', 'Trễ', ''], dash.no_show.map((n) => `<tr><td>${esc(n.so_don)}</td><td>${esc(n.ten_khach || '')} ${esc(n.sdt_khach || '')}</td><td>${n.bat_dau.slice(11, 16)}</td><td>${n.phut_tre}'</td><td><button class="btn sm" data-act="fl-open" data-id="${n.ma_don}">Mở đơn</button></td></tr>`).join(''))}</div>` : ''}
          ${dash.dang_choi_chua_tt.length ? `<div class="card"><h3>Đang chơi, chưa thanh toán đủ</h3>${table(['Mã đơn', 'Khách', 'Còn lại', ''], dash.dang_choi_chua_tt.map((n) => `<tr><td>${esc(n.so_don)}</td><td>${esc(n.ten_khach || '')}</td><td>${vnd(n.con_phai_thu)}</td><td><button class="btn sm" data-act="fl-open" data-id="${n.ma_don}">Mở đơn</button></td></tr>`).join(''))}</div>` : ''}
          ${dash.sap_het_hang.length ? `<div class="banner warn">Sắp hết hàng: ${dash.sap_het_hang.map((p) => `${esc(p.ten_san_pham)} (còn ${p.kha_dung} ${esc(p.don_vi_tinh)})`).join(', ')}</div>` : ''}`;
      }
      M9.drawFloor = draw;
      await draw();
      M9.every(15000, draw);
    },
  };

  ACT['fl-open'] = (el) => M9.run(el, () => openOrder(el.dataset.id, M9.drawFloor));
  ACT['fl-tile'] = (el) => M9.run(null, async () => {
    const st = el.dataset.st;
    if (el.dataset.id) return openOrder(el.dataset.id, M9.drawFloor);
    if (st === 'MAINTENANCE' || st === 'INACTIVE') return M9.toast('Sân này đang bảo trì hoặc ngừng hoạt động', 'warn');
    const [g, shift] = await Promise.all([M9.get(`/pos/grid?ngay=${M9.today()}`), M9.get('/pos/shift')]);
    if (!shift) return M9.toast('Hãy mở ca làm việc trước khi nhận sân', 'warn');
    const start = floor30(g.now.t);
    M9.form('Nhận sân cho khách vãng lai', [
      { k: 'ten', label: 'Tên khách (không bắt buộc)', maxlength: 100 }, { k: 'sdt', label: 'Số điện thoại (không bắt buộc)', inputmode: 'tel', maxlength: 12 },
      { k: 'phut', label: `Thời lượng (bắt đầu ${start})`, type: 'select', num: true, value: 60, opts: [{ v: 60, l: '1 giờ' }, { v: 90, l: '1 giờ 30' }, { v: 120, l: '2 giờ' }, { v: 180, l: '3 giờ' }] },
      { k: 'ma_code', label: 'Mã giảm giá' }, { k: 'checkin', label: 'Bắt đầu chơi ngay (check-in)', type: 'checkbox', value: true },
    ], {
      submit: 'Nhận sân',
      onSubmit: (v) => M9.post('/pos/orders', { khach: { ten: v.ten, sdt: v.sdt }, slots: [{ ma_san: Number(el.dataset.san), ngay: g.now.d, tu: start, den: addMin(start, v.phut) }], checkin: v.checkin, ma_code: v.ma_code || undefined }),
    }).then((o) => { if (o) { M9.toast('Đã nhận sân'); openOrder(o.ma_don, M9.drawFloor); M9.drawFloor(); } });
  });

  /* ====================================================================
     ĐẶT SÂN TẠI QUẦY
     ==================================================================== */
  VIEWS['s-book'] = {
    role: 'staff',
    render: async (root) => {
      M9.staffMode = true;
      await M9.createMatrix(root, { staff: true, onContinue: (sel) => {
        M9.form('Tạo đơn đặt sân tại quầy', [
          { k: 'ten', label: 'Họ tên khách *', req: true, maxlength: 100 }, { k: 'sdt', label: 'Số điện thoại', inputmode: 'tel', maxlength: 12 },
          { k: 'email', label: 'Email (để gửi vé, không bắt buộc)', type: 'email' }, { k: 'ma_code', label: 'Mã giảm giá' },
          { k: 'ghi_chu', label: 'Ghi chú', type: 'textarea', max: 500 },
          ...(M9.mx.st.ngay === M9.today() ? [{ k: 'checkin', label: 'Khách đã đến, check-in ngay', type: 'checkbox' }] : []),
        ], {
          submit: 'Tạo đơn', wide: true, note: sel.lines.map(esc).join(' · ') + ` · tạm tính ${vnd(sel.total)}`,
          onSubmit: (v) => M9.post('/pos/orders', { khach: { ten: v.ten, sdt: v.sdt, email: v.email }, slots: sel.slots, ma_code: v.ma_code || undefined, ghi_chu: v.ghi_chu, checkin: !!v.checkin }),
        }).then((o) => { if (o) { M9.mx.clear(); M9.toast('Đã tạo đơn ' + o.so_don); openOrder(o.ma_don, () => M9.mx.reload()); } });
      } });
    },
  };
  ACT['mx-order'] = (el) => M9.run(el, () => openOrder(el.dataset.id, () => M9.mx.reload()));

  /* ====================================================================
     DANH SÁCH ĐƠN
     ==================================================================== */
  VIEWS['s-orders'] = {
    role: 'staff',
    render: async (root) => {
      root.innerHTML = `<div class="wrap"><div class="card row"><label class="f flex-1 inline"><span class="sr">Tìm</span><input id="so-q" placeholder="Tìm mã đơn, tên, số điện thoại" data-input="so-filter"></label>
        <select id="so-tt" data-change="so-filter" aria-label="Trạng thái"><option value="">Mọi trạng thái</option><option value="HOLDING">Đang giữ chỗ</option><option value="CONFIRMED">Đã xác nhận</option><option value="CHECKED_IN">Đang chơi</option><option value="COMPLETED">Hoàn thành</option><option value="CANCELLED">Đã hủy</option><option value="EXPIRED">Hết hạn</option><option value="NO_SHOW">Vắng mặt</option></select>
        <input type="date" id="so-d" data-change="so-filter" aria-label="Ngày"><button class="btn" data-act="so-reset">Xóa lọc</button></div><div id="so-list"><div class="loading">Đang tải…</div></div></div>`;
      const load = async () => {
        const qs = new URLSearchParams({ q: $('#so-q').value, tt: $('#so-tt').value, ngay: $('#so-d').value });
        const list = await M9.get('/pos/orders?' + qs);
        $('#so-list').innerHTML = table(['Mã đơn', 'Khách', 'Giờ chơi', 'Trạng thái', 'Thanh toán', 'Phải thu', 'Còn lại'], list.map((o) => `<tr class="clickable" data-act="so-open" data-id="${o.ma_don}"><td><b>${esc(o.so_don)}</b><div class="sub-text">${o.kenh_dat === 'ONLINE' ? 'Online' : 'Quầy'}${o.loai_don === 'BAN_DICH_VU' ? ' · bán lẻ' : ''}</div></td>
          <td>${esc(o.ten_khach || '')}<div class="sub-text">${esc(o.sdt_khach || '')}</div></td><td>${o.bat_dau ? M9.fmtDT(o.bat_dau) : '—'}</td><td>${M9.stPill(o.trang_thai_don)}</td><td>${M9.payPill(o.trang_thai_thanh_toan)}</td><td>${vnd(o.phai_thu)}</td><td class="${o.con_phai_thu > 0 ? 'txt-warn' : ''}">${vnd(o.con_phai_thu)}</td></tr>`).join(''));
      };
      M9.reloadOrders = load;
      ACT['so-filter'] = M9.debounce(() => M9.run(null, load), 300);
      ACT['so-reset'] = () => { $('#so-q').value = ''; $('#so-tt').value = ''; $('#so-d').value = ''; M9.run(null, load); };
      await load();
    },
  };
  ACT['so-open'] = (el) => M9.run(null, () => openOrder(el.dataset.id, M9.reloadOrders));

  /* ====================================================================
     BÁN HÀNG LẺ
     ==================================================================== */
  VIEWS['s-sell'] = {
    role: 'staff',
    render: async (root) => {
      const [list, shift] = await Promise.all([M9.get('/pos/products'), M9.get('/pos/shift')]);
      const items = list.filter((p) => p.loai_san_pham !== 'THUE_DO' && p.kha_dung > 0);
      const cart = new Map();
      const total = () => [...cart].reduce((a, [id, q]) => a + q * items.find((p) => p.ma_san_pham === id).don_gia, 0);
      const draw = () => {
        $('#cart').innerHTML = cart.size ? `${[...cart].map(([id, q]) => { const p = items.find((x) => x.ma_san_pham === id); return `<div class="cart-line"><span class="flex-1">${esc(p.ten_san_pham)}<div class="sub-text">${vnd(p.don_gia)}</div></span>
          <button class="btn sm" data-act="sl-dec" data-id="${id}" aria-label="Giảm">−</button><b>${q}</b><button class="btn sm" data-act="sl-add" data-id="${id}" aria-label="Tăng">+</button><span class="cart-sum">${vnd(q * p.don_gia)}</span></div>`; }).join('')}
          <div class="kv strong"><span>Tổng cộng</span><span class="total-price">${vnd(total())}</span></div>` : '<div class="sub-text">Chọn sản phẩm bên trái để thêm vào giỏ.</div>';
        const t = $('#sl-given'); if (t && !t.dataset.touched) t.value = total();
        const chg = Number($('#sl-given').value) - total();
        $('#sl-chg').textContent = $('#sl-method').value === 'CASH' && cart.size && chg >= 0 ? `Tiền thối: ${vnd(chg)}` : '';
      };
      root.innerHTML = `<div class="wrap">${shiftBanner(shift)}<div class="sell-grid"><div><h3 class="sec-title">Sản phẩm</h3><div class="grid cols-3">${items.map((p) => `<button class="card prod" data-act="sl-add" data-id="${p.ma_san_pham}"><b>${esc(p.ten_san_pham)}</b><span>${vnd(p.don_gia)}</span><span class="sub-text">còn ${p.kha_dung} ${esc(p.don_vi_tinh)}</span></button>`).join('')}</div></div>
        <div class="card"><h3>Giỏ hàng</h3><div id="cart"></div><div class="form-list"><input id="sl-name" placeholder="Tên khách (không bắt buộc)" maxlength="100"><input id="sl-code" placeholder="Mã giảm giá" maxlength="30">
          <select id="sl-method" data-change="sl-calc"><option value="CASH">Tiền mặt</option><option value="TRANSFER">Chuyển khoản</option></select><input id="sl-given" type="number" min="0" placeholder="Tiền khách đưa" data-input="sl-touch"><b id="sl-chg" class="txt-ok"></b>
          <button class="btn primary block" data-act="sl-pay"${shift ? '' : ' disabled'}>Thanh toán &amp; in hóa đơn</button><button class="btn block" data-act="sl-clear">Xóa giỏ</button></div></div></div></div>`;
      ACT['sl-add'] = (el) => { const id = Number(el.dataset.id), p = items.find((x) => x.ma_san_pham === id), q = (cart.get(id) || 0) + 1; if (q > p.kha_dung) return M9.toast('Vượt quá tồn kho', 'warn'); cart.set(id, q); draw(); };
      ACT['sl-dec'] = (el) => { const id = Number(el.dataset.id), q = (cart.get(id) || 0) - 1; if (q <= 0) cart.delete(id); else cart.set(id, q); draw(); };
      ACT['sl-clear'] = () => { cart.clear(); draw(); };
      ACT['sl-calc'] = draw;
      ACT['sl-touch'] = (el) => { el.dataset.touched = '1'; draw(); };
      ACT['sl-pay'] = (el) => {
        if (!cart.size) return M9.toast('Giỏ hàng trống', 'warn');
        M9.run(el, async () => {
          const method = $('#sl-method').value;
          const o = await M9.post('/pos/sales', { items: [...cart].map(([id, q]) => ({ ma_san_pham: id, so_luong: q })), ten_khach: $('#sl-name').value, ma_code: $('#sl-code').value || undefined, phuong_thuc: method, tien_khach_dua: method === 'CASH' ? Number($('#sl-given').value) || undefined : undefined });
          M9.toast(`Đã bán ${vnd(o.phai_thu)}`);
          M9.printReceipt(o);
          cart.clear(); VIEWS['s-sell'].render(root);
        });
      };
      draw();
    },
  };

  /* ====================================================================
     ĐẶT CỐ ĐỊNH
     ==================================================================== */
  VIEWS['s-recurring'] = {
    role: 'staff',
    render: async (root) => {
      const load = async () => {
        const list = await M9.get('/pos/recurring');
        $('#rc-list').innerHTML = table(['Khách', 'Sân', 'Lịch', 'Thời gian áp dụng', 'Trạng thái', ''], list.map((r) => `<tr><td>${esc(r.ten_khach)}<div class="sub-text">${esc(r.sdt_khach)}</div></td><td>${esc(r.ten_san)}</td><td>${r.thu_trong_tuan === 7 ? 'Chủ nhật' : 'Thứ ' + (r.thu_trong_tuan + 1)} ${r.tu}–${r.den}</td>
          <td>${fmtDate(r.tu_ngay)} → ${r.den_ngay ? fmtDate(r.den_ngay) : 'không giới hạn'}</td><td>${M9.pill({ ACTIVE: ['Đang chạy', 'ok'], PAUSED: ['Tạm dừng', 'warn'], ENDED: ['Đã kết thúc', 'muted'] }, r.trang_thai)}</td>
          <td class="nowrap">${r.trang_thai === 'ACTIVE' ? `<button class="btn sm" data-act="rc-set" data-id="${r.ma_dat_co_dinh}" data-s="PAUSED">Tạm dừng</button> ` : ''}${r.trang_thai === 'PAUSED' ? `<button class="btn sm" data-act="rc-set" data-id="${r.ma_dat_co_dinh}" data-s="ACTIVE">Tiếp tục</button> ` : ''}${r.trang_thai !== 'ENDED' ? `<button class="btn sm danger-o" data-act="rc-set" data-id="${r.ma_dat_co_dinh}" data-s="ENDED">Kết thúc</button>` : ''}</td></tr>`).join(''));
      };
      root.innerHTML = `<div class="wrap"><div class="row"><p class="sub-text flex-1">Khách quen đặt cố định mỗi tuần. Hệ thống tự tạo đơn cho 4 tuần tới và bỏ qua các ngày sân đã bị đặt hoặc bảo trì.</p><button class="btn primary" data-act="rc-new">+ Thêm lịch cố định</button></div><div id="rc-list"></div></div>`;
      ACT['rc-set'] = async (el) => { if (el.dataset.s === 'ENDED' && !(await M9.confirm('Kết thúc lịch cố định này? Các đơn đã tạo vẫn giữ nguyên.', { danger: true }))) return; M9.run(el, async () => { await M9.post(`/pos/recurring/${el.dataset.id}/status`, { trang_thai: el.dataset.s }); load(); }); };
      ACT['rc-new'] = async () => {
        const courts = await M9.get('/courts');
        M9.form('Thêm lịch đặt cố định', [
          { k: 'ten_khach', label: 'Họ tên *', req: true }, { k: 'sdt_khach', label: 'Số điện thoại *', req: true, inputmode: 'tel' }, { k: 'email_khach', label: 'Email (không bắt buộc)', type: 'email' },
          { k: 'ma_san', label: 'Sân', type: 'select', num: true, req: true, opts: courts.map((c) => ({ v: c.ma_san, l: c.ten_san })) },
          { k: 'thu_trong_tuan', label: 'Thứ trong tuần', type: 'select', num: true, value: 2, opts: [1, 2, 3, 4, 5, 6].map((d) => ({ v: d, l: 'Thứ ' + (d + 1) })).concat([{ v: 7, l: 'Chủ nhật' }]) },
          { k: 'tu', label: 'Từ giờ', type: 'time', step: 1800, req: true, value: '19:00' }, { k: 'den', label: 'Đến giờ', type: 'time', step: 1800, req: true, value: '21:00' },
          { k: 'tu_ngay', label: 'Từ ngày', type: 'date', req: true, value: M9.today() }, { k: 'den_ngay', label: 'Đến ngày (bỏ trống = không giới hạn)', type: 'date' }, { k: 'ghi_chu', label: 'Ghi chú' },
        ], { wide: true, submit: 'Tạo lịch', onSubmit: (v) => M9.post('/pos/recurring', v) }).then((r) => {
          if (!r) return;
          M9.toast(`Đã tạo lịch, sinh ${r.tao} đơn`);
          if (r.bo_qua && r.bo_qua.length) M9.confirm(`Có ${r.bo_qua.length} ngày không đặt được:<br>${r.bo_qua.slice(0, 8).map((x) => `${fmtDate(x.ngay)}: ${esc(x.ly_do)}`).join('<br>')}`, { title: 'Một số ngày bị bỏ qua', yes: 'Đã hiểu', no: 'Đóng' });
          load();
        });
      };
      await load();
    },
  };

  /* ====================================================================
     HOÀN TIỀN
     ==================================================================== */
  VIEWS['s-refunds'] = {
    role: 'staff',
    render: async (root) => {
      let tt = 'PENDING';
      const load = async () => {
        const list = await M9.get('/pos/refunds?tt=' + tt);
        $('#rf-list').innerHTML = table(['Đơn', 'Khách', 'Số tiền', 'Hình thức', 'Lý do', 'Trạng thái', ''], list.map((r) => `<tr><td><b>${esc(r.so_don)}</b></td><td>${esc(r.ten_khach || '')}<div class="sub-text">${esc(r.sdt_khach || '')}</div></td><td><b>${vnd(r.so_tien)}</b></td><td>${M9.METHOD[r.phuong_thuc]}</td><td>${esc(r.ly_do)}</td>
          <td>${M9.pill({ PENDING: ['Chờ hoàn', 'warn'], DONE: ['Đã hoàn', 'ok'], FAILED: ['Không hoàn được', 'bad'] }, r.trang_thai)}${r.ma_giao_dich_hoan ? `<div class="sub-text">${esc(r.ma_giao_dich_hoan)}</div>` : ''}</td>
          <td class="nowrap">${r.trang_thai === 'PENDING' ? `<button class="btn sm primary" data-act="rf-done" data-id="${r.ma_hoan_tien}" data-pt="${r.phuong_thuc}">Đã hoàn tiền</button> <button class="btn sm danger-o" data-act="rf-fail" data-id="${r.ma_hoan_tien}">Lỗi</button>` : ''}</td></tr>`).join(''));
      };
      root.innerHTML = `<div class="wrap"><div class="chips"><button class="chip on" data-act="rf-tab" data-t="PENDING">Chờ xử lý</button><button class="chip" data-act="rf-tab" data-t="DONE">Đã hoàn</button><button class="chip" data-act="rf-tab" data-t="FAILED">Không hoàn được</button></div>
        <p class="sub-text">Hoàn tiền mặt: đưa tiền cho khách rồi bấm "Đã hoàn tiền" (tính vào ca của bạn). Hoàn chuyển khoản: chuyển tiền từ tài khoản quán rồi nhập mã giao dịch.</p><div id="rf-list"></div></div>`;
      ACT['rf-tab'] = (el) => { tt = el.dataset.t; $$('.chip', root).forEach((c) => c.classList.toggle('on', c === el)); M9.run(null, load); };
      ACT['rf-done'] = (el) => {
        const cash = el.dataset.pt === 'CASH';
        M9.form('Xác nhận đã hoàn tiền', cash ? [{ k: 'n', type: 'note', html: 'Xác nhận bạn đã đưa tiền mặt cho khách.' }] : [{ k: 'ma_giao_dich_hoan', label: 'Mã giao dịch chuyển khoản (nếu có)' }],
          { submit: 'Đã hoàn tiền', onSubmit: (v) => M9.post(`/pos/refunds/${el.dataset.id}/complete`, { ma_giao_dich_hoan: v.ma_giao_dich_hoan || undefined }) }).then((r) => { if (r) { M9.toast('Đã ghi nhận hoàn tiền'); load(); } });
      };
      ACT['rf-fail'] = async (el) => { if (await M9.confirm('Đánh dấu yêu cầu này là không hoàn được?', { danger: true })) M9.run(el, async () => { await M9.post(`/pos/refunds/${el.dataset.id}/fail`); load(); }); };
      await load();
    },
  };

  /* ====================================================================
     CA LÀM VIỆC
     ==================================================================== */
  VIEWS['s-shift'] = {
    role: 'staff',
    render: async (root) => {
      const s = await M9.get('/pos/shift');
      const hist = isAdmin() ? await M9.get('/admin/shifts') : [];
      const chip = (n) => `<span class="${n === 0 ? 'txt-ok' : n < 0 ? 'txt-bad' : 'txt-warn'}">${n > 0 ? '+' : ''}${vnd(n)}</span>`;
      root.innerHTML = `<div class="wrap narrow">${s ? `<div class="card"><h3>Ca đang mở</h3><p class="sub-text">Mở lúc ${M9.fmtDT(s.mo_luc)} · ${esc(s.ho_ten)}</p>
        <div class="tk-sec"><div class="kv"><span>Tiền đầu ca</span><span>${vnd(s.tien_dau_ca)}</span></div><div class="kv"><span>Thu tiền mặt</span><span>${vnd(s.thu_tien_mat)}</span></div><div class="kv"><span>Thu chuyển khoản / QR</span><span>${vnd(s.thu_chuyen_khoan_qr)}</span></div>
        <div class="kv"><span>Hoàn tiền mặt</span><span>−${vnd(s.hoan_tien_mat)}</span></div><div class="kv strong"><span>Tiền mặt trong két (lý thuyết)</span><span>${vnd(s.tien_mat_ly_thuyet)}</span></div></div>
        <button class="btn primary block mt-10" data-act="sh-close">Chốt ca</button></div>` : `<div class="card"><h3>Mở ca làm việc</h3><p class="sub-text mt-10">Nhập số tiền mặt có sẵn trong két lúc bắt đầu ca.</p><button class="btn primary block mt-10" data-act="sh-open">Mở ca</button></div>`}</div>
        ${isAdmin() ? `<div class="wrap"><h3 class="sec-title">Lịch sử ca (quản lý)</h3>${table(['Ca', 'Nhân viên', 'Mở', 'Chốt', 'Tiền mặt lý thuyết', 'Đếm thực tế', 'Chênh lệch'], hist.map((h) => `<tr><td>#${h.ma_ca}</td><td>${esc(h.ho_ten)}</td><td>${M9.fmtDT(h.mo_luc)}</td><td>${h.dong_luc ? M9.fmtDT(h.dong_luc) : '<span class="pill ok">đang mở</span>'}</td><td>${vnd(h.tien_mat_ly_thuyet)}</td><td>${h.tien_mat_dem_cuoi_ca == null ? '—' : vnd(h.tien_mat_dem_cuoi_ca)}</td><td>${h.chenh_lech == null ? '—' : chip(h.chenh_lech)}</td></tr>`).join(''))}</div>` : ''}`;
      ACT['sh-open'] = () => M9.form('Mở ca', [{ k: 'tien_dau_ca', label: 'Tiền mặt đầu ca (đồng)', type: 'number', min: 0, value: 0, req: true }], { submit: 'Mở ca', onSubmit: (v) => M9.post('/pos/shift/open', v) }).then((r) => { if (r) { M9.toast('Đã mở ca'); M9.render(); } });
      ACT['sh-close'] = () => M9.form('Chốt ca', [{ k: 'tien_mat_dem', label: `Số tiền mặt đếm được trong két (lý thuyết ${vnd(s.tien_mat_ly_thuyet)})`, type: 'number', min: 0, req: true }, { k: 'ghi_chu', label: 'Ghi chú (nếu chênh lệch)' }],
        { submit: 'Chốt ca', onSubmit: (v) => M9.post('/pos/shift/close', { tien_mat_dem: v.tien_mat_dem, ghi_chu: v.ghi_chu }) }).then((r) => {
        if (!r) return;
        M9.toast(r.chenh_lech === 0 ? 'Đã chốt ca, két khớp' : `Đã chốt ca, chênh lệch ${vnd(r.chenh_lech)}`, r.chenh_lech === 0 ? 'ok' : 'warn'); M9.render();
      });
    },
  };
})();
