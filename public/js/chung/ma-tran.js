/* ===========================================================================
   js/chung/ma-tran.js - LƯỚI SÂN x KHUNG GIỜ (dùng cho cả khách đặt sân và nhân viên đặt tại quầy)

   Khung HTML (thẻ table, thanh tổng kết, nút ngày...) viết sẵn trong file HTML; file này chỉ
   dựng các ô của lưới và xử lý chọn ô. Mỗi ô là MỘT GIỜ (hai khung 30 phút).

   Trạng thái của một ô (đặt tên class để CSS tô màu):
     free (còn trống, chọn được) | booked (đã đặt) | holding (đang giữ chỗ chờ thanh toán)
     playing (đang chơi) | past (đã qua) | na (ngoài giờ mở cửa / chưa có giá)
   =========================================================================== */
const MaTran = (() => {
  const tt = { cheDoQuay: false, ngay: homNay(), mon: '', duLieu: null, daChon: new Set(), khiTiepTuc: null, khiMoDon: null };
  const NHAN_O = { booked: 'Đã đặt', holding: 'Đang giữ', playing: 'Đang chơi', past: '–', na: '–' };
  const TRANG_THAI_BAN = { 'da-dat': 'booked', 'dang-giu': 'holding', 'dang-choi': 'playing' };

  const gioDau = (gio) => bu0(gio) + ':00';
  const gioNua = (gio) => bu0(gio) + ':30';

  // Xác định trạng thái của ô (sân, giờ)
  function tinhO(san, gio) {
    const dau = gio * 60;
    const cuoi = dau + 60;
    if (dau < phutTuGio(san.mo) || cuoi > phutTuGio(san.dong)) return { loai: 'na' };

    const ban = san.ban.filter((b) => phutTuGio(b.tu) < cuoi && phutTuGio(b.den) > dau);
    if (ban.length > 0) {
      const uuTien = ['playing', 'booked', 'holding'];
      ban.sort((a, b) => uuTien.indexOf(TRANG_THAI_BAN[a.trang_thai]) - uuTien.indexOf(TRANG_THAI_BAN[b.trang_thai]));
      return { loai: TRANG_THAI_BAN[ban[0].trang_thai], ban: ban[0] };
    }

    const bayGio = tt.duLieu.bay_gio;
    if (tt.ngay < bayGio.ngay) return { loai: 'past' };
    if (tt.ngay === bayGio.ngay) {
      const phutHienTai = phutTuGio(bayGio.gio);
      // Khách online: giờ bắt đầu phải chưa qua. Quầy: chỉ cần giờ chưa kết thúc (khách vãng lai vào giữa giờ)
      if (tt.cheDoQuay ? cuoi <= phutHienTai : dau < phutHienTai) return { loai: 'past' };
    }
    const g1 = san.gia[gioDau(gio)];
    const g2 = san.gia[gioNua(gio)];
    if (g1 === undefined || g2 === undefined) return { loai: 'na' };
    return { loai: 'free', gia: (g1 + g2) / 2 };
  }

  // Gom các ô đã chọn thành các khoảng liền nhau: [{ma_san, ngay, tu, den}], kèm tổng tiền
  function tinhLuaChon() {
    const theoSan = new Map();
    for (const khoa of tt.daChon) {
      const [maSan, gio] = khoa.split('|');
      if (!theoSan.has(maSan)) theoSan.set(maSan, []);
      theoSan.get(maSan).push(Number(gio));
    }
    const khoang = [];
    const moTa = [];
    let tongTien = 0;
    for (const [maSan, dsGio] of theoSan) {
      const san = tt.duLieu.san.find((s) => s.ma_san === Number(maSan));
      dsGio.sort((a, b) => a - b);
      let dau = dsGio[0];
      let truoc = dau;
      const them = (tu, den) => {
        khoang.push({ ma_san: Number(maSan), ngay: tt.ngay, tu: gioDau(tu), den: gioDau(den + 1) });
        moTa.push(`${san.ten_san}: ${gioDau(tu)}–${gioDau(den + 1)}`);
      };
      for (let i = 1; i < dsGio.length; i++) {
        if (dsGio[i] !== truoc + 1) {
          them(dau, truoc);
          dau = dsGio[i];
        }
        truoc = dsGio[i];
      }
      them(dau, truoc);
      dsGio.forEach((g) => { tongTien += tinhO(san, g).gia || 0; });
    }
    return { khoang, moTa, tongTien, soGio: tt.daChon.size };
  }

  function taoO(san, gio) {
    const td = document.createElement('td');
    const o = tinhO(san, gio);
    const khoa = `${san.ma_san}|${gio}`;

    if (o.loai === 'free') {
      const nut = document.createElement('button');
      nut.type = 'button';
      nut.className = 'mx-c free' + (tt.daChon.has(khoa) ? ' sel' : '');
      nut.dataset.hanhDong = 'mt-chon-o';
      nut.dataset.san = san.ma_san;
      nut.dataset.gio = gio;
      nut.setAttribute('aria-pressed', String(tt.daChon.has(khoa)));
      nut.title = `${san.ten_san} ${gioDau(gio)}–${gioDau(gio + 1)}`;
      nut.textContent = dinhDangRutGon(o.gia);
      td.appendChild(nut);
    } else if (tt.cheDoQuay && o.ban && o.ban.ma_don) {
      const nut = document.createElement('button');
      nut.type = 'button';
      nut.className = 'mx-c ' + o.loai;
      nut.dataset.hanhDong = 'mt-mo-don';
      nut.dataset.id = o.ban.ma_don;
      nut.title = o.ban.so_don;
      nut.textContent = (o.ban.ten_khach || '').split(' ').pop().slice(0, 6) || NHAN_O[o.loai];
      td.appendChild(nut);
    } else {
      const span = document.createElement('span');
      span.className = 'mx-c ' + o.loai;
      span.textContent = NHAN_O[o.loai];
      td.appendChild(span);
    }
    return td;
  }

  function veLuoi() {
    const d = tt.duLieu;
    const dau = document.getElementById('mt-dau');
    const than = document.getElementById('mt-than');
    dau.replaceChildren();
    than.replaceChildren();
    if (d.san.length === 0) {
      than.innerHTML = '';
      document.getElementById('mt-huong-dan').textContent = 'Hiện chưa có sân phù hợp.';
      return;
    }
    const gioMo = Math.min(...d.san.map((s) => Math.floor(phutTuGio(s.mo) / 60)));
    const gioDong = Math.max(...d.san.map((s) => Math.ceil(phutTuGio(s.dong) / 60)));

    const thSan = document.createElement('th');
    thSan.className = 'mx-court';
    thSan.textContent = 'Sân';
    dau.appendChild(thSan);
    for (let g = gioMo; g < gioDong; g++) {
      const th = document.createElement('th');
      th.textContent = bu0(g) + 'h';
      dau.appendChild(th);
    }
    for (const san of d.san) {
      const hang = document.createElement('tr');
      const ten = document.createElement('th');
      ten.className = 'mx-court';
      const b = document.createElement('b');
      b.textContent = san.ten_san;
      const nhan = document.createElement('span');
      nhan.className = 't-tag' + (san.hang === 'VIP' ? ' vip' : '');
      nhan.textContent = san.mon === 'PICKLEBALL' ? 'Pickleball' : san.hang === 'VIP' ? 'VIP' : 'Cầu lông';
      ten.append(b, nhan);
      hang.appendChild(ten);
      for (let g = gioMo; g < gioDong; g++) hang.appendChild(taoO(san, g));
      than.appendChild(hang);
    }
    capNhatTongKet();
  }

  function capNhatTongKet() {
    const ls = tinhLuaChon();
    document.getElementById('mt-tong-ket').hidden = ls.soGio === 0;
    document.getElementById('mt-huong-dan').hidden = ls.soGio > 0;
    if (ls.soGio === 0) return;
    datChu('#mt-so-gio', `${ls.soGio} giờ`);
    datChu('#mt-mo-ta', ls.moTa.join(' · '));
    datChu('#mt-tam-tinh', `Tạm tính ${dinhDangTien(ls.tongTien)}`);
  }

  async function taiLai() {
    const duongDan = (tt.cheDoQuay ? '/quay' : '') + `/luoi?ngay=${tt.ngay}${tt.mon ? '&mon=' + tt.mon : ''}`;
    tt.duLieu = await apiGet(duongDan);
    // Bỏ các ô đang chọn mà vừa bị người khác đặt mất
    for (const khoa of [...tt.daChon]) {
      const [maSan, gio] = khoa.split('|');
      const san = tt.duLieu.san.find((s) => s.ma_san === Number(maSan));
      if (!san || tinhO(san, Number(gio)).loai !== 'free') tt.daChon.delete(khoa);
    }
    veLuoi();
  }

  function datNgay(ngay) {
    tt.ngay = ngay;
    tt.daChon.clear();
    document.getElementById('mt-ngay').value = ngay;
    datChu('#mt-thu', thuTrongTuan(ngay));
    return taiLai();
  }

  function khoiTao({ cheDoQuay, khiTiepTuc, khiMoDon }) {
    tt.cheDoQuay = !!cheDoQuay;
    tt.khiTiepTuc = khiTiepTuc;
    tt.khiMoDon = khiMoDon;
    tt.mon = '';
    document.querySelectorAll('[data-hanh-dong="mt-loc-mon"]').forEach((c) => c.classList.toggle('on', c.dataset.mon === ''));
    document.getElementById('mt-ngay').min = tt.cheDoQuay ? '' : homNay();
    datNgay(homNay()).catch(baoLoi);
    datDongHoLap(taiLai, tt.cheDoQuay ? 15000 : 20000);
  }

  HANH_DONG['mt-chon-o'] = (nut) => {
    const khoa = `${nut.dataset.san}|${nut.dataset.gio}`;
    if (tt.daChon.has(khoa)) tt.daChon.delete(khoa);
    else if (tt.daChon.size >= 24) return hienThongBao('Mỗi đơn chọn tối đa 24 giờ', 'warn');
    else tt.daChon.add(khoa);
    veLuoi();
  };
  HANH_DONG['mt-bo-chon'] = () => { tt.daChon.clear(); veLuoi(); };
  HANH_DONG['mt-tiep-tuc'] = () => {
    const ls = tinhLuaChon();
    if (ls.khoang.length > 0 && tt.khiTiepTuc) tt.khiTiepTuc({ ...ls, ngay: tt.ngay });
  };
  HANH_DONG['mt-mo-don'] = (nut) => { if (tt.khiMoDon) tt.khiMoDon(Number(nut.dataset.id)); };
  HANH_DONG['mt-ngay-truoc'] = () => {
    const ngay = congNgay(tt.ngay, -1);
    if (!tt.cheDoQuay && ngay < homNay()) return;
    datNgay(ngay).catch(baoLoi);
  };
  HANH_DONG['mt-ngay-sau'] = () => datNgay(congNgay(tt.ngay, 1)).catch(baoLoi);
  HANH_DONG['mt-loc-mon'] = (nut) => {
    document.querySelectorAll('[data-hanh-dong="mt-loc-mon"]').forEach((c) => c.classList.toggle('on', c === nut));
    tt.mon = nut.dataset.mon;
    tt.daChon.clear();
    taiLai().catch(baoLoi);
  };
  KHI_DOI['mt-doi-ngay'] = (o) => { if (o.value) datNgay(o.value).catch(baoLoi); };

  return { khoiTao, taiLai, boChon: () => { tt.daChon.clear(); veLuoi(); } };
})();
