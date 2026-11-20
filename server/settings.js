const { rows, exec } = require('./db');

const DEF = {
  TEN_QUAN: 'Mini9 Court', DIA_CHI: '', SDT_LIEN_HE: '', EMAIL_LIEN_HE: '',
  THOI_GIAN_GIU_CHO_PHUT: '10', NO_SHOW_SAU_PHUT: '15',
  HUY_HOAN_100_TRUOC_GIO: '2', HUY_HOAN_PHAN_TRAM_MUON: '0', PHAN_TRAM_COC: '0',
  SO_DON_CHUA_THANH_TOAN_TOI_DA: '3', OTP_HIEU_LUC_PHUT: '5', OTP_NHAP_SAI_TOI_DA: '5',
  DANG_NHAP_SAI_TOI_DA: '5', KHOA_DANG_NHAP_PHUT: '15',
};
const NUMERIC = ['THOI_GIAN_GIU_CHO_PHUT', 'NO_SHOW_SAU_PHUT', 'HUY_HOAN_100_TRUOC_GIO', 'HUY_HOAN_PHAN_TRAM_MUON', 'PHAN_TRAM_COC',
  'SO_DON_CHUA_THANH_TOAN_TOI_DA', 'OTP_HIEU_LUC_PHUT', 'OTP_NHAP_SAI_TOI_DA', 'DANG_NHAP_SAI_TOI_DA', 'KHOA_DANG_NHAP_PHUT'];

let cache = null, at = 0;
async function all() {
  if (!cache || Date.now() - at > 30000) {
    const r = await rows('SELECT khoa, gia_tri FROM dbo.CauHinhHeThong');
    cache = { ...DEF, ...Object.fromEntries(r.map((x) => [x.khoa, x.gia_tri])) };
    at = Date.now();
  }
  return cache;
}
const get = async (k) => (await all())[k];
const num = async (k) => { const n = Number(await get(k)); return Number.isFinite(n) ? n : Number(DEF[k]); };
const clear = () => { cache = null; };

module.exports = { all, get, num, clear, NUMERIC, DEF };
