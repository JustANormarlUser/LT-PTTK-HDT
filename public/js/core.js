(() => {
  'use strict';
  const M9 = (window.M9 = { user: null, config: {}, VIEWS: {}, ACT: {}, timers: [], modals: [], lookupToken: null });
  const pad = (n) => String(n).padStart(2, '0');

  /* ---------- tiện ích ---------- */
  const store = {
    get: (k) => { try { return sessionStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { sessionStorage.setItem(k, v); } catch { /* bỏ qua */ } },
    del: (k) => { try { sessionStorage.removeItem(k); } catch { /* bỏ qua */ } },
  };
  M9.token = store.get('m9token');
  M9.$ = (s, r = document) => r.querySelector(s);
  M9.$$ = (s, r = document) => [...r.querySelectorAll(s)];
  M9.esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  M9.vnd = (n) => Number(n || 0).toLocaleString('vi-VN') + 'đ';
  M9.fmtK = (n) => (n % 1000 === 0 ? n / 1000 : (n / 1000).toFixed(1)) + 'k';
  M9.fmtDate = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '');
  M9.fmtDT = (s) => (s ? `${String(s).slice(11, 16)} ${M9.fmtDate(s)}` : '');
  M9.today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  M9.addDays = (ds, n) => { const d = new Date(ds + 'T00:00:00'); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  M9.toMin = (t) => { const [h, m] = t.split(':'); return +h * 60 + +m; };
  M9.dow = (ds) => ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'][new Date(ds + 'T00:00:00').getDay()];
  M9.icon = (name) => {
    const P = {
      home: '<path d="M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
      cal: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
      search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
      grid: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>',
      list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
      cart: '<circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.7 13.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L23 6H6"/>',
      repeat: '<path d="M17 1l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>',
      undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-15-6.7L3 13"/>',
      wallet: '<path d="M20 12V8H6a2 2 0 0 1 0-4h12v4"/><path d="M4 6v12a2 2 0 0 0 2 2h14v-4"/><path d="M18 12a2 2 0 0 0 0 4h4v-4z"/>',
      chart: '<path d="M18 20V10M12 20V4M6 20v-6"/>',
      tool: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z"/>',
      tag: '<path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8z"/><path d="M7 7h.01"/>',
      box: '<path d="M21 8l-9-5-9 5v8l9 5 9-5z"/><path d="M3.3 7L12 12l8.7-5M12 22V12"/>',
      users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
      gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9L7 7M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
      shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
      price: '<path d="M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
      menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
      sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    };
    return `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${P[name] || ''}</svg>`;
  };

  const STATUS = {
    HOLDING: ['Đang giữ chỗ', 'warn'], CONFIRMED: ['Đã xác nhận', 'info'], CHECKED_IN: ['Đang chơi', 'accent'], COMPLETED: ['Hoàn thành', 'ok'],
    CANCELLED: ['Đã hủy', 'bad'], EXPIRED: ['Hết hạn', 'muted'], NO_SHOW: ['Vắng mặt', 'bad'],
  };
  const PAY = { PENDING: ['Chưa thanh toán', 'warn'], PARTIAL: ['Thanh toán một phần', 'info'], PAID: ['Đã thanh toán', 'ok'], REFUNDED: ['Đã hoàn tiền', 'muted'] };
  const METHOD = { CASH: 'Tiền mặt', TRANSFER: 'Chuyển khoản', PAYOS_QR: 'QR (PayOS)' };
  M9.pill = (map, key) => { const [t, c] = map[key] || [key, 'muted']; return `<span class="pill ${c}">${M9.esc(t)}</span>`; };
  M9.stPill = (k) => M9.pill(STATUS, k);
  M9.payPill = (k) => M9.pill(PAY, k);
  M9.METHOD = METHOD;
  M9.lichText = (l) => `${M9.esc(l.ten_san)}: <b>${l.tu}–${l.den}</b> · ${M9.fmtDate(l.ngay)}`;

  /* ---------- API ---------- */
  M9.api = async (method, url, body, opt = {}) => {
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const tok = opt.token !== undefined ? opt.token : M9.token;
    if (tok) headers.Authorization = 'Bearer ' + tok;
    let res;
    try { res = await fetch('/api' + url, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined }); }
    catch { throw new Error('Không kết nối được máy chủ. Kiểm tra mạng và thử lại.'); }
    const isJson = (res.headers.get('content-type') || '').includes('json');
    const data = isJson ? await res.json().catch(() => ({})) : null;
    if (!res.ok) {
      const err = new Error((data && data.message) || `Lỗi ${res.status}`);
      err.status = res.status; err.code = data && data.code;
      if (res.status === 401 && M9.user && opt.token === undefined) M9.logout(true);
      if (err.code === 'MUST_CHANGE_PASSWORD') M9.forceChangePassword();
      throw err;
    }
    return data;
  };
  M9.get = (u, o) => M9.api('GET', u, undefined, o);
  M9.post = (u, b, o) => M9.api('POST', u, b === undefined ? {} : b, o);
  M9.put = (u, b, o) => M9.api('PUT', u, b, o);
  M9.del = (u, o) => M9.api('DELETE', u, undefined, o);

  M9.toast = (msg, type = 'ok') => {
    const el = document.createElement('div');
    el.className = 'toast ' + type; el.textContent = msg;
    M9.$('#toasts').appendChild(el);
    setTimeout(() => el.remove(), type === 'bad' ? 6500 : 3500);
  };
  M9.err = (e) => M9.toast(e && e.message ? e.message : String(e), 'bad');
  M9.run = async (el, fn) => {
    if (el) el.disabled = true;
    try { return await fn(); } catch (e) { M9.err(e); } finally { if (el && el.isConnected) el.disabled = false; }
  };
  M9.every = (ms, fn) => { M9.timers.push(setInterval(() => fn().catch(() => {}), ms)); };

  /* ---------- modal, form, confirm ---------- */
  M9.modal = (html, o = {}) => {
    const ov = document.createElement('div');
    ov.className = 'overlay';
    ov.innerHTML = `<div class="dialog ${o.wide ? 'wide' : ''}" role="dialog" aria-modal="true">${html}</div>`;
    document.body.appendChild(ov);
    ov._onClose = o.onClose; ov._locked = o.locked;
    ov.addEventListener('mousedown', (e) => { if (e.target === ov && !ov._locked) M9.closeModal(ov); });
    M9.modals.push(ov);
    document.body.classList.add('noscroll');
    return ov;
  };
  M9.closeModal = (ov) => {
    ov = ov || M9.modals[M9.modals.length - 1];
    if (!ov) return;
    const cb = ov._onClose; ov._onClose = null;
    ov.remove();
    M9.modals = M9.modals.filter((x) => x !== ov);
    if (!M9.modals.length) document.body.classList.remove('noscroll');
    if (cb) cb();
  };
  M9.setModal = (ov, html) => { ov.querySelector('.dialog').innerHTML = html; };
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const top = M9.modals[M9.modals.length - 1];
    if (top && !top._locked) M9.closeModal(top);
  });

  const fieldHtml = (f) => {
    const E = M9.esc, v = f.value ?? '', id = 'f_' + f.k, req = f.req ? ' required' : '';
    if (f.type === 'note') return `<p class="sub-text full">${f.html || E(f.label)}</p>`;
    if (f.type === 'checkbox') return `<label class="chk full"><input type="checkbox" name="${f.k}"${f.value ? ' checked' : ''}> ${E(f.label)}</label>`;
    const lab = `<span>${E(f.label)}${f.req ? ' *' : ''}</span>`;
    const cls = `f${f.full ? ' full' : ''}`;
    if (f.type === 'select') {
      const opts = (f.opts || []).map((o) => `<option value="${E(o.v)}"${String(o.v) === String(v) ? ' selected' : ''}>${E(o.l)}</option>`).join('');
      return `<label class="${cls}">${lab}<select name="${f.k}" id="${id}"${req}>${opts}</select></label>`;
    }
    if (f.type === 'textarea') return `<label class="${cls} full">${lab}<textarea name="${f.k}" rows="3" maxlength="${f.max || 500}">${E(v)}</textarea></label>`;
    const attrs = ['min', 'max', 'step', 'placeholder', 'maxlength', 'autocomplete', 'inputmode'].filter((a) => f[a] !== undefined).map((a) => ` ${a}="${E(f[a])}"`).join('');
    return `<label class="${cls}">${lab}<input type="${f.type || 'text'}" name="${f.k}" id="${id}" value="${E(v)}"${attrs}${req}></label>`;
  };
  const readForm = (form, fields) => {
    const out = {};
    for (const f of fields) {
      if (f.type === 'note') continue;
      const el = form.elements[f.k];
      if (!el) continue;
      if (f.type === 'checkbox') out[f.k] = el.checked;
      else if (f.type === 'number' || f.num) out[f.k] = el.value === '' ? null : Number(el.value);
      else out[f.k] = el.value.trim();
    }
    return out;
  };
  M9.form = (title, fields, o = {}) => new Promise((resolve) => {
    const ov = M9.modal(
      `<h3>${M9.esc(title)}</h3>${o.note ? `<p class="sub-text">${o.note}</p>` : ''}
       <form class="form-grid" novalidate>${fields.map(fieldHtml).join('')}<p class="txt-err full" hidden></p>
       <div class="actions right full">${o.locked ? '' : '<button type="button" class="btn" data-cancel>Hủy</button>'}<button class="btn primary${o.danger ? ' danger' : ''}">${M9.esc(o.submit || 'Lưu')}</button></div></form>`,
      { wide: o.wide, locked: o.locked, onClose: () => resolve(null) });
    const form = M9.$('form', ov), err = M9.$('.txt-err', form), btn = M9.$('.btn.primary', form);
    const cancel = M9.$('[data-cancel]', form);
    if (cancel) cancel.addEventListener('click', () => M9.closeModal(ov));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      err.hidden = true;
      const vals = readForm(form, fields);
      for (const f of fields) {
        if (f.req && f.type !== 'checkbox' && (vals[f.k] === '' || vals[f.k] === null)) { err.textContent = `Vui lòng nhập: ${f.label}`; err.hidden = false; return; }
      }
      btn.disabled = true;
      try {
        const out = o.onSubmit ? await o.onSubmit(vals) : vals;
        ov._onClose = null; M9.closeModal(ov); resolve(out === undefined ? vals : out);
      } catch (ex) { err.textContent = ex.message; err.hidden = false; btn.disabled = false; }
    });
    const first = M9.$('input:not([type=checkbox]),select,textarea', form);
    if (first) first.focus();
    if (o.onOpen) o.onOpen(form, ov);
  });
  M9.confirm = (msg, o = {}) => new Promise((resolve) => {
    const ov = M9.modal(`<h3>${M9.esc(o.title || 'Xác nhận')}</h3><p class="mt-10">${msg}</p>
      <div class="actions right"><button class="btn" data-no>${M9.esc(o.no || 'Không')}</button><button class="btn primary${o.danger ? ' danger' : ''}" data-yes>${M9.esc(o.yes || 'Đồng ý')}</button></div>`,
      { onClose: () => resolve(false) });
    M9.$('[data-no]', ov).addEventListener('click', () => M9.closeModal(ov));
    M9.$('[data-yes]', ov).addEventListener('click', () => { ov._onClose = null; M9.closeModal(ov); resolve(true); });
    M9.$('[data-yes]', ov).focus();
  });
  M9.print = (html) => {
    const p = M9.$('#print');
    p.innerHTML = html;
    window.print();
  };
  window.addEventListener('afterprint', () => { M9.$('#print').innerHTML = ''; });

  /* ---------- sự kiện toàn cục (không dùng inline handler vì CSP) ---------- */
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el || el.disabled) return;
    const fn = M9.ACT[el.dataset.act];
    if (fn) { e.preventDefault(); fn(el, e); }
  });
  document.addEventListener('change', (e) => {
    const el = e.target.closest('[data-change]');
    if (el && M9.ACT[el.dataset.change]) M9.ACT[el.dataset.change](el, e);
  });
  document.addEventListener('input', (e) => {
    const el = e.target.closest('[data-input]');
    if (el && M9.ACT[el.dataset.input]) M9.ACT[el.dataset.input](el, e);
  });
  M9.debounce = (fn, ms = 300) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

  /* ---------- điều hướng ---------- */
  const NAV = [
    { g: null, items: [{ r: 'home', t: 'Trang chủ', i: 'home' }, { r: 'book', t: 'Đặt sân', i: 'cal' }, { r: 'lookup', t: 'Tra cứu đơn', i: 'search' }] },
    { g: 'Quầy (POS)', role: 'staff', items: [
      { r: 's-floor', t: 'Sơ đồ sân', i: 'grid' }, { r: 's-book', t: 'Đặt sân tại quầy', i: 'cal' }, { r: 's-orders', t: 'Đơn đặt', i: 'list' }, { r: 's-sell', t: 'Bán hàng', i: 'cart' },
      { r: 's-recurring', t: 'Đặt cố định', i: 'repeat' }, { r: 's-refunds', t: 'Hoàn tiền', i: 'undo' }, { r: 's-shift', t: 'Ca làm việc', i: 'wallet' }] },
    { g: 'Quản lý', role: 'admin', items: [
      { r: 'a-dash', t: 'Thống kê', i: 'chart' }, { r: 'a-courts', t: 'Sân & loại sân', i: 'grid' }, { r: 'a-pricing', t: 'Bảng giá', i: 'price' }, { r: 'a-maint', t: 'Bảo trì', i: 'tool' },
      { r: 'a-products', t: 'Kho & dịch vụ', i: 'box' }, { r: 'a-promos', t: 'Khuyến mãi', i: 'tag' }, { r: 'a-staff', t: 'Nhân viên', i: 'users' }, { r: 'a-customers', t: 'Khách hàng', i: 'users' },
      { r: 'a-audit', t: 'Nhật ký & webhook', i: 'shield' }, { r: 'a-settings', t: 'Cài đặt', i: 'gear' }] },
  ];
  const TITLES = {};
  NAV.forEach((g) => g.items.forEach((i) => { TITLES[i.r] = i.t; }));

  M9.renderNav = () => {
    const cur = M9.route();
    M9.$('#nav').innerHTML = NAV.filter((g) => !g.role || (g.role === 'staff' && M9.user) || (g.role === 'admin' && M9.user && M9.user.vai_tro === 'ADMIN'))
      .map((g) => `${g.g ? `<div class="nav-group">${g.g}</div>` : ''}${g.items.map((i) =>
        `<button class="nav" data-act="go" data-r="${i.r}"${i.r === cur ? ' aria-current="page"' : ''}>${M9.icon(i.i)}<span>${i.t}</span></button>`).join('')}`).join('');
    const f = M9.$('#side-foot');
    f.innerHTML = M9.user
      ? `<div class="me"><span class="avatar">${M9.esc(M9.user.ho_ten.charAt(0))}</span><div class="flex-1"><b>${M9.esc(M9.user.ho_ten)}</b><div class="sub-text">${M9.user.vai_tro === 'ADMIN' ? 'Quản lý' : 'Nhân viên'}</div></div></div>
         <div class="actions"><button class="btn sm flex-1" data-act="change-pw">Đổi mật khẩu</button><button class="btn sm flex-1" data-act="logout">Đăng xuất</button></div>`
      : `<p class="sub-text">Bạn là nhân viên hoặc quản lý?</p><button class="btn primary block" data-act="login">Đăng nhập</button>`;
    M9.$('#role-badge').textContent = M9.user ? (M9.user.vai_tro === 'ADMIN' ? 'Quản lý' : 'Nhân viên') : 'Khách hàng';
  };
  M9.route = () => (location.hash.replace(/^#\/?/, '') || 'home').split('?')[0];
  M9.go = (r) => { if (M9.route() === r) M9.render(); else location.hash = '#/' + r; };
  M9.render = async () => {
    M9.timers.forEach(clearInterval); M9.timers = [];
    document.body.classList.remove('nav-open');
    const r = M9.route(), v = M9.VIEWS[r], root = M9.$('#view');
    if (!v) return M9.go('home');
    if (v.role && !M9.user) { M9.toast('Vui lòng đăng nhập để tiếp tục', 'warn'); M9.go('home'); return M9.ACT.login(); }
    if (v.role === 'admin' && M9.user.vai_tro !== 'ADMIN') { M9.toast('Chỉ quản lý mới vào được trang này', 'bad'); return M9.go('home'); }
    M9.$('#pageTitle').textContent = TITLES[r] || 'Mini9 Court';
    M9.renderNav();
    root.innerHTML = '<div class="loading">Đang tải…</div>';
    try { await v.render(root); } catch (e) { root.innerHTML = `<div class="wrap"><div class="card"><b class="txt-bad">Không tải được trang.</b><p class="mt-10">${M9.esc(e.message)}</p></div></div>`; }
  };
  window.addEventListener('hashchange', () => M9.render());

  /* ---------- tài khoản ---------- */
  M9.setSession = (token, user) => {
    M9.token = token; M9.user = user;
    if (token) store.set('m9token', token); else store.del('m9token');
  };
  M9.ACT.go = (el) => M9.go(el.dataset.r);
  M9.ACT.login = () => M9.form('Đăng nhập nhân viên / quản lý', [
    { k: 'username', label: 'Tên đăng nhập', req: true, autocomplete: 'username' },
    { k: 'password', label: 'Mật khẩu', type: 'password', req: true, autocomplete: 'current-password' },
  ], {
    submit: 'Đăng nhập', note: 'Tài khoản do quản lý cấp. Khách đặt sân không cần đăng nhập.',
    onSubmit: async (v) => {
      const r = await M9.post('/auth/login', { username: v.username, password: v.password }, { token: null });
      M9.setSession(r.token, r.user);
      return r;
    },
  }).then((r) => {
    if (!r) return;
    M9.toast(`Xin chào ${r.user.ho_ten}`);
    if (r.user.must) return M9.forceChangePassword();
    M9.go(r.user.vai_tro === 'ADMIN' ? 'a-dash' : 's-floor');
    M9.renderNav();
  });
  M9.logout = (expired) => {
    M9.setSession(null, null);
    if (expired) M9.toast('Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại', 'warn');
    M9.renderNav();
    M9.go('home');
  };
  M9.ACT.logout = () => M9.logout(false);
  let pwOpen = false;
  M9.forceChangePassword = () => {
    if (pwOpen) return;
    pwOpen = true;
    M9.form('Đổi mật khẩu', [
      { k: 'old', label: 'Mật khẩu hiện tại', type: 'password', req: true, autocomplete: 'current-password' },
      { k: 'nw', label: 'Mật khẩu mới (từ 8 ký tự, có chữ và số)', type: 'password', req: true, autocomplete: 'new-password' },
      { k: 'nw2', label: 'Nhập lại mật khẩu mới', type: 'password', req: true, autocomplete: 'new-password' },
    ], {
      locked: !!(M9.user && M9.user.must), submit: 'Đổi mật khẩu',
      note: M9.user && M9.user.must ? 'Đây là lần đăng nhập đầu hoặc mật khẩu vừa được cấp lại. Bạn cần đặt mật khẩu mới để tiếp tục.' : '',
      onSubmit: async (v) => {
        if (v.nw !== v.nw2) throw new Error('Mật khẩu nhập lại không khớp');
        await M9.post('/auth/change-password', { mat_khau_cu: v.old, mat_khau_moi: v.nw });
      },
    }).then((r) => {
      pwOpen = false;
      if (r) { if (M9.user) M9.user.must = false; M9.toast('Đã đổi mật khẩu'); M9.go(M9.user && M9.user.vai_tro === 'ADMIN' ? 'a-dash' : 's-floor'); }
    });
  };
  M9.ACT['change-pw'] = () => M9.forceChangePassword();

  /* ---------- giao diện sáng / tối, menu di động ---------- */
  const applyTheme = (t) => { document.documentElement.dataset.theme = t; try { localStorage.setItem('m9theme', t); } catch { /* bỏ qua */ } };
  M9.ACT.theme = () => applyTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');
  M9.ACT.menu = () => document.body.classList.toggle('nav-open');
  M9.ACT.closeModal = () => M9.closeModal();

  /* ---------- khởi động ---------- */
  M9.init = async () => {
    let t = null; try { t = localStorage.getItem('m9theme'); } catch { /* bỏ qua */ }
    applyTheme(t || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'));
    M9.$('#theme-ico').innerHTML = M9.icon('sun');
    M9.$('#menu-ico').innerHTML = M9.icon('menu');
    try { M9.config = await M9.get('/config'); } catch { M9.config = {}; }
    if (M9.config.ten_quan) { M9.$('#brand-name').textContent = M9.config.ten_quan; document.title = M9.config.ten_quan + ' – Đặt sân cầu lông & pickleball'; }
    if (M9.token) {
      try { const r = await M9.get('/auth/me'); M9.user = r.user; } catch { M9.setSession(null, null); }
    }
    await M9.render();
    if (M9.user && M9.user.must) M9.forceChangePassword();
  };
  document.addEventListener('DOMContentLoaded', () => M9.init());
})();
