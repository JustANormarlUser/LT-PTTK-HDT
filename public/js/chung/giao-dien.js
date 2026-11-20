/* ===========================================================================
   js/chung/giao-dien.js - CÁC HÀM LÀM VIỆC VỚI GIAO DIỆN

   Quy ước giữa HTML và JS (không dùng onclick trong HTML):
     <button data-hanh-dong="ten">      bấm nút -> chạy HANH_DONG['ten'](nut, suKien)
     <form data-form="ten">             gửi form -> chạy FORM['ten'](form, suKien)
     <input data-khi-doi="ten">         giá trị đổi  -> chạy KHI_DOI['ten'](o, suKien)
     <input data-khi-go="ten">          đang gõ      -> chạy KHI_GO['ten'](o, suKien)
   Dòng lặp lại (dòng bảng, thẻ đơn...) viết MỘT LẦN trong <template> ở file HTML;
   JS chỉ nhân bản bằng nhanBanMau() rồi điền dữ liệu bằng các thuộc tính data-truong.
   =========================================================================== */
const HANH_DONG = {};
const FORM = {};
const KHI_DOI = {};
const KHI_GO = {};

document.addEventListener('click', (suKien) => {
  const nut = suKien.target.closest('[data-hanh-dong]');
  if (!nut || nut.disabled) return;
  const ham = HANH_DONG[nut.dataset.hanhDong];
  if (ham) {
    suKien.preventDefault();
    ham(nut, suKien);
  }
});
document.addEventListener('submit', (suKien) => {
  const form = suKien.target.closest('form[data-form]');
  if (!form) return;
  suKien.preventDefault();
  const ham = FORM[form.dataset.form];
  if (ham) ham(form, suKien);
});
document.addEventListener('change', (suKien) => {
  const o = suKien.target.closest('[data-khi-doi]');
  if (o && KHI_DOI[o.dataset.khiDoi]) KHI_DOI[o.dataset.khiDoi](o, suKien);
});
document.addEventListener('input', (suKien) => {
  const o = suKien.target.closest('[data-khi-go]');
  if (o && KHI_GO[o.dataset.khiGo]) KHI_GO[o.dataset.khiGo](o, suKien);
});

/* ---------- thông báo nhỏ góc màn hình ---------- */
function hienThongBao(noiDung, loai = 'ok') {
  const vung = document.getElementById('thong-bao');
  const the = document.createElement('div');
  the.className = 'toast ' + loai;
  the.textContent = noiDung;
  vung.appendChild(the);
  setTimeout(() => the.remove(), loai === 'bad' ? 6500 : 3500);
}
const baoLoi = (loi) => hienThongBao(loi && loi.message ? loi.message : String(loi), 'bad');

// Chạy một hàm async khi bấm nút: khóa nút trong lúc chạy, có lỗi thì báo lỗi
async function chayVoiNut(nut, hamAsync) {
  if (nut) nut.disabled = true;
  try {
    return await hamAsync();
  } catch (loi) {
    baoLoi(loi);
  } finally {
    if (nut) nut.disabled = false;
  }
}

/* ---------- hộp thoại (thẻ <dialog> có sẵn trong HTML) ---------- */
function moHopThoai(id) {
  const hop = document.getElementById(id);
  if (!hop.open) hop.showModal();
  return hop;
}
function dongHopThoai(id) {
  const hop = document.getElementById(id);
  if (hop && hop.open) hop.close();
}
HANH_DONG['dong-hop-thoai'] = (nut) => nut.closest('dialog').close();

// Hỏi xác nhận. Trả về Promise<true/false>. Dùng <dialog id="hop-xac-nhan"> có sẵn trong mỗi trang HTML.
function hoiXacNhan(noiDung, tuyChon = {}) {
  return new Promise((ketThuc) => {
    const hop = document.getElementById('hop-xac-nhan');
    document.getElementById('xn-tieu-de').textContent = tuyChon.tieuDe || 'Xác nhận';
    document.getElementById('xn-noi-dung').textContent = noiDung;
    const dongY = document.getElementById('xn-dong-y');
    dongY.textContent = tuyChon.nhanDongY || 'Đồng ý';
    dongY.classList.toggle('danger', !!tuyChon.nguyHiem);
    document.getElementById('xn-khong').textContent = tuyChon.nhanKhong || 'Không';

    let daChon = false;
    const chon = (giaTri) => {
      if (daChon) return;
      daChon = true;
      hop.close();
      ketThuc(giaTri);
    };
    dongY.onclick = () => chon(true);
    document.getElementById('xn-khong').onclick = () => chon(false);
    hop.onclose = () => chon(false);
    hop.showModal();
  });
}

/* ---------- điền dữ liệu vào HTML ---------- */
const DINH_DANG = {
  tien: dinhDangTien,
  ngay: dinhDangNgay,
  'gio-ngay': dinhDangGioNgay,
  so: (v) => Number(v || 0).toLocaleString('vi-VN'),
};

function layGiaTri(duLieu, duongDan) {
  return duongDan.split('.').reduce((o, k) => (o === undefined || o === null ? undefined : o[k]), duLieu);
}

function tatCa(goc, bo) {
  return [...(goc.matches(bo) ? [goc] : []), ...goc.querySelectorAll(bo)];
}

function datNhan(phanTu, bang, khoa) {
  const [chu, mau] = bang[khoa] || [khoa, 'muted'];
  phanTu.textContent = chu;
  phanTu.className = 'pill ' + mau;
}

/* Điền dữ liệu vào một khối HTML (một dòng nhân bản từ template, hoặc một hộp thoại cố định).
     data-truong="ten_cot"          đặt chữ (thêm data-dinh-dang="tien|ngay|gio-ngay|so" để định dạng)
     data-truong-id="ten_cot"       gán giá trị vào data-id (để nút biết đang thao tác dòng nào)
     data-nhan-don / data-nhan-thanh-toan   hiện nhãn trạng thái có màu
     data-hien-neu="ten_cot"        chỉ hiện khi giá trị có (khác rỗng / 0)
     data-an-neu="ten_cot"          ẩn khi giá trị có */
function dienDuLieu(goc, duLieu) {
  tatCa(goc, '[data-truong]').forEach((o) => {
    const giaTri = layGiaTri(duLieu, o.dataset.truong);
    const dinhDang = DINH_DANG[o.dataset.dinhDang];
    o.textContent = giaTri === undefined || giaTri === null ? '' : (dinhDang ? dinhDang(giaTri) : giaTri);
  });
  tatCa(goc, '[data-truong-id]').forEach((o) => { o.dataset.id = layGiaTri(duLieu, o.dataset.truongId); });
  tatCa(goc, '[data-nhan-don]').forEach((o) => datNhan(o, NHAN_TRANG_THAI_DON, layGiaTri(duLieu, o.dataset.nhanDon)));
  tatCa(goc, '[data-nhan-thanh-toan]').forEach((o) => datNhan(o, NHAN_THANH_TOAN, layGiaTri(duLieu, o.dataset.nhanThanhToan)));
  tatCa(goc, '[data-hien-neu]').forEach((o) => { o.hidden = !layGiaTri(duLieu, o.dataset.hienNeu); });
  tatCa(goc, '[data-an-neu]').forEach((o) => { o.hidden = !!layGiaTri(duLieu, o.dataset.anNeu); });
  return goc;
}

// Nhân bản dòng đầu tiên của <template id="..."> rồi điền dữ liệu
function nhanBanMau(idMau, duLieu) {
  const mau = document.getElementById(idMau);
  const ban = mau.content.firstElementChild.cloneNode(true);
  return duLieu ? dienDuLieu(ban, duLieu) : ban;
}

// Xóa nội dung phanTuCha rồi thêm mỗi phần tử của danhSach một dòng nhân bản từ template.
// Danh sách rỗng: hiện dòng thông báo lấy từ thuộc tính data-rong của phanTuCha.
function doDanhSach(phanTuCha, danhSach, idMau, hamBoSung) {
  phanTuCha.replaceChildren();
  if (danhSach.length === 0 && phanTuCha.dataset.rong) {
    if (phanTuCha.tagName === 'TBODY') {
      const hang = document.createElement('tr');
      const o = document.createElement('td');
      o.colSpan = phanTuCha.closest('table').querySelectorAll('thead th').length;
      o.className = 'txt-center sub-text';
      o.textContent = phanTuCha.dataset.rong;
      hang.appendChild(o);
      phanTuCha.appendChild(hang);
    } else {
      const p = document.createElement('p');
      p.className = 'sub-text';
      p.textContent = phanTuCha.dataset.rong;
      phanTuCha.appendChild(p);
    }
    return;
  }
  for (const phanTu of danhSach) {
    const dong = nhanBanMau(idMau, phanTu);
    if (hamBoSung) hamBoSung(dong, phanTu);
    phanTuCha.appendChild(dong);
  }
}

const datChu = (selector, noiDung) => { document.querySelector(selector).textContent = noiDung; };
const hienAn = (selector, hien) => { document.querySelector(selector).hidden = !hien; };

/* ---------- đọc / ghi form ---------- */
function docForm(form) {
  const ketQua = {};
  for (const o of form.elements) {
    if (!o.name) continue;
    if (o.type === 'checkbox') ketQua[o.name] = o.checked;
    else if (o.type === 'number') ketQua[o.name] = o.value === '' ? null : Number(o.value);
    else ketQua[o.name] = o.value.trim();
  }
  return ketQua;
}

function dienForm(form, duLieu) {
  for (const o of form.elements) {
    if (!o.name) continue;
    const giaTri = duLieu ? duLieu[o.name] : undefined;
    if (o.type === 'checkbox') o.checked = duLieu ? !!giaTri : o.defaultChecked;
    else o.value = giaTri === undefined || giaTri === null ? '' : giaTri;
  }
}

function hienLoiForm(form, noiDung) {
  const o = form.querySelector('.loi-form');
  if (!o) return;
  o.textContent = noiDung || '';
  o.hidden = !noiDung;
}

// Gửi form: khóa nút gửi, hiện lỗi ngay trong form nếu có
async function guiForm(form, hamAsync) {
  const nut = form.querySelector('button.primary');
  hienLoiForm(form, '');
  if (nut) nut.disabled = true;
  try {
    return await hamAsync();
  } catch (loi) {
    hienLoiForm(form, loi.message);
    return undefined;
  } finally {
    if (nut) nut.disabled = false;
  }
}
