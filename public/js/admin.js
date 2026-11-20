(() => {
  'use strict';
  const { $, $$, esc, vnd, fmtDate, ACT, VIEWS } = M9;
  const table = (head, rows) => `<div class="tbl"><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows || `<tr><td colspan="${head.length}" class="txt-center sub-text">Chưa có dữ liệu</td></tr>`}</tbody></table></div>`;
  const yesNo = (v) => (v ? '<span class="pill ok">Có</span>' : '<span class="pill muted">Không</span>');
  const DAYS = { NGAY_THUONG: 'Ngày thường', CUOI_TUAN: 'Cuối tuần', NGAY_LE: 'Ngày lễ', MOI_NGAY: 'Mọi ngày' };
  let lookupCache = null;
  const lookups = async (force) => (lookupCache && !force ? lookupCache : (lookupCache = await M9.get('/admin/lookups')));

  /* ====================================================================
     TRANG CRUD DÙNG CHUNG
     ==================================================================== */
  const CR = {};
  async function crud(box, cfg) {
    const lk = await lookups();
    const self = { rows: [] };
    CR[cfg.key] = self;
    const fields = () => (typeof cfg.fields === 'function' ? cfg.fields(lk) : cfg.fields);
    self.load = async () => { self.rows = await M9.get(cfg.api); draw(); if (cfg.onLoaded) cfg.onLoaded(self.rows); };
    function draw() {
      box.innerHTML = `${cfg.title ? `<div class="row"><h3 class="flex-1">${esc(cfg.title)}</h3><button class="btn primary" data-act="cr-add" data-cr="${cfg.key}">+ ${esc(cfg.addLabel || 'Thêm mới')}</button></div>` : ''}${cfg.intro ? `<p class="sub-text">${cfg.intro}</p>` : ''}
        ${table([...cfg.cols.map((c) => c.l), ''], self.rows.map((r, i) => `<tr>${cfg.cols.map((c) => `<td>${c.f ? c.f(r) : esc(r[c.k] ?? '')}</td>`).join('')}<td class="nowrap"><button class="btn sm" data-act="cr-edit" data-cr="${cfg.key}" data-i="${i}">Sửa</button>${cfg.extra ? ' ' + cfg.extra(r, i) : ''}${cfg.canDelete ? ` <button class="btn sm danger-o" data-act="cr-del" data-cr="${cfg.key}" data-i="${i}">Xóa</button>` : ''}</td></tr>`).join(''))}`;
    }
    const open = (row) => {
      const fs = fields().map((f) => ({ ...f, value: row ? (f.type === 'checkbox' ? !!row[f.k] : row[f.k] ?? f.value ?? '') : f.value }));
      return M9.form((row ? 'Sửa ' : 'Thêm ') + (cfg.noun || cfg.title || ''), fs, {
        wide: true, submit: row ? 'Lưu thay đổi' : 'Thêm',
        onSubmit: async (v) => {
          const body = {};
          for (const f of fs) if (!(row && f.immutable)) body[f.k] = v[f.k];
          return row ? M9.put(`${cfg.api}/${row[cfg.idKey]}`, body) : M9.post(cfg.api, body);
        },
      }).then(async (r) => { if (r) { await self.load(); if (cfg.after) cfg.after(r, !!row); M9.toast(row ? 'Đã lưu' : 'Đã thêm'); } return r; });
    };
    self.add = () => open(null);
    self.edit = (i) => open(self.rows[i]);
    self.del = async (i) => {
      const r = self.rows[i];
      if (!(await M9.confirm('Xóa bản ghi này? Thao tác không thể hoàn tác.', { danger: true, yes: 'Xóa' }))) return;
      M9.run(null, async () => { await M9.del(`${cfg.api}/${r[cfg.idKey]}`); await self.load(); M9.toast('Đã xóa'); });
    };
    await self.load();
    return self;
  }
  ACT['cr-add'] = (el) => CR[el.dataset.cr].add();
  ACT['cr-edit'] = (el) => CR[el.dataset.cr].edit(Number(el.dataset.i));
  ACT['cr-del'] = (el) => CR[el.dataset.cr].del(Number(el.dataset.i));
  const page = (root, ids) => { root.innerHTML = `<div class="wrap">${ids.map((i) => `<section id="${i}" class="stack"></section>`).join('')}</div>`; return ids.map((i) => $('#' + i, root)); };
  const optsFrom = (list, empty) => (empty ? [{ v: '', l: empty }] : []).concat(list.map((x) => ({ v: x.id, l: x.ten })));

  /* ---------- sân & loại sân ---------- */
  VIEWS['a-courts'] = {
    role: 'admin',
    render: async (root) => {
      const [a, b] = page(root, ['cr-a', 'cr-b']);
      await crud(a, {
        key: 'courts', title: 'Danh sách sân', noun: 'sân', api: '/admin/courts', idKey: 'ma_san', addLabel: 'Thêm sân',
        intro: 'Thêm sân mới = thêm một dòng. Sân "Ngừng hoạt động" sẽ không nhận đặt nữa nhưng vẫn giữ lịch sử.',
        cols: [{ k: 'so_hieu_san', l: 'Số hiệu' }, { k: 'ten_san', l: 'Tên sân' }, { k: 'ten_loai', l: 'Loại' }, { k: 'gio_mo_cua', l: 'Mở', f: (r) => `${r.gio_mo_cua}–${r.gio_dong_cua}` },
          { k: 'trang_thai', l: 'Trạng thái', f: (r) => (r.trang_thai === 'ACTIVE' ? '<span class="pill ok">Hoạt động</span>' : '<span class="pill muted">Ngừng</span>') }],
        fields: (lk) => [
          { k: 'so_hieu_san', label: 'Số hiệu (VD: S10)', req: true, maxlength: 20 }, { k: 'ten_san', label: 'Tên sân', req: true, maxlength: 100 },
          { k: 'ma_loai', label: 'Loại sân', type: 'select', num: true, req: true, opts: optsFrom(lk.loai) },
          { k: 'trang_thai', label: 'Trạng thái', type: 'select', value: 'ACTIVE', opts: [{ v: 'ACTIVE', l: 'Hoạt động' }, { v: 'INACTIVE', l: 'Ngừng hoạt động' }] },
          { k: 'gio_mo_cua', label: 'Giờ mở cửa', type: 'time', step: 1800, req: true, value: '05:00' }, { k: 'gio_dong_cua', label: 'Giờ đóng cửa', type: 'time', step: 1800, req: true, value: '23:00' },
          { k: 'mo_ta', label: 'Mô tả', full: true }, { k: 'anh_dai_dien', label: 'Ảnh đại diện (URL)', full: true }, { k: 'thu_tu', label: 'Thứ tự hiển thị', type: 'number', value: 0 }],
        after: () => lookups(true),
      });
      await crud(b, {
        key: 'ctypes', title: 'Loại sân', noun: 'loại sân', api: '/admin/court-types', idKey: 'ma_loai', addLabel: 'Thêm loại', canDelete: true,
        cols: [{ k: 'ten_loai', l: 'Tên loại' }, { k: 'mon', l: 'Môn', f: (r) => (r.mon === 'PICKLEBALL' ? 'Pickleball' : 'Cầu lông') }, { k: 'hang', l: 'Hạng' }, { k: 'mo_ta', l: 'Mô tả' }],
        fields: [{ k: 'ten_loai', label: 'Tên loại', req: true }, { k: 'mon', label: 'Môn', type: 'select', value: 'BADMINTON', opts: [{ v: 'BADMINTON', l: 'Cầu lông' }, { v: 'PICKLEBALL', l: 'Pickleball' }] },
          { k: 'hang', label: 'Hạng', type: 'select', value: 'THUONG', opts: [{ v: 'THUONG', l: 'Thường' }, { v: 'VIP', l: 'VIP' }] }, { k: 'mo_ta', label: 'Mô tả' }],
        after: () => lookups(true),
      });
    },
  };

  /* ---------- bảng giá & ngày lễ ---------- */
  VIEWS['a-pricing'] = {
    role: 'admin',
    render: async (root) => {
      const [a, b] = page(root, ['cr-a', 'cr-b']);
      await crud(a, {
        key: 'pricing', title: 'Bảng giá theo giờ', noun: 'dòng giá', api: '/admin/pricing', idKey: 'ma_bang_gia', addLabel: 'Thêm dòng giá', canDelete: true,
        intro: 'Giá áp cho <b>một sân cụ thể</b> (ưu tiên cao hơn) hoặc cho <b>cả loại sân</b>. Ngày lễ không có dòng giá riêng sẽ dùng giá cuối tuần / ngày thường. Hai dòng giá không được chồng nhau: muốn đổi giá, hãy đặt "đến ngày" cho dòng cũ rồi thêm dòng mới.',
        cols: [{ k: 'p', l: 'Áp dụng cho', f: (r) => esc(r.ten_san || r.ten_loai) + (r.ten_san ? ' <span class="pill muted">riêng sân</span>' : '') }, { k: 'loai_ngay', l: 'Ngày', f: (r) => DAYS[r.loai_ngay] }, { k: 'loai_khung_gio', l: 'Khung', f: (r) => (r.loai_khung_gio === 'PEAK' ? 'Cao điểm' : 'Thường') },
          { k: 'g', l: 'Giờ', f: (r) => `${r.gio_bat_dau}–${r.gio_ket_thuc}` }, { k: 'gia_moi_gio', l: 'Giá / giờ', f: (r) => `<b>${vnd(r.gia_moi_gio)}</b>` }, { k: 'h', l: 'Hiệu lực', f: (r) => `${fmtDate(r.ap_dung_tu_ngay)} → ${r.ap_dung_den_ngay ? fmtDate(r.ap_dung_den_ngay) : '∞'}` }],
        fields: (lk) => [
          { k: 'ma_loai', label: 'Áp dụng cho loại sân', type: 'select', num: true, opts: optsFrom(lk.loai, '— không chọn —') }, { k: 'ma_san', label: 'Hoặc cho một sân cụ thể', type: 'select', num: true, opts: optsFrom(lk.san, '— không chọn —') },
          { k: 'loai_ngay', label: 'Loại ngày', type: 'select', value: 'NGAY_THUONG', opts: Object.entries(DAYS).map(([v, l]) => ({ v, l })) }, { k: 'loai_khung_gio', label: 'Khung giờ', type: 'select', value: 'OFFPEAK', opts: [{ v: 'OFFPEAK', l: 'Thường' }, { v: 'PEAK', l: 'Cao điểm' }] },
          { k: 'gio_bat_dau', label: 'Từ giờ', type: 'time', step: 1800, req: true, value: '05:00' }, { k: 'gio_ket_thuc', label: 'Đến giờ', type: 'time', step: 1800, req: true, value: '17:00' },
          { k: 'gia_moi_gio', label: 'Giá mỗi giờ (đồng)', type: 'number', min: 1000, step: 1000, req: true }, { k: 'ap_dung_tu_ngay', label: 'Áp dụng từ ngày', type: 'date', req: true, value: M9.today() }, { k: 'ap_dung_den_ngay', label: 'Đến ngày (bỏ trống = vô thời hạn)', type: 'date' }],
      });
      await crud(b, {
        key: 'holidays', title: 'Ngày lễ (áp giá "Ngày lễ")', noun: 'ngày lễ', api: '/admin/holidays', idKey: 'ngay', addLabel: 'Thêm ngày lễ', canDelete: true,
        intro: 'Hệ thống chỉ có sẵn các ngày lễ dương lịch cố định. Hãy thêm Tết Nguyên Đán, Giỗ Tổ Hùng Vương và ngày nghỉ bù mỗi năm.',
        cols: [{ k: 'ngay', l: 'Ngày', f: (r) => `${fmtDate(r.ngay)} (${M9.dow(r.ngay)})` }, { k: 'ten', l: 'Tên' }],
        fields: [{ k: 'ngay', label: 'Ngày', type: 'date', req: true, immutable: true }, { k: 'ten', label: 'Tên ngày lễ', req: true, maxlength: 100 }],
      });
    },
  };

  /* ---------- bảo trì ---------- */
  VIEWS['a-maint'] = {
    role: 'admin',
    render: async (root) => {
      const [a, b] = page(root, ['cr-a', 'cr-b']);
      const showConflicts = async () => {
        const c = await M9.get('/admin/maintenance/conflicts');
        b.innerHTML = c.length ? `<div class="banner warn"><b>${c.length} khung giờ đã có khách đặt trùng lịch bảo trì.</b> Hãy mở đơn (mục Đơn đặt) để đổi sân hoặc hủy và hoàn tiền cho khách.</div>${table(['Sân', 'Ngày', 'Giờ', 'Đơn', 'Khách', 'Trạng thái'], c.map((x) => `<tr><td>${esc(x.so_hieu_san)}</td><td>${fmtDate(x.ngay)}</td><td>${x.tu}–${x.den}</td><td><b>${esc(x.so_don)}</b></td><td>${esc(x.ten_khach || '')} ${esc(x.sdt_khach || '')}</td><td>${M9.stPill(x.trang_thai_don)} ${M9.payPill(x.trang_thai_thanh_toan)}</td></tr>`).join(''))}` : '';
      };
      await crud(a, {
        key: 'maint', title: 'Lịch bảo trì sân', noun: 'lịch bảo trì', api: '/admin/maintenance', idKey: 'ma_bao_tri', addLabel: 'Thêm lịch bảo trì', canDelete: true,
        intro: 'Trong khoảng bảo trì, sân không nhận đặt mới. Nếu đã có khách đặt trước, hệ thống sẽ liệt kê bên dưới để bạn xử lý.',
        cols: [{ k: 'ten_san', l: 'Sân' }, { k: 'bat_dau', l: 'Từ', f: (r) => M9.fmtDT(r.bat_dau) }, { k: 'ket_thuc', l: 'Đến', f: (r) => M9.fmtDT(r.ket_thuc) }, { k: 'ly_do', l: 'Lý do' },
          { k: 'don_xung_dot', l: 'Đơn bị ảnh hưởng', f: (r) => (r.don_xung_dot ? `<span class="pill bad">${r.don_xung_dot}</span>` : '<span class="pill ok">0</span>') }],
        fields: (lk) => [{ k: 'ma_san', label: 'Sân', type: 'select', num: true, req: true, opts: optsFrom(lk.san) }, { k: 'bat_dau', label: 'Bắt đầu', type: 'datetime-local', req: true }, { k: 'ket_thuc', label: 'Kết thúc', type: 'datetime-local', req: true }, { k: 'ly_do', label: 'Lý do', full: true }],
        onLoaded: showConflicts,
        after: (r) => { if (r && r.don_xung_dot) M9.toast(`Có ${r.don_xung_dot} đơn đặt trùng lịch bảo trì, cần xử lý`, 'warn'); },
      });
    },
  };

  /* ---------- kho & dịch vụ ---------- */
  const LOAI_SP = { DO_UONG: 'Đồ uống', THUE_DO: 'Cho thuê', BAN_LE: 'Bán lẻ' };
  VIEWS['a-products'] = {
    role: 'admin',
    render: async (root) => {
      const [a] = page(root, ['cr-a']);
      const self = await crud(a, {
        key: 'products', title: 'Kho & dịch vụ', noun: 'sản phẩm', api: '/admin/products', idKey: 'ma_san_pham', addLabel: 'Thêm sản phẩm',
        intro: 'Đồ <b>cho thuê</b> (vợt, giày) không trừ kho khi cho thuê, chỉ kiểm tra còn đủ. <b>Đồ uống / bán lẻ</b> tự trừ kho khi bán. Tồn đầu kỳ và mọi lần nhập, hủy, điều chỉnh đều được ghi lịch sử. Sản phẩm không còn bán hãy tắt "Đang kinh doanh" thay vì xóa.',
        cols: [{ k: 'ten_san_pham', l: 'Sản phẩm', f: (r) => `<b>${esc(r.ten_san_pham)}</b>` }, { k: 'loai_san_pham', l: 'Loại', f: (r) => LOAI_SP[r.loai_san_pham] }, { k: 'don_gia', l: 'Đơn giá', f: (r) => `${vnd(r.don_gia)}/${esc(r.don_vi_tinh)}` },
          { k: 'so_luong_ton', l: 'Tồn kho', f: (r) => `<span class="${r.so_luong_ton <= r.muc_canh_bao_ton ? 'txt-bad' : ''}">${r.so_luong_ton}</span>${r.loai_san_pham === 'THUE_DO' ? ` <span class="sub-text">(khả dụng ${r.kha_dung ?? r.so_luong_ton})</span>` : ''}` }, { k: 'dang_kinh_doanh', l: 'Đang bán', f: (r) => yesNo(r.dang_kinh_doanh) }],
        fields: [{ k: 'ten_san_pham', label: 'Tên sản phẩm', req: true, maxlength: 100 }, { k: 'loai_san_pham', label: 'Loại', type: 'select', value: 'DO_UONG', opts: Object.entries(LOAI_SP).map(([v, l]) => ({ v, l })) },
          { k: 'don_vi_tinh', label: 'Đơn vị tính', req: true, value: 'cái', maxlength: 20 }, { k: 'don_gia', label: 'Đơn giá (đồng)', type: 'number', min: 0, step: 500, req: true },
          { k: 'muc_canh_bao_ton', label: 'Cảnh báo khi tồn ≤', type: 'number', min: 0, value: 5 }, { k: 'ma_vach', label: 'Mã vạch (nếu có)' }, { k: 'dang_kinh_doanh', label: 'Đang kinh doanh', type: 'checkbox', value: true }],
        extra: (r, i) => `<button class="btn sm" data-act="pr-stock" data-i="${i}">Nhập kho</button> <button class="btn sm" data-act="pr-hist" data-i="${i}">Lịch sử</button>`,
      });
      ACT['pr-stock'] = (el) => {
        const r = self.rows[Number(el.dataset.i)];
        M9.form(`Kho: ${r.ten_san_pham} (đang tồn ${r.so_luong_ton})`, [
          { k: 'loai', label: 'Thao tác', type: 'select', value: 'NHAP', opts: [{ v: 'NHAP', l: 'Nhập hàng (+)' }, { v: 'HUY_HANG', l: 'Hủy / hỏng / mất (−)' }, { v: 'DIEU_CHINH', l: 'Điều chỉnh sau kiểm kê (nhập số âm để giảm)' }] },
          { k: 'so_luong', label: 'Số lượng', type: 'number', req: true }, { k: 'gia_nhap', label: 'Giá nhập (không bắt buộc)', type: 'number', min: 0 }, { k: 'ghi_chu', label: 'Ghi chú' },
        ], { submit: 'Ghi nhận', onSubmit: (v) => M9.post(`/admin/products/${r.ma_san_pham}/stock`, v) }).then((x) => { if (x) { M9.toast(`Tồn kho mới: ${x.ton}`); self.load(); } });
      };
      ACT['pr-hist'] = (el) => M9.run(el, async () => {
        const r = self.rows[Number(el.dataset.i)], h = await M9.get(`/admin/products/${r.ma_san_pham}/history`);
        const L = { NHAP: 'Nhập', BAN: 'Bán', DIEU_CHINH: 'Điều chỉnh', HUY_HANG: 'Hủy hàng', HOAN_BAN: 'Hoàn kho' };
        M9.modal(`<div class="row"><h3 class="flex-1">Lịch sử kho: ${esc(r.ten_san_pham)}</h3><button class="btn sm" data-act="closeModal">Đóng</button></div>${table(['Thời gian', 'Thao tác', 'Thay đổi', 'Tồn sau', 'Người thực hiện', 'Ghi chú'], h.map((x) => `<tr><td>${M9.fmtDT(x.ngay)}</td><td>${L[x.loai]}</td><td class="${x.so_luong_thay_doi > 0 ? 'txt-ok' : 'txt-bad'}">${x.so_luong_thay_doi > 0 ? '+' : ''}${x.so_luong_thay_doi}</td><td>${x.ton_sau}</td><td>${esc(x.ho_ten || 'Hệ thống')}</td><td>${esc(x.ghi_chu || '')}</td></tr>`).join(''))}`, { wide: true });
      });
    },
  };

  /* ---------- khuyến mãi ---------- */
  VIEWS['a-promos'] = {
    role: 'admin',
    render: async (root) => {
      const [a] = page(root, ['cr-a']);
      await crud(a, {
        key: 'promos', title: 'Mã khuyến mãi', noun: 'khuyến mãi', api: '/admin/promos', idKey: 'ma_khuyen_mai', addLabel: 'Thêm mã',
        cols: [{ k: 'ma_code', l: 'Mã', f: (r) => `<b>${esc(r.ma_code)}</b>` }, { k: 'ten', l: 'Chương trình' }, { k: 'gia_tri', l: 'Mức giảm', f: (r) => (r.loai_giam === 'PERCENT' ? `${r.gia_tri}%${r.giam_toi_da ? ` (tối đa ${vnd(r.giam_toi_da)})` : ''}` : vnd(r.gia_tri)) },
          { k: 'ap_dung_kenh', l: 'Kênh', f: (r) => ({ TAT_CA: 'Tất cả', ONLINE: 'Online', POS: 'Quầy' }[r.ap_dung_kenh]) }, { k: 't', l: 'Hiệu lực', f: (r) => `${fmtDate(r.tu_ngay)} → ${r.den_ngay ? fmtDate(r.den_ngay) : '∞'}` },
          { k: 'so_luot_da_dung', l: 'Đã dùng', f: (r) => `${r.so_luot_da_dung}${r.so_luot_toi_da ? '/' + r.so_luot_toi_da : ''}` }, { k: 'dang_hoat_dong', l: 'Bật', f: (r) => yesNo(r.dang_hoat_dong) }],
        fields: [{ k: 'ma_code', label: 'Mã (VD: ONLINE10)', req: true, maxlength: 30 }, { k: 'ten', label: 'Tên chương trình', req: true },
          { k: 'loai_giam', label: 'Loại giảm', type: 'select', value: 'PERCENT', opts: [{ v: 'PERCENT', l: 'Theo phần trăm' }, { v: 'AMOUNT', l: 'Số tiền cố định' }] }, { k: 'gia_tri', label: 'Giá trị (% hoặc đồng)', type: 'number', min: 1, req: true },
          { k: 'giam_toi_da', label: 'Giảm tối đa (khi theo %)', type: 'number', min: 1 }, { k: 'don_toi_thieu', label: 'Đơn tối thiểu', type: 'number', min: 0, value: 0 },
          { k: 'ap_dung_kenh', label: 'Kênh áp dụng', type: 'select', value: 'TAT_CA', opts: [{ v: 'TAT_CA', l: 'Tất cả' }, { v: 'ONLINE', l: 'Chỉ đặt online' }, { v: 'POS', l: 'Chỉ tại quầy' }] }, { k: 'so_luot_toi_da', label: 'Số lượt tối đa (trống = không giới hạn)', type: 'number', min: 1 },
          { k: 'tu_ngay', label: 'Từ ngày', type: 'date', req: true, value: M9.today() }, { k: 'den_ngay', label: 'Đến ngày', type: 'date' }, { k: 'dang_hoat_dong', label: 'Đang hoạt động', type: 'checkbox', value: true }],
      });
    },
  };

  /* ---------- nhân viên ---------- */
  VIEWS['a-staff'] = {
    role: 'admin',
    render: async (root) => {
      const load = async () => {
        const list = await M9.get('/admin/staff');
        root.innerHTML = `<div class="wrap"><div class="row"><h3 class="flex-1">Tài khoản nhân viên</h3><button class="btn primary" data-act="st-add">+ Cấp tài khoản</button></div>
          <p class="sub-text">Tài khoản do quản lý cấp. Mật khẩu tạm chỉ hiển thị một lần, người dùng bắt buộc đổi ở lần đăng nhập đầu.</p>
          ${table(['Tài khoản', 'Họ tên', 'Vai trò', 'Liên hệ', 'Đăng nhập cuối', 'Trạng thái', ''], list.map((u, i) => `<tr><td><b>${esc(u.ten_dang_nhap)}</b></td><td>${esc(u.ho_ten)}</td><td>${u.vai_tro === 'ADMIN' ? '<span class="pill accent">Quản lý</span>' : '<span class="pill info">Nhân viên</span>'}</td>
            <td>${esc(u.email || '')}<div class="sub-text">${esc(u.so_dien_thoai || '')}</div></td><td>${u.dang_nhap_cuoi ? M9.fmtDT(u.dang_nhap_cuoi) : '—'}</td>
            <td>${u.dang_hoat_dong ? '<span class="pill ok">Hoạt động</span>' : '<span class="pill muted">Đã khóa</span>'}${u.dang_bi_khoa ? ' <span class="pill bad">Khóa tạm</span>' : ''}${u.bat_buoc_doi_mat_khau ? ' <span class="pill warn">Chờ đổi MK</span>' : ''}</td>
            <td class="nowrap"><button class="btn sm" data-act="st-edit" data-i="${i}">Sửa</button> <button class="btn sm" data-act="st-reset" data-i="${i}">Đặt lại MK</button>${u.dang_bi_khoa ? ` <button class="btn sm" data-act="st-unlock" data-i="${i}">Mở khóa</button>` : ''}</td></tr>`).join(''))}</div>`;
        M9.staffList = list;
      };
      const showPw = (title, user, pw) => M9.modal(`<h3>${esc(title)}</h3><p class="mt-10">Mật khẩu tạm của <b>${esc(user)}</b> (chỉ hiện một lần, hãy gửi cho nhân viên):</p><div class="pw-box">${esc(pw)}</div><div class="actions right"><button class="btn primary" data-act="closeModal">Đã ghi lại</button></div>`);
      const fields = (u) => [{ k: 'ho_ten', label: 'Họ tên', req: true, value: u && u.ho_ten }, { k: 'email', label: 'Email', type: 'email', value: u && u.email }, { k: 'so_dien_thoai', label: 'Số điện thoại', value: u && u.so_dien_thoai },
        { k: 'vai_tro', label: 'Vai trò', type: 'select', value: u ? u.vai_tro : 'STAFF', opts: [{ v: 'STAFF', l: 'Nhân viên' }, { v: 'ADMIN', l: 'Quản lý' }] }, ...(u ? [{ k: 'dang_hoat_dong', label: 'Tài khoản đang hoạt động', type: 'checkbox', value: !!u.dang_hoat_dong }] : [])];
      ACT['st-add'] = () => M9.form('Cấp tài khoản mới', [{ k: 'ten_dang_nhap', label: 'Tên đăng nhập (chữ, số, . _)', req: true, maxlength: 50 }, ...fields(null)], { submit: 'Cấp tài khoản', onSubmit: (v) => M9.post('/admin/staff', v) })
        .then((r) => { if (r) { load(); showPw('Đã cấp tài khoản', r.ten, r.mat_khau_tam); } });
      ACT['st-edit'] = (el) => { const u = M9.staffList[Number(el.dataset.i)]; M9.form('Sửa ' + u.ten_dang_nhap, fields(u), { onSubmit: (v) => M9.put(`/admin/staff/${u.ma_nguoi_dung}`, v) }).then((r) => { if (r) { M9.toast('Đã lưu'); load(); } }); };
      ACT['st-reset'] = async (el) => { const u = M9.staffList[Number(el.dataset.i)]; if (await M9.confirm(`Đặt lại mật khẩu cho <b>${esc(u.ten_dang_nhap)}</b>?`)) M9.run(el, async () => { const r = await M9.post(`/admin/staff/${u.ma_nguoi_dung}/reset-password`); showPw('Đã đặt lại mật khẩu', u.ten_dang_nhap, r.mat_khau_tam); load(); }); };
      ACT['st-unlock'] = (el) => M9.run(el, async () => { await M9.post(`/admin/staff/${M9.staffList[Number(el.dataset.i)].ma_nguoi_dung}/unlock`); M9.toast('Đã mở khóa'); load(); });
      await load();
    },
  };

  /* ---------- khách hàng ---------- */
  VIEWS['a-customers'] = {
    role: 'admin',
    render: async (root) => {
      root.innerHTML = `<div class="wrap"><div class="card"><label class="f inline"><span class="sr">Tìm</span><input id="cu-q" placeholder="Tìm theo tên hoặc số điện thoại" data-input="cu-find"></label></div><div id="cu-list"></div></div>`;
      const load = async () => {
        const list = await M9.get('/admin/customers?q=' + encodeURIComponent($('#cu-q').value));
        $('#cu-list').innerHTML = table(['Khách', 'Email', 'Số đơn', 'Hủy', 'Vắng mặt', 'Tổng chi tiêu', 'Gần nhất'], list.map((c) => `<tr><td><b>${esc(c.ten || '')}</b><div class="sub-text">${esc(c.sdt)}</div></td><td>${esc(c.email || '')}</td><td>${c.don_hop_le}/${c.so_don}</td><td>${c.so_huy}</td><td class="${c.so_no_show >= 2 ? 'txt-bad' : ''}">${c.so_no_show}</td><td>${vnd(c.tong_chi_tieu)}</td><td>${fmtDate(c.gan_nhat)}</td></tr>`).join(''));
      };
      ACT['cu-find'] = M9.debounce(() => M9.run(null, load), 300);
      await load();
    },
  };

  /* ---------- nhật ký & webhook ---------- */
  VIEWS['a-audit'] = {
    role: 'admin',
    render: async (root) => {
      let tab = 'audit';
      const load = async () => {
        if (tab === 'audit') {
          const l = await M9.get('/admin/audit');
          $('#au-body').innerHTML = table(['Thời gian', 'Người thực hiện', 'Hành động', 'Đối tượng', 'Chi tiết'], l.map((x) => `<tr><td class="nowrap">${M9.fmtDT(x.ngay)}</td><td>${esc(x.ho_ten || 'Khách / hệ thống')}</td><td><b>${esc(x.hanh_dong)}</b></td><td>${esc(x.doi_tuong)} #${esc(x.ma_doi_tuong || '')}</td><td class="sub-text mono">${esc((x.gia_tri_cu ? 'Cũ: ' + x.gia_tri_cu + ' ' : '') + (x.gia_tri_moi ? 'Mới: ' + x.gia_tri_moi : '')).slice(0, 220)}</td></tr>`).join(''));
        } else {
          const l = await M9.get('/admin/webhooks' + (tab === 'review' ? '?kq=NEEDS_REVIEW' : ''));
          const C = { ACCEPTED: 'ok', REJECTED: 'bad', DUPLICATE: 'muted', NEEDS_REVIEW: 'warn' };
          $('#au-body').innerHTML = table(['Thời gian', 'Mã giao dịch PayOS', 'Kết quả', 'Lý do'], l.map((x) => `<tr><td class="nowrap">${M9.fmtDT(x.ngay)}</td><td>${esc(x.ma_don_payos || '')}</td><td><span class="pill ${C[x.ket_qua]}">${esc(x.ket_qua)}</span></td><td>${esc(x.ly_do || '')}</td></tr>`).join(''));
        }
      };
      root.innerHTML = `<div class="wrap"><div class="chips"><button class="chip on" data-act="au-tab" data-t="audit">Nhật ký thao tác</button><button class="chip" data-act="au-tab" data-t="review">Webhook cần kiểm tra</button><button class="chip" data-act="au-tab" data-t="hooks">Tất cả webhook thanh toán</button></div><div id="au-body"></div></div>`;
      ACT['au-tab'] = (el) => { tab = el.dataset.t; $$('.chip', root).forEach((c) => c.classList.toggle('on', c === el)); M9.run(null, load); };
      await load();
    },
  };

  /* ---------- cài đặt ---------- */
  VIEWS['a-settings'] = {
    role: 'admin',
    render: async (root) => {
      const list = await M9.get('/admin/settings');
      root.innerHTML = `<div class="wrap narrow"><p class="sub-text">Các giá trị áp dụng ngay (có thể mất tối đa 30 giây).</p>${list.map((s) => `<div class="card set-row"><label class="f"><span><b>${esc(s.khoa)}</b> <span class="sub-text">${esc(s.mo_ta || '')}</span></span>
        <div class="row"><input class="flex-1" data-k="${esc(s.khoa)}" value="${esc(s.gia_tri)}" maxlength="500"><button class="btn" data-act="se-save" data-k="${esc(s.khoa)}">Lưu</button></div></label></div>`).join('')}</div>`;
      ACT['se-save'] = (el) => M9.run(el, async () => {
        const input = $(`input[data-k="${el.dataset.k}"]`, root);
        await M9.put(`/admin/settings/${el.dataset.k}`, { gia_tri: input.value });
        const c = await M9.get('/config'); M9.config = c; M9.toast('Đã lưu cài đặt');
      });
    },
  };

  /* ====================================================================
     DASHBOARD THỐNG KÊ
     ==================================================================== */
  const labelOf = (k) => (k.length === 10 ? `${k.slice(8)}/${k.slice(5, 7)}` : `${k.slice(5)}/${k.slice(2, 4)}`);
  function barChart(data, fmt) {
    if (!data.length) return '<div class="sub-text">Chưa có dữ liệu trong khoảng này.</div>';
    const h = 190, bw = 34, W = Math.max(340, data.length * bw), max = Math.max(1, ...data.map((d) => d.v)), step = Math.ceil(data.length / 18);
    return `<div class="chart-scroll"><svg viewBox="0 0 ${W} ${h}" width="${W}" height="${h}" role="img" aria-label="Biểu đồ cột">${data.map((d, i) => {
      const bh = Math.round((d.v / max) * (h - 36)), x = i * bw + 5;
      return `<g><rect class="bar" x="${x}" y="${h - 22 - bh}" width="${bw - 10}" height="${bh}" rx="3"><title>${esc(d.l)}: ${esc(fmt(d.v))}</title></rect>${i % step === 0 ? `<text class="axis" x="${x + (bw - 10) / 2}" y="${h - 7}" text-anchor="middle">${esc(d.l)}</text>` : ''}</g>`;
    }).join('')}</svg></div>`;
  }
  function lineChart(data) {
    if (!data.length) return '<div class="sub-text">Chưa có dữ liệu trong khoảng này.</div>';
    const h = 190, W = Math.max(340, data.length * 34), step = Math.ceil(data.length / 18);
    const pts = data.map((d, i) => [i * 34 + 17, h - 24 - (Math.min(100, d.v) / 100) * (h - 44)]);
    return `<div class="chart-scroll"><svg viewBox="0 0 ${W} ${h}" width="${W}" height="${h}" role="img" aria-label="Biểu đồ đường tỷ lệ lấp đầy">
      ${[0, 50, 100].map((g) => `<line class="grid-l" x1="0" x2="${W}" y1="${h - 24 - (g / 100) * (h - 44)}" y2="${h - 24 - (g / 100) * (h - 44)}"/><text class="axis" x="2" y="${h - 27 - (g / 100) * (h - 44)}">${g}%</text>`).join('')}
      <polyline class="ln" fill="none" points="${pts.map((p) => p.join(',')).join(' ')}"/>${pts.map((p, i) => `<circle class="dot" cx="${p[0]}" cy="${p[1]}" r="3.5"><title>${esc(data[i].l)}: ${data[i].v}%</title></circle>${i % step === 0 ? `<text class="axis" x="${p[0]}" y="${h - 7}" text-anchor="middle">${esc(data[i].l)}</text>` : ''}`).join('')}</svg></div>`;
  }
  const hbars = (list, fmt) => { const max = Math.max(1, ...list.map((x) => x.v)); return list.length ? list.map((x) => `<div class="hb"><span>${esc(x.l)}</span><div class="hb-track"><i style="width:${Math.round((x.v / max) * 100)}%"></i></div><b>${fmt(x.v)}</b></div>`).join('') : '<div class="sub-text">Chưa có dữ liệu.</div>'; };

  VIEWS['a-dash'] = {
    role: 'admin',
    render: async (root) => {
      const st = { from: M9.addDays(M9.today(), -29), to: M9.today(), group: 'day' };
      root.innerHTML = `<div class="wrap"><div class="card row"><label class="f inline"><span>Từ</span><input type="date" id="d-from" value="${st.from}" data-change="d-load"></label><label class="f inline"><span>Đến</span><input type="date" id="d-to" value="${st.to}" data-change="d-load"></label>
        <select id="d-group" data-change="d-load" aria-label="Nhóm theo"><option value="day">Theo ngày</option><option value="month">Theo tháng</option></select>
        <button class="btn sm" data-act="d-quick" data-n="7">7 ngày</button><button class="btn sm" data-act="d-quick" data-n="30">30 ngày</button><button class="btn sm" data-act="d-quick" data-n="90">90 ngày</button><span class="flex-1"></span><button class="btn" data-act="d-csv">Xuất CSV</button></div><div id="d-body"><div class="loading">Đang tính…</div></div></div>`;
      const qs = () => `from=${$('#d-from').value}&to=${$('#d-to').value}&group=${$('#d-group').value}`;
      const load = async () => {
        const d = await M9.get('/admin/stats?' + qs()), k = d.kpi;
        const ST = { CONFIRMED: 'Đã xác nhận', CHECKED_IN: 'Đang chơi', COMPLETED: 'Hoàn thành', CANCELLED: 'Đã hủy', EXPIRED: 'Hết hạn giữ chỗ', NO_SHOW: 'Vắng mặt', HOLDING: 'Đang giữ chỗ' };
        const total = d.trang_thai_don.reduce((a, x) => a + x.n, 0), bad = d.trang_thai_don.filter((x) => ['CANCELLED', 'EXPIRED', 'NO_SHOW'].includes(x.st)).reduce((a, x) => a + x.n, 0);
        $('#d-body').innerHTML = `<div class="kpis"><div class="card kpi"><span class="sub-text">Doanh thu</span><b>${vnd(k.doanh_thu)}</b></div><div class="card kpi"><span class="sub-text">Hoàn tiền</span><b class="txt-warn">${vnd(k.hoan_tien)}</b></div>
          <div class="card kpi"><span class="sub-text">Doanh thu thuần</span><b class="txt-ok">${vnd(k.doanh_thu_thuan)}</b></div><div class="card kpi"><span class="sub-text">Tỷ lệ lấp đầy sân</span><b>${k.ty_le_lap_day}%</b><span class="sub-text">${Math.round(k.gio_dat)} giờ được đặt</span></div>
          <div class="card kpi"><span class="sub-text">Tiền sân</span><b>${vnd(k.tien_san)}</b></div><div class="card kpi"><span class="sub-text">Tiền dịch vụ</span><b>${vnd(k.tien_dich_vu)}</b></div>
          <div class="card kpi"><span class="sub-text">Giảm giá đã cho</span><b>${vnd(k.giam_gia)}</b></div><div class="card kpi"><span class="sub-text">Tỷ lệ hủy / hết hạn / vắng</span><b>${total ? Math.round((bad / total) * 100) : 0}%</b><span class="sub-text">${bad}/${total} đơn</span></div></div>
          <div class="card"><h3>Doanh thu theo ${d.group === 'month' ? 'tháng' : 'ngày'}</h3>${barChart(d.doanh_thu.map((x) => ({ l: labelOf(x.k), v: x.doanh_thu })), vnd)}</div>
          <div class="card"><h3>Tỷ lệ lấp đầy theo ${d.group === 'month' ? 'tháng' : 'ngày'}</h3>${lineChart(d.lap_day.map((x) => ({ l: labelOf(x.k), v: x.ty_le })))}</div>
          <div class="grid cols-2"><div class="card"><h3>Giờ cao điểm (số giờ đặt)</h3>${barChart(d.gio_cao_diem.map((x) => ({ l: x.gio + 'h', v: x.gio_dat })), (v) => v + ' giờ')}</div>
            <div class="card"><h3>Lấp đầy theo sân</h3>${hbars(d.lap_day_san.map((x) => ({ l: x.san, v: x.ty_le })), (v) => v + '%')}</div></div>
          <div class="grid cols-2"><div class="card"><h3>Theo phương thức thanh toán</h3>${hbars(d.phuong_thuc.map((x) => ({ l: M9.METHOD[x.phuong_thuc] || x.phuong_thuc, v: x.doanh_thu })), vnd)}</div>
            <div class="card"><h3>Theo nhân viên thu</h3>${hbars(d.nhan_vien.map((x) => ({ l: x.ten, v: x.doanh_thu })), vnd)}</div></div>
          <div class="grid cols-2"><div class="card"><h3>Dịch vụ bán chạy</h3>${table(['Sản phẩm', 'Số lượng', 'Doanh thu'], d.top_dich_vu.map((x) => `<tr><td>${esc(x.ten)}</td><td>${x.sl}</td><td>${vnd(x.tien)}</td></tr>`).join(''))}</div>
            <div class="card"><h3>Đơn đặt sân theo trạng thái</h3>${table(['Trạng thái', 'Số đơn'], d.trang_thai_don.map((x) => `<tr><td>${ST[x.st] || x.st}</td><td>${x.n}</td></tr>`).join(''))}</div></div>`;
      };
      ACT['d-load'] = () => { if ($('#d-from').value && $('#d-to').value) M9.run(null, load); };
      ACT['d-quick'] = (el) => { $('#d-to').value = M9.today(); $('#d-from').value = M9.addDays(M9.today(), -(Number(el.dataset.n) - 1)); M9.run(null, load); };
      ACT['d-csv'] = (el) => M9.run(el, async () => {
        const res = await fetch('/api/admin/stats/export.csv?' + qs(), { headers: { Authorization: 'Bearer ' + M9.token } });
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || 'Không xuất được file');
        const url = URL.createObjectURL(await res.blob()), a = document.createElement('a');
        a.href = url; a.download = `doanh-thu_${$('#d-from').value}_${$('#d-to').value}.csv`; a.click(); URL.revokeObjectURL(url);
      });
      await load();
    },
  };
})();
