/* ===========================================================================
   server/ung-dung.js - DỰNG ỨNG DỤNG EXPRESS (middleware, 4 module, giao diện web)
   Tách riêng khỏi index.js để các bài kiểm tra có thể dùng mà không cần kết nối SQL Server.
   =========================================================================== */
require('dotenv').config();
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { chuyenLoi } = require('./db');

const app = express();

// Bảo mật tiêu đề HTTP. Giao diện không dùng onclick trong HTML nên chặn được script nhúng (CSP).
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      scriptSrcAttr: ["'none'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com'],
      imgSrc: ["'self'", 'data:', 'https:'],
      connectSrc: ["'self'"],
      frameAncestors: ["'none'"],
      upgradeInsecureRequests: null,
    },
  },
}));
app.use(express.json({ limit: '200kb' }));
app.use('/api', rateLimit({ windowMs: 60 * 1000, max: 600, standardHeaders: true, legacyHeaders: false, message: { thong_bao: 'Quá nhiều yêu cầu' } }));
app.use('/api', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

// ---- Bốn module ----
const module1 = require('./routes/module1-taikhoan');
const module2 = require('./routes/module2-datsan');
const module3 = require('./routes/module3-thanhtoan');
const module4 = require('./routes/module4-pos-thongke');

app.use('/api/tai-khoan', module1.taiKhoan);
app.use('/api/tra-cuu', module1.traCuu);
app.use('/api/thanh-toan', module3);
app.use('/api/quay', module4.quay);
app.use('/api/quan-ly', module1.quanLy);
app.use('/api/quan-ly', module2.quanLy);
app.use('/api/quan-ly', module4.quanLy);
app.use('/api', module2.router);
app.use('/api', (req, res) => res.status(404).json({ thong_bao: 'Không tìm thấy API' }));

// ---- Giao diện web (3 trang: khách, nhân viên, quản lý) ----
app.use(express.static(path.join(__dirname, '..', 'public'), { maxAge: '5m' }));

app.use((loi, req, res, next) => {
  if (loi.type === 'entity.parse.failed') return res.status(400).json({ thong_bao: 'Dữ liệu gửi lên không hợp lệ' });
  const { maTrangThai, noiDung } = chuyenLoi(loi);
  res.status(maTrangThai).json(noiDung);
});


module.exports = app;
