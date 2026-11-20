/* ===========================================================================
   js/quan-ly/bieu-do.js - VẼ BIỂU ĐỒ BẰNG SVG THUẦN (không cần thư viện ngoài)
   Mỗi hàm nhận phần tử cha và mảng dữ liệu [{ nhan, gia_tri }], rồi vẽ vào phần tử cha.
   =========================================================================== */
const SVG_NS = 'http://www.w3.org/2000/svg';

function taoSvg(ten, thuocTinh = {}, noiDung) {
  const phanTu = document.createElementNS(SVG_NS, ten);
  for (const khoa of Object.keys(thuocTinh)) phanTu.setAttribute(khoa, thuocTinh[khoa]);
  if (noiDung !== undefined) phanTu.textContent = noiDung;
  return phanTu;
}

// "2026-11-05" -> "05/11",  "2026-11" -> "11/26"
function nhanMocThoiGian(moc) {
  return moc.length === 10 ? `${moc.slice(8)}/${moc.slice(5, 7)}` : `${moc.slice(5)}/${moc.slice(2, 4)}`;
}

function bieuDoTrong(cha) {
  cha.replaceChildren();
  const p = document.createElement('p');
  p.className = 'sub-text';
  p.textContent = 'Chưa có dữ liệu trong khoảng này.';
  cha.appendChild(p);
}

function veBieuDoCot(cha, duLieu, dinhDangGiaTri) {
  cha.replaceChildren();
  if (duLieu.length === 0) return bieuDoTrong(cha);
  const cao = 190;
  const rongCot = 34;
  const rong = Math.max(340, duLieu.length * rongCot);
  const lonNhat = Math.max(1, ...duLieu.map((d) => d.gia_tri));
  const buocNhan = Math.ceil(duLieu.length / 18);

  const svg = taoSvg('svg', { viewBox: `0 0 ${rong} ${cao}`, width: rong, height: cao, role: 'img', 'aria-label': 'Biểu đồ cột' });
  duLieu.forEach((d, i) => {
    const caoCot = Math.round((d.gia_tri / lonNhat) * (cao - 36));
    const x = i * rongCot + 5;
    const cot = taoSvg('rect', { class: 'bar', x, y: cao - 22 - caoCot, width: rongCot - 10, height: caoCot, rx: 3 });
    cot.appendChild(taoSvg('title', {}, `${d.nhan}: ${dinhDangGiaTri(d.gia_tri)}`));
    svg.appendChild(cot);
    if (i % buocNhan === 0) svg.appendChild(taoSvg('text', { class: 'axis', x: x + (rongCot - 10) / 2, y: cao - 7, 'text-anchor': 'middle' }, d.nhan));
  });
  const khung = document.createElement('div');
  khung.className = 'chart-scroll';
  khung.appendChild(svg);
  cha.appendChild(khung);
}

// Biểu đồ đường cho phần trăm (0-100)
function veBieuDoDuong(cha, duLieu) {
  cha.replaceChildren();
  if (duLieu.length === 0) return bieuDoTrong(cha);
  const cao = 190;
  const rong = Math.max(340, duLieu.length * 34);
  const buocNhan = Math.ceil(duLieu.length / 18);
  const yTheo = (v) => cao - 24 - (Math.min(100, v) / 100) * (cao - 44);

  const svg = taoSvg('svg', { viewBox: `0 0 ${rong} ${cao}`, width: rong, height: cao, role: 'img', 'aria-label': 'Biểu đồ đường tỷ lệ lấp đầy' });
  [0, 50, 100].forEach((moc) => {
    svg.appendChild(taoSvg('line', { class: 'grid-l', x1: 0, x2: rong, y1: yTheo(moc), y2: yTheo(moc) }));
    svg.appendChild(taoSvg('text', { class: 'axis', x: 2, y: yTheo(moc) - 3 }, `${moc}%`));
  });
  const diem = duLieu.map((d, i) => [i * 34 + 17, yTheo(d.gia_tri)]);
  svg.appendChild(taoSvg('polyline', { class: 'ln', fill: 'none', points: diem.map((p) => p.join(',')).join(' ') }));
  diem.forEach((p, i) => {
    const cham = taoSvg('circle', { class: 'dot', cx: p[0], cy: p[1], r: 3.5 });
    cham.appendChild(taoSvg('title', {}, `${duLieu[i].nhan}: ${duLieu[i].gia_tri}%`));
    svg.appendChild(cham);
    if (i % buocNhan === 0) svg.appendChild(taoSvg('text', { class: 'axis', x: p[0], y: cao - 7, 'text-anchor': 'middle' }, duLieu[i].nhan));
  });
  const khung = document.createElement('div');
  khung.className = 'chart-scroll';
  khung.appendChild(svg);
  cha.appendChild(khung);
}

// Thanh ngang: mỗi dòng một nhãn, một thanh, một giá trị
function veThanhNgang(cha, duLieu, dinhDangGiaTri) {
  cha.replaceChildren();
  if (duLieu.length === 0) return bieuDoTrong(cha);
  const lonNhat = Math.max(1, ...duLieu.map((d) => d.gia_tri));
  for (const d of duLieu) {
    const dong = document.createElement('div');
    dong.className = 'hb';
    const nhan = document.createElement('span');
    nhan.textContent = d.nhan;
    const nen = document.createElement('div');
    nen.className = 'hb-track';
    const thanh = document.createElement('i');
    thanh.style.width = `${Math.round((d.gia_tri / lonNhat) * 100)}%`;
    nen.appendChild(thanh);
    const giaTri = document.createElement('b');
    giaTri.textContent = dinhDangGiaTri(d.gia_tri);
    dong.append(nhan, nen, giaTri);
    cha.appendChild(dong);
  }
}
