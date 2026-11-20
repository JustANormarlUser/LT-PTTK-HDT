/* ===========================================================================
   js/khach/trang-chu.js - TRANG CHỦ: thông báo, giới thiệu các loại sân, video hướng dẫn

   Dữ liệu lấy từ 2 nơi:
     - GET /api/san                  -> các loại sân, giá, sân nào đang ngừng hoạt động (tự hiện thông báo bảo trì)
     - /du-lieu-trang-chu.json       -> thông báo viết tay, video tự tải (video_noi_bat) và video đề xuất (video)
   =========================================================================== */

// Dòng giới thiệu từng loại sân (khóa: MÔN|HẠNG). Sửa chữ ở đây cho hợp với quán của bạn.
const MO_TA_LOAI = {
    'BADMINTON|THUONG': 'Sân cầu lông tiêu chuẩn, phù hợp chơi phong trào và luyện tập.',
    'BADMINTON|VIP': 'Sân cầu lông hạng VIP.',
    'PICKLEBALL|THUONG': 'Sân pickleball cho cả người mới và người chơi lâu năm.',
};

const BIEU_TUONG_TB = { info: 'i', ok: '✓', warn: '!', bad: '!' };

/* ---------- Thông báo trên cùng ---------- */
function veThongBao(dsSan, thongBaoTay) {
    const ds = [];
    for (const t of thongBaoTay) {
        if (t && t.hien !== false && t.noi_dung) {
            ds.push({ loai: BIEU_TUONG_TB[t.loai] ? t.loai : 'info', noi_dung: String(t.noi_dung) });
        }
    }
    const ngung = dsSan.filter((s) => s.trang_thai === 'INACTIVE').map((s) => s.ten_san);
    if (ngung.length > 0) {
        ds.push({ loai: 'warn', noi_dung: `${ngung.join(', ')} đang tạm ngừng hoạt động (bảo trì). Vui lòng chọn sân khác.` });
    }

    const khung = document.getElementById('gt-thong-bao');
    doDanhSach(khung, ds.map((t) => ({ ...t, bieu_tuong: BIEU_TUONG_TB[t.loai] })), 'mau-thong-bao', (the, t) => {
        the.classList.add('tb-' + t.loai);
    });
    khung.hidden = ds.length === 0;
}

/* ---------- Giới thiệu các loại sân ---------- */
function veLoaiSan(dsSan) {
    const nhom = new Map();
    for (const s of dsSan) {
        if (!nhom.has(s.ten_loai)) nhom.set(s.ten_loai, { ten_loai: s.ten_loai, mon: s.mon, hang: s.hang, san: [] });
        nhom.get(s.ten_loai).san.push(s);
    }

    const duLieu = [...nhom.values()].map((n) => {
        const gia = n.san.flatMap((s) => [Number(s.gia_thap_diem), Number(s.gia_cao_diem)]).filter((g) => g > 0);
        const thap = gia.length ? Math.min(...gia) : 0;
        const cao = gia.length ? Math.max(...gia) : 0;
        const dangMo = n.san.filter((s) => s.trang_thai !== 'INACTIVE').length;
        return {
            ten_loai: n.ten_loai,
            nhan_mon: n.mon === 'PICKLEBALL' ? 'Pickleball' : n.hang === 'VIP' ? 'VIP' : 'Cầu lông',
            mo_ta: MO_TA_LOAI[`${n.mon}|${n.hang}`] || '',
            gia: !thap ? 'Liên hệ' : thap === cao ? dinhDangTien(thap) : `${dinhDangTien(thap)} – ${dinhDangTien(cao)}`,
            co_gia: thap > 0,
            so_san: dangMo > 0 ? `${dangMo} sân` : 'Tạm ngừng',
            danh_sach: n.san.map((s) => (s.trang_thai === 'INACTIVE' ? `${s.ten_san} (tạm ngừng)` : s.ten_san)).join(' · '),
            _vip: n.hang === 'VIP',
        };
    });

    doDanhSach(document.getElementById('gt-loai-san'), duLieu, 'mau-loai-san', (the, n) => {
        if (n._vip) the.querySelector('.t-tag').classList.add('vip');
    });
}

/* ---------- Video ---------- */
// Lấy mã video 11 ký tự từ nhiều kiểu link YouTube. Trả null nếu không nhận ra.
function layMaVideo(url) {
    try {
        const u = new URL(String(url).trim());
        let ma = null;
        if (u.hostname === 'youtu.be') {
            ma = u.pathname.slice(1).split('/')[0];
        } else if (/(^|\.)youtube\.com$/.test(u.hostname)) {
            if (u.pathname === '/watch') ma = u.searchParams.get('v');
            else {
                const m = u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]+)/);
                ma = m ? m[1] : null;
            }
        }
        return ma && /^[\w-]{11}$/.test(ma) ? ma : null;
    } catch (loi) {
        return null;
    }
}

// Nhận link YouTube hoặc TikTok (video đề xuất: bấm vào là mở tab mới). Trả null nếu không nhận ra.
function phanTichVideo(v) {
    const ma = layMaVideo(v.url);
    if (ma) {
        return { nen_tang: 'YouTube', href: `https://www.youtube.com/watch?v=${ma}`, anh: v.anh || `https://i.ytimg.com/vi/${ma}/hqdefault.jpg` };
    }
    try {
        const u = new URL(String(v.url).trim());
        if (/^https?:$/.test(u.protocol) && /(^|\.)tiktok\.com$/.test(u.hostname)) {
            // TikTok không cho lấy hình tự động, nên hình đại diện phải do bạn điền ở trường "anh"
            return { nen_tang: 'TikTok', href: u.href, anh: v.anh || '' };
        }
    } catch (loi) { /* link sai thì bỏ qua */ }
    return null;
}

// Các môn có nút lọc ở mục "Video đề xuất" (khóa dùng cho trường "mon" trong file JSON)
const MON_VIDEO = { 'cau-long': 'Cầu lông', pickleball: 'Pickleball' };

// Video đề xuất: lưới thẻ, bấm vào mở YouTube / TikTok ở tab mới. Trả về số thẻ đã vẽ.
function veVideo(dsVideo) {
    const duLieu = [];
    for (const v of dsVideo) {
        const t = v && v.tieu_de ? phanTichVideo(v) : null;
        if (!t) continue; // bỏ dòng thiếu tên hoặc link sai
        duLieu.push({ tieu_de: String(v.tieu_de), kenh: v.kenh || '', thoi_luong: v.thoi_luong || '', _nen_tang: t.nen_tang, _href: t.href, _anh: t.anh, _mon: MON_VIDEO[v.mon] ? v.mon : '' });
    }
    doDanhSach(document.getElementById('gt-video'), duLieu, 'mau-video', (the, v) => {
        the.href = v._href;
        the.dataset.mon = v._mon;
        const khungAnh = the.querySelector('.yt-anh');
        const img = the.querySelector('img');
        if (v._anh) img.src = v._anh;
        else { img.remove(); khungAnh.classList.add('yt-khong-anh'); }
        if (v._nen_tang === 'TikTok') the.classList.add('yt-tiktok');
        const nhan = document.createElement('span');
        nhan.className = 'yt-nen';
        nhan.textContent = v._nen_tang;
        khungAnh.appendChild(nhan);
    });
    veNutLocVideo(duLieu);
    return duLieu.length;
}

// Nút lọc theo môn ("Tất cả", "Cầu lông", "Pickleball"). Chỉ hiện khi có video của ít nhất 2 môn.
function veNutLocVideo(duLieu) {
    const khung = document.getElementById('gt-loc-video');
    if (!khung) return;
    const dem = {};
    for (const v of duLieu) if (v._mon) dem[v._mon] = (dem[v._mon] || 0) + 1;
    const cacMon = Object.keys(MON_VIDEO).filter((m) => dem[m]);
    khung.innerHTML = '';
    khung.hidden = cacMon.length < 2;
    if (khung.hidden) return;
    const themNut = (ma, chu, dangChon) => {
        const nut = document.createElement('button');
        nut.type = 'button';
        nut.className = 'chip' + (dangChon ? ' on' : '');
        nut.dataset.mon = ma;
        nut.textContent = chu;
        khung.appendChild(nut);
    };
    themNut('', `Tất cả (${duLieu.length})`, true);
    for (const m of cacMon) themNut(m, `${MON_VIDEO[m]} (${dem[m]})`, false);
}

// Video tự tải về (nằm trong public/video/): phát ngay trên trang bằng thẻ <video>. Trả về số video đã vẽ.
function tenFileHopLe(f) {
    return /^[\w\-./]+\.(mp4|webm|ogv)$/i.test(f) && !f.includes('..') && !f.startsWith('/');
}

function veVideoNoiBat(dsVideo) {
    const khung = document.getElementById('gt-noi-bat');
    if (!khung) return 0;
    khung.innerHTML = '';
    let dem = 0;
    for (const v of dsVideo) {
        const f = v && v.file ? String(v.file).trim() : '';
        if (!v || !v.tieu_de || !tenFileHopLe(f)) continue; // bỏ dòng thiếu tên hoặc tên file sai
        const the = document.createElement('figure');
        the.className = 'vd-nb';
        const vd = document.createElement('video');
        vd.src = `${f}#t=0.1`; // #t=0.1 để trình duyệt hiện khung hình đầu làm ảnh nền
        vd.controls = true;
        vd.preload = 'metadata';
        vd.playsInline = true;
        if (v.anh) vd.poster = String(v.anh);
        vd.setAttribute('aria-label', String(v.tieu_de));
        const chu = document.createElement('figcaption');
        chu.textContent = String(v.tieu_de);
        the.append(vd, chu);
        khung.appendChild(the);
        dem++;
    }
    return dem;
}

// Vẽ cả mục video: 2 video tự tải ở trên (video_noi_bat), video đề xuất ở dưới (video). Trống cả hai thì ẩn mục.
function veKhungVideo(duLieu) {
    const noiBat = veVideoNoiBat(Array.isArray(duLieu.video_noi_bat) ? duLieu.video_noi_bat : []);
    const deXuat = veVideo(Array.isArray(duLieu.video) ? duLieu.video : []);
    const tieuDe = document.getElementById('gt-de-xuat-tieu-de');
    if (tieuDe) tieuDe.hidden = !(noiBat > 0 && deXuat > 0); // chỉ hiện chữ "Video đề xuất" khi có cả hai nhóm
    document.getElementById('gt-khung-video').hidden = noiBat + deXuat === 0;
}

async function taiDuLieuTrangChu() {
    try {
        const p = await fetch('/du-lieu-trang-chu.json', { cache: 'no-cache' });
        return p.ok ? await p.json() : {};
    } catch (loi) {
        return {}; // thiếu file hoặc sai định dạng JSON thì chỉ ẩn thông báo và video
    }
}

TRANG['gioi-thieu'] = {
    tai: async () => {
        const [dsSan, duLieu] = await Promise.all([apiGet('/san'), taiDuLieuTrangChu()]);
        veThongBao(dsSan, Array.isArray(duLieu.thong_bao) ? duLieu.thong_bao : []);
        veLoaiSan(dsSan);
        veKhungVideo(duLieu);
        datChu('#gt-buoc-giu', CAU_HINH_WEB.phut_giu_cho);

        // Thông báo (sân bảo trì, sửa file json) tự cập nhật mỗi phút; phần còn lại giữ nguyên
        datDongHoLap(async () => {
            const [san, json] = await Promise.all([apiGet('/san'), taiDuLieuTrangChu()]);
            veThongBao(san, Array.isArray(json.thong_bao) ? json.thong_bao : []);
        }, 60000);
    },
};

/* ---------- Mô hình sân 3D: nghiêng nhẹ theo con trỏ chuột ---------- */
(function khoiTaoSan3D() {
    const hero = document.querySelector('.hero-san');
    const stage = document.querySelector('.san3d-stage');
    if (!hero || !stage) return;
    // Chỉ bật khi có chuột và người dùng không tắt hiệu ứng chuyển động; thiếu matchMedia thì bỏ qua (đây chỉ là trang trí)
    if (typeof window.matchMedia !== 'function') return;
    if (!window.matchMedia('(hover: hover)').matches || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    hero.addEventListener('pointermove', (e) => {
        const r = hero.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width - 0.5;
        const y = (e.clientY - r.top) / r.height - 0.5;
        stage.style.setProperty('--rz', `${-18 + x * 18}deg`);
        stage.style.setProperty('--rx', `${58 + y * 12}deg`);
    });
    hero.addEventListener('pointerleave', () => {
        stage.style.removeProperty('--rz');
        stage.style.removeProperty('--rx');
    });
})();

/* ---------- Bấm nút lọc: ẩn / hiện thẻ video đề xuất theo môn ---------- */
(function khoiTaoLocVideo() {
    const khung = document.getElementById('gt-loc-video');
    if (!khung) return;
    khung.addEventListener('click', (e) => {
        const nut = e.target.closest('.chip');
        if (!nut) return;
        const mon = nut.dataset.mon;
        for (const n of khung.querySelectorAll('.chip')) n.classList.toggle('on', n === nut);
        for (const the of document.querySelectorAll('#gt-video .yt')) the.hidden = mon !== '' && the.dataset.mon !== mon;
    });
})();