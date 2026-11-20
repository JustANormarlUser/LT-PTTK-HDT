/* ===========================================================================
   server/db.js - KẾT NỐI SQL SERVER
   Mọi truy vấn trong hệ thống đều đi qua các hàm ở file này.
   Thông tin kết nối đọc từ file .env (xem .env.example).
   =========================================================================== */
require('dotenv').config();
const sql = require('mssql');

class LoiHttp extends Error {
  constructor(maTrangThai, thongBao, them) {
    super(thongBao);
    this.maTrangThai = maTrangThai;
    this.them = them;
  }
}

// ---- Cấu hình kết nối ----
const cauHinh = {
  server: process.env.DB_SERVER || 'localhost',
  database: process.env.DB_NAME || 'QuanLyDatSan',
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  options: {
    encrypt: process.env.DB_ENCRYPT === 'true',
    trustServerCertificate: process.env.DB_TRUST_CERT !== 'false',
    enableArithAbort: true,
    useUTC: false,
  },
  pool: { max: 10, min: 0, idleTimeoutMillis: 30000 },
  requestTimeout: 30000,
  connectionTimeout: 15000,
};

// Có tên instance (ví dụ SQLEXPRESS) thì dùng instance, không thì dùng cổng
if (process.env.DB_INSTANCE) {
  cauHinh.options.instanceName = process.env.DB_INSTANCE;
} else {
  cauHinh.port = Number(process.env.DB_PORT || 1433);
}

let keNoi = null;

function layKetNoi() {
  if (!keNoi) {
    keNoi = new sql.ConnectionPool(cauHinh).connect().catch((loi) => {
      keNoi = null;
      throw loi;
    });
  }
  return keNoi;
}

// Số rất lớn (BIGINT) phải khai báo kiểu rõ ràng
const soLon = (giaTri) => ({ __kieu: sql.BigInt, giaTri });

function ganThamSo(yeuCau, thamSo) {
  for (const ten of Object.keys(thamSo || {})) {
    const giaTri = thamSo[ten];
    if (giaTri && giaTri.__kieu) {
      yeuCau.input(ten, giaTri.__kieu, giaTri.giaTri);
    } else {
      yeuCau.input(ten, giaTri === undefined ? null : giaTri);
    }
  }
}

// Chạy một câu SQL. Tham số truyền dạng { ten: giatri } và viết @ten trong câu SQL.
// Có "gd" (giao dịch) thì chạy trong giao dịch đó.
async function truyVan(cauSql, thamSo, gd) {
  const yeuCau = gd ? new sql.Request(gd) : (await layKetNoi()).request();
  ganThamSo(yeuCau, thamSo);
  return yeuCau.query(cauSql);
}

const layNhieuDong = async (cauSql, thamSo, gd) => (await truyVan(cauSql, thamSo, gd)).recordset;
const layMotDong = async (cauSql, thamSo, gd) => (await truyVan(cauSql, thamSo, gd)).recordset[0];
const thucThi = async (cauSql, thamSo, gd) => (await truyVan(cauSql, thamSo, gd)).rowsAffected.reduce((a, b) => a + b, 0);

// Giao dịch: hoặc làm hết mọi bước, hoặc có lỗi thì quay lại như chưa làm gì.
async function giaoDich(hamLam) {
  const gd = new sql.Transaction(await layKetNoi());
  await gd.begin();
  try {
    const ketQua = await hamLam(gd);
    await gd.commit();
    return ketQua;
  } catch (loi) {
    try {
      await gd.rollback();
    } catch (_) {
      // trigger đã tự rollback rồi, bỏ qua
    }
    throw loi;
  }
}

const maLoiSql = (loi) => loi.number || (loi.originalError && loi.originalError.number);

// Đổi lỗi kỹ thuật thành thông báo dễ hiểu cho người dùng
function chuyenLoi(loi) {
  if (loi instanceof LoiHttp) {
    return { maTrangThai: loi.maTrangThai, noiDung: { thong_bao: loi.message, ...(loi.them || {}) } };
  }
  const ma = maLoiSql(loi);
  if (ma === 50001) return { maTrangThai: 409, noiDung: { thong_bao: loi.message } };
  if (ma === 2601 || ma === 2627) return { maTrangThai: 409, noiDung: { thong_bao: 'Dữ liệu bị trùng với bản ghi đã có.' } };
  if (ma === 547) return { maTrangThai: 409, noiDung: { thong_bao: 'Không thực hiện được: dữ liệu đang được sử dụng hoặc vi phạm ràng buộc.' } };
  console.error('[LỖI]', loi);
  return { maTrangThai: 500, noiDung: { thong_bao: 'Lỗi hệ thống. Vui lòng thử lại.' } };
}

module.exports = { sql, cauHinh, layKetNoi, truyVan, layNhieuDong, layMotDong, thucThi, giaoDich, soLon, LoiHttp, chuyenLoi, maLoiSql };
