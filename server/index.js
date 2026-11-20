/* ===========================================================================
   server/index.js - ĐIỂM KHỞI ĐỘNG CỦA MÁY CHỦ WEB
   Chạy bằng:  npm start   (đọc cấu hình từ file .env)
   =========================================================================== */
require('dotenv').config();
const { layKetNoi, cauHinh } = require('./db');

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  console.error('LỖI: JWT_SECRET chưa đặt hoặc quá ngắn (cần từ 32 ký tự). Xem hướng dẫn trong file .env.example');
  process.exit(1);
}

const app = require('./ung-dung');
const cong = Number(process.env.PORT) || 3000;
layKetNoi().then(() => {
  console.log(`Đã kết nối SQL Server: ${cauHinh.server}${cauHinh.options.instanceName ? '\\' + cauHinh.options.instanceName : ':' + cauHinh.port} / ${cauHinh.database}`);
  app.listen(cong, () => {
    const payos = require('./services/thanhToan').dangDungPayosThat() ? 'THẬT' : 'DEMO';
    const email = require('./services/email').coSmtp ? 'SMTP' : 'in ra console';
    console.log(`Mini9 Court chạy tại http://localhost:${cong}   (PayOS: ${payos}, Email: ${email})`);
    require('./services/viecNen').khoiDong();
  });
}).catch((loi) => {
  console.error('\nKHÔNG KẾT NỐI ĐƯỢC SQL SERVER:', loi.message);
  console.error('Hãy chạy:  npm run kiem-tra-db   để biết chính xác sai ở đâu (xem README mục "Kết nối SQL Server").');
  process.exit(1);
});
