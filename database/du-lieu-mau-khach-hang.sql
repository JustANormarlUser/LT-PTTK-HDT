/* ============================================================================
   DỮ LIỆU MẪU THUẦN INSERT: 10 KHÁCH HÀNG VÀ 79 ĐƠN ĐẶT SÂN (để xem thống kê)

   Cách dùng: chạy QuanLyDatSan.sql trước, rồi mở file này trong SSMS và Execute.
   - Mọi dữ liệu là INSERT ... VALUES với số liệu cố định (tổng tiền, cọc, giá từng khung đã tính sẵn).
     Chỉ NGÀY được tính theo hôm nay (DATEADD từ @hom_nay) để biểu đồ luôn nằm trong 30 ngày gần nhất.
   - Chạy lại nhiều lần được: phần 1 xóa dữ liệu mẫu cũ (đơn có ghi chú "[DỮ LIỆU MẪU]") và trả lại kho.
   - Cả phần 2 chạy trong một giao dịch: lỗi (ví dụ trùng khung giờ với đơn thật) thì hoàn tác hết.
   - Không đụng đơn thật. Không tạo ThongBao nên không có email nào được gửi.
   - SĐT 0900000001..0900000010 và email @example.com là dữ liệu giả.
   - Đơn có mã MN-MAU-xxxx. Hóa đơn HD-MAU-xxxx.
   ============================================================================ */
USE QuanLyDatSan;
GO
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
SET ARITHABORT ON;
GO

/* ---------------------------------------------------------------------------
   1. XÓA DỮ LIỆU MẪU CŨ (nếu có) VÀ TRẢ LẠI KHO
   --------------------------------------------------------------------------- */
UPDATE sp SET sp.so_luong_ton = sp.so_luong_ton + x.sl
FROM dbo.SanPham sp
JOIN (SELECT dv.ma_san_pham, SUM(dv.so_luong) AS sl
      FROM dbo.DichVuDonDat dv
      JOIN dbo.DonDatSan d ON d.ma_don = dv.ma_don
      JOIN dbo.SanPham p ON p.ma_san_pham = dv.ma_san_pham
      WHERE d.ghi_chu = N'[DỮ LIỆU MẪU]' AND d.trang_thai_don NOT IN ('CANCELLED', 'EXPIRED') AND p.loai_san_pham <> 'THUE_DO'
      GROUP BY dv.ma_san_pham) x ON x.ma_san_pham = sp.ma_san_pham;
DELETE FROM dbo.HoanTien  WHERE ma_don IN (SELECT ma_don FROM dbo.DonDatSan WHERE ghi_chu = N'[DỮ LIỆU MẪU]');
DELETE FROM dbo.ThanhToan WHERE ma_don IN (SELECT ma_don FROM dbo.DonDatSan WHERE ghi_chu = N'[DỮ LIỆU MẪU]');
DELETE FROM dbo.HoaDon    WHERE ma_don IN (SELECT ma_don FROM dbo.DonDatSan WHERE ghi_chu = N'[DỮ LIỆU MẪU]');
DELETE FROM dbo.ThongBao  WHERE ma_don IN (SELECT ma_don FROM dbo.DonDatSan WHERE ghi_chu = N'[DỮ LIỆU MẪU]');
DELETE FROM dbo.DonDatSan WHERE ghi_chu = N'[DỮ LIỆU MẪU]';   -- ChiTietDonDat và DichVuDonDat xóa theo (CASCADE)
GO

/* ---------------------------------------------------------------------------
   2. DỮ LIỆU MẪU
   --------------------------------------------------------------------------- */
SET XACT_ABORT ON;
BEGIN TRANSACTION;

DECLARE @hom_nay DATE = CAST(SYSDATETIME() AS DATE);
DECLARE @h0 DATETIME2(0) = CAST(@hom_nay AS DATETIME2(0));   -- 00:00 hôm nay
DECLARE @lan  INT = ISNULL((SELECT ma_nguoi_dung FROM dbo.NguoiDung WHERE ten_dang_nhap = 'nv.lan'),  (SELECT TOP 1 ma_nguoi_dung FROM dbo.NguoiDung ORDER BY ma_nguoi_dung));
DECLARE @hung INT = ISNULL((SELECT ma_nguoi_dung FROM dbo.NguoiDung WHERE ten_dang_nhap = 'nv.hung'), (SELECT TOP 1 ma_nguoi_dung FROM dbo.NguoiDung ORDER BY ma_nguoi_dung));

/* ---- 2.1 KhachHang (bỏ qua nếu số điện thoại hoặc mã đã có) ---- */
INSERT INTO dbo.KhachHang (ma_code, so_dien_thoai, ten, email, ngay_tao)
SELECT v.ma, v.sdt, v.ten, v.email, DATEADD(DAY, -32, SYSDATETIME())
FROM (VALUES
    ('KH-A4M7Q2XP', '0900000001', N'Nguyễn Văn An', 'an.nguyen@example.com'),
    ('KH-B8N3R5YT', '0900000002', N'Trần Thị Bích', 'bich.tran@example.com'),
    ('KH-C6P9S2ZU', '0900000003', N'Lê Hoàng Cường', 'cuong.le@example.com'),
    ('KH-D3Q7T4WK', '0900000004', N'Phạm Minh Đức', 'duc.pham@example.com'),
    ('KH-E5R2U8VH', '0900000005', N'Võ Thị Giang', 'giang.vo@example.com'),
    ('KH-F9S4V6XJ', '0900000006', N'Đặng Quốc Huy', 'huy.dang@example.com'),
    ('KH-G2T8W3YM', '0900000007', N'Bùi Thu Hà', 'ha.bui@example.com'),
    ('KH-H7U5X9ZN', '0900000008', N'Hoàng Gia Khang', 'khang.hoang@example.com'),
    ('KH-J4V3Y6AQ', '0900000009', N'Ngô Thanh Lâm', 'lam.ngo@example.com'),
    ('KH-K8W2Z7BR', '0900000010', N'Đỗ Mỹ Linh', 'linh.do@example.com')
) AS v (ma, sdt, ten, email)
WHERE NOT EXISTS (SELECT 1 FROM dbo.KhachHang k WHERE k.so_dien_thoai = v.sdt OR k.ma_code = v.ma);

/* ---- 2.2 DonDatSan ---- */
INSERT INTO dbo.DonDatSan (so_don, ma_nhan_vien_tao, kenh_dat, loai_don, ten_khach, sdt_khach, email_khach, tong_tien, tien_coc,
                           trang_thai_thanh_toan, trang_thai_don, het_han_giu_cho, gio_vao_thuc_te, gio_ra_thuc_te,
                           ghi_chu, huy_luc, ly_do_huy, ma_nguoi_huy, ngay_tao)
VALUES
('MN-MAU-0001', @lan, 'POS', 'DAT_SAN', N'Nguyễn Văn An', '0900000001', 'an.nguyen@example.com', 76000, 0, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -29160, @h0), DATEADD(MINUTE, -29095, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -30720, @h0)),  -- Nguyễn Văn An | POS | COMPLETED | S01 18:00 -21d
('MN-MAU-0002', NULL, 'ONLINE', 'DAT_SAN', N'Nguyễn Văn An', '0900000001', 'an.nguyen@example.com', 160000, 16000, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -19020, @h0), DATEADD(MINUTE, -18895, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -20580, @h0)),  -- Nguyễn Văn An | ONLINE | COMPLETED | S02 19:00 -14d
('MN-MAU-0003', @hung, 'POS', 'DAT_SAN', N'Nguyễn Văn An', '0900000001', 'an.nguyen@example.com', 60000, 0, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -9000, @h0), DATEADD(MINUTE, -8935, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -10560, @h0)),  -- Nguyễn Văn An | POS | COMPLETED | S01 18:00 -7d
('MN-MAU-0004', NULL, 'ONLINE', 'DAT_SAN', N'Trần Thị Bích', '0900000002', 'bich.tran@example.com', 135000, 13500, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -24780, @h0), DATEADD(MINUTE, -24685, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -26340, @h0)),  -- Trần Thị Bích | ONLINE | COMPLETED | S07 19:00 -18d
('MN-MAU-0005', NULL, 'ONLINE', 'DAT_SAN', N'Trần Thị Bích', '0900000002', 'bich.tran@example.com', 120000, 12000, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -13200, @h0), DATEADD(MINUTE, -13135, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -14760, @h0)),  -- Trần Thị Bích | ONLINE | COMPLETED | S08 20:00 -10d
('MN-MAU-0006', NULL, 'ONLINE', 'DAT_SAN', N'Lê Hoàng Cường', '0900000003', 'cuong.le@example.com', 160000, 16000, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -27780, @h0), DATEADD(MINUTE, -27715, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -29340, @h0)),  -- Lê Hoàng Cường | ONLINE | COMPLETED | P01 17:00 -20d
('MN-MAU-0007', @lan, 'POS', 'DAT_SAN', N'Lê Hoàng Cường', '0900000003', 'cuong.le@example.com', 200000, 0, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -16200, @h0), DATEADD(MINUTE, -16075, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -17760, @h0)),  -- Lê Hoàng Cường | POS | COMPLETED | P02 18:00 -12d
('MN-MAU-0008', NULL, 'ONLINE', 'DAT_SAN', N'Phạm Minh Đức', '0900000004', 'duc.pham@example.com', 40000, 4000, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -22680, @h0), DATEADD(MINUTE, -22615, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -24240, @h0)),  -- Phạm Minh Đức | ONLINE | COMPLETED | S03 06:00 -16d
('MN-MAU-0009', NULL, 'ONLINE', 'DAT_SAN', N'Phạm Minh Đức', '0900000004', 'duc.pham@example.com', 75000, 7500, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -11820, @h0), DATEADD(MINUTE, -11755, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -13380, @h0)),  -- Phạm Minh Đức | ONLINE | COMPLETED | S03 19:00 -9d
('MN-MAU-0010', @hung, 'POS', 'DAT_SAN', N'Phạm Minh Đức', '0900000004', 'duc.pham@example.com', 114000, 0, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -3120, @h0), DATEADD(MINUTE, -3025, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -4680, @h0)),  -- Phạm Minh Đức | POS | COMPLETED | S04 20:00 -3d
('MN-MAU-0011', NULL, 'ONLINE', 'DAT_SAN', N'Võ Thị Giang', '0900000005', 'giang.vo@example.com', 60000, 6000, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -20520, @h0), DATEADD(MINUTE, -20455, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -22080, @h0)),  -- Võ Thị Giang | ONLINE | COMPLETED | S05 18:00 -15d
('MN-MAU-0012', @lan, 'POS', 'DAT_SAN', N'Võ Thị Giang', '0900000005', 'giang.vo@example.com', 60000, 0, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -7560, @h0), DATEADD(MINUTE, -7495, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -9120, @h0)),  -- Võ Thị Giang | POS | COMPLETED | S05 18:00 -6d
('MN-MAU-0013', NULL, 'ONLINE', 'DAT_SAN', N'Đặng Quốc Huy', '0900000006', 'huy.dang@example.com', 160000, 16000, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -17550, @h0), DATEADD(MINUTE, -17455, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -19110, @h0)),  -- Đặng Quốc Huy | ONLINE | COMPLETED | S09 19:30 -13d
('MN-MAU-0014', NULL, 'ONLINE', 'DAT_SAN', N'Đặng Quốc Huy', '0900000006', 'huy.dang@example.com', 135000, 13500, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -6030, @h0), DATEADD(MINUTE, -5935, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -7590, @h0)),  -- Đặng Quốc Huy | ONLINE | COMPLETED | S09 19:30 -5d
('MN-MAU-0015', @hung, 'POS', 'DAT_SAN', N'Bùi Thu Hà', '0900000007', 'ha.bui@example.com', 40000, 0, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -15420, @h0), DATEADD(MINUTE, -15355, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -16980, @h0)),  -- Bùi Thu Hà | POS | COMPLETED | S06 07:00 -11d
('MN-MAU-0016', NULL, 'ONLINE', 'DAT_SAN', N'Hoàng Gia Khang', '0900000008', 'khang.hoang@example.com', 130000, 13000, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -10440, @h0), DATEADD(MINUTE, -10375, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -12000, @h0)),  -- Hoàng Gia Khang | ONLINE | COMPLETED | P03 18:00 -8d
('MN-MAU-0017', @lan, 'POS', 'DAT_SAN', N'Ngô Thanh Lâm', '0900000009', 'lam.ngo@example.com', 250000, 0, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -4710, @h0), DATEADD(MINUTE, -4645, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -6270, @h0)),  -- Ngô Thanh Lâm | POS | COMPLETED | S02 17:30 -4d
('MN-MAU-0018', NULL, 'ONLINE', 'DAT_SAN', N'Đỗ Mỹ Linh', '0900000010', 'linh.do@example.com', 60000, 6000, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -1740, @h0), DATEADD(MINUTE, -1675, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -3300, @h0)),  -- Đỗ Mỹ Linh | ONLINE | COMPLETED | S01 19:00 -2d
('MN-MAU-0019', @hung, 'POS', 'DAT_SAN', N'Đỗ Mỹ Linh', '0900000010', 'linh.do@example.com', 136000, 0, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -360, @h0), DATEADD(MINUTE, -235, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -1920, @h0)),  -- Đỗ Mỹ Linh | POS | COMPLETED | S06 18:00 -1d
('MN-MAU-0020', NULL, 'ONLINE', 'DAT_SAN', N'Nguyễn Văn An', '0900000001', 'an.nguyen@example.com', 60000, 6000, 'PARTIAL', 'CONFIRMED', NULL, NULL, NULL, N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -180, SYSDATETIME())),  -- Nguyễn Văn An | ONLINE | CONFIRMED | S01 18:00 +2d
('MN-MAU-0021', NULL, 'ONLINE', 'DAT_SAN', N'Trần Thị Bích', '0900000002', 'bich.tran@example.com', 180000, 18000, 'PARTIAL', 'CONFIRMED', NULL, NULL, NULL, N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -180, SYSDATETIME())),  -- Trần Thị Bích | ONLINE | CONFIRMED | S07 19:00 +1d
('MN-MAU-0022', NULL, 'ONLINE', 'DAT_SAN', N'Lê Hoàng Cường', '0900000003', 'cuong.le@example.com', 100000, 10000, 'PARTIAL', 'CONFIRMED', NULL, NULL, NULL, N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -180, SYSDATETIME())),  -- Lê Hoàng Cường | ONLINE | CONFIRMED | P01 18:00 +3d
('MN-MAU-0023', @lan, 'POS', 'DAT_SAN', N'Bùi Thu Hà', '0900000007', 'ha.bui@example.com', 60000, 0, 'PAID', 'CONFIRMED', NULL, NULL, NULL, N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -180, SYSDATETIME())),  -- Bùi Thu Hà | POS | CONFIRMED | S04 20:00 +1d
('MN-MAU-0024', NULL, 'ONLINE', 'DAT_SAN', N'Hoàng Gia Khang', '0900000008', 'khang.hoang@example.com', 90000, 9000, 'PARTIAL', 'CONFIRMED', NULL, NULL, NULL, N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -180, SYSDATETIME())),  -- Hoàng Gia Khang | ONLINE | CONFIRMED | S03 19:00 +4d
('MN-MAU-0025', @hung, 'POS', 'DAT_SAN', N'Đỗ Mỹ Linh', '0900000010', 'linh.do@example.com', 60000, 0, 'PENDING', 'CONFIRMED', NULL, NULL, NULL, N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -180, SYSDATETIME())),  -- Đỗ Mỹ Linh | POS | CONFIRMED | S05 18:00 +2d
('MN-MAU-0026', NULL, 'ONLINE', 'DAT_SAN', N'Phạm Minh Đức', '0900000004', 'duc.pham@example.com', 100000, 10000, 'PARTIAL', 'CONFIRMED', NULL, NULL, NULL, N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -180, SYSDATETIME())),  -- Phạm Minh Đức | ONLINE | CONFIRMED | S02 19:00 +5d
('MN-MAU-0027', NULL, 'ONLINE', 'DAT_SAN', N'Trần Thị Bích', '0900000002', 'bich.tran@example.com', 90000, 9000, 'PARTIAL', 'CANCELLED', NULL, NULL, NULL, N'[DỮ LIỆU MẪU]', SYSDATETIME(), N'Khách báo bận đột xuất', NULL, DATEADD(MINUTE, -180, SYSDATETIME())),  -- Trần Thị Bích | ONLINE | CANCELLED | S08 19:00 +6d
('MN-MAU-0028', @lan, 'POS', 'DAT_SAN', N'Lê Hoàng Cường', '0900000003', 'cuong.le@example.com', 60000, 0, 'PAID', 'CANCELLED', NULL, NULL, NULL, N'[DỮ LIỆU MẪU]', SYSDATETIME(), N'Khách đổi sang ngày khác', @lan, DATEADD(MINUTE, -180, SYSDATETIME())),  -- Lê Hoàng Cường | POS | CANCELLED | S06 18:00 +3d
('MN-MAU-0029', NULL, 'ONLINE', 'DAT_SAN', N'Đặng Quốc Huy', '0900000006', 'huy.dang@example.com', 60000, 6000, 'REFUNDED', 'CANCELLED', NULL, NULL, NULL, N'[DỮ LIỆU MẪU]', DATEADD(MINUTE, -19320, @h0), N'Khách đổi lịch', NULL, DATEADD(MINUTE, -20580, @h0)),  -- Đặng Quốc Huy | ONLINE | CANCELLED | S06 19:00 -14d
('MN-MAU-0030', NULL, 'ONLINE', 'DAT_SAN', N'Võ Thị Giang', '0900000005', 'giang.vo@example.com', 60000, 6000, 'PARTIAL', 'CANCELLED', NULL, NULL, NULL, N'[DỮ LIỆU MẪU]', DATEADD(MINUTE, -7560, @h0), N'Trời mưa, khách hủy sát giờ', NULL, DATEADD(MINUTE, -9060, @h0)),  -- Võ Thị Giang | ONLINE | CANCELLED | S02 19:00 -6d
('MN-MAU-0031', NULL, 'ONLINE', 'DAT_SAN', N'Bùi Thu Hà', '0900000007', 'ha.bui@example.com', 90000, 9000, 'PENDING', 'CANCELLED', NULL, NULL, NULL, N'[DỮ LIỆU MẪU]', DATEADD(MINUTE, -6235, @h0), N'Khách tự hủy khi chưa thanh toán', NULL, DATEADD(MINUTE, -6240, @h0)),  -- Bùi Thu Hà | ONLINE | CANCELLED | S08 18:00 -4d
('MN-MAU-0032', NULL, 'ONLINE', 'DAT_SAN', N'Ngô Thanh Lâm', '0900000009', 'lam.ngo@example.com', 100000, 10000, 'PENDING', 'EXPIRED', DATEADD(MINUTE, -3350, @h0), NULL, NULL, N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -3360, @h0)),  -- Ngô Thanh Lâm | ONLINE | EXPIRED | P02 18:00 -2d
('MN-MAU-0033', NULL, 'ONLINE', 'DAT_SAN', N'Đỗ Mỹ Linh', '0900000010', 'linh.do@example.com', 90000, 9000, 'PENDING', 'EXPIRED', DATEADD(MINUTE, -170, SYSDATETIME()), NULL, NULL, N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -180, SYSDATETIME())),  -- Đỗ Mỹ Linh | ONLINE | EXPIRED | S09 20:00 +7d
('MN-MAU-0034', @lan, 'POS', 'DAT_SAN', N'Ngô Thanh Lâm', '0900000009', 'lam.ngo@example.com', 230000, 0, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -1740, @h0), DATEADD(MINUTE, -1615, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -3300, @h0)),  -- Ngô Thanh Lâm | POS | COMPLETED | S09 19:00 -2d
('MN-MAU-0035', @lan, 'POS', 'DAT_SAN', N'Ngô Thanh Lâm', '0900000009', 'lam.ngo@example.com', 60000, 0, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -1860, @h0), DATEADD(MINUTE, -1795, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -3420, @h0)),  -- Ngô Thanh Lâm | POS | COMPLETED | S05 17:00 -2d
('MN-MAU-0036', NULL, 'ONLINE', 'DAT_SAN', N'Đỗ Mỹ Linh', '0900000010', 'linh.do@example.com', 100000, 10000, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -1680, @h0), DATEADD(MINUTE, -1615, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -3240, @h0)),  -- Đỗ Mỹ Linh | ONLINE | COMPLETED | P02 20:00 -2d
('MN-MAU-0037', NULL, 'ONLINE', 'DAT_SAN', N'Hoàng Gia Khang', '0900000008', 'khang.hoang@example.com', 60000, 6000, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -24720, @h0), DATEADD(MINUTE, -24655, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -26280, @h0)),  -- Hoàng Gia Khang | ONLINE | COMPLETED | S04 20:00 -18d
('MN-MAU-0038', @lan, 'POS', 'DAT_SAN', N'Hoàng Gia Khang', '0900000008', 'khang.hoang@example.com', 60000, 0, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -16920, @h0), DATEADD(MINUTE, -16855, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -18480, @h0)),  -- Hoàng Gia Khang | POS | COMPLETED | S08 06:00 -12d
('MN-MAU-0039', NULL, 'ONLINE', 'DAT_SAN', N'Nguyễn Văn An', '0900000001', 'an.nguyen@example.com', 90000, 9000, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -13230, @h0), DATEADD(MINUTE, -13135, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -14790, @h0)),  -- Nguyễn Văn An | ONLINE | COMPLETED | S04 19:30 -10d
('MN-MAU-0040', NULL, 'ONLINE', 'DAT_SAN', N'Nguyễn Văn An', '0900000001', 'an.nguyen@example.com', 60000, 6000, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -16350, @h0), DATEADD(MINUTE, -16285, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -17910, @h0)),  -- Nguyễn Văn An | ONLINE | COMPLETED | S07 15:30 -12d
('MN-MAU-0041', @hung, 'POS', 'DAT_SAN', N'Trần Thị Bích', '0900000002', 'bich.tran@example.com', 260000, 0, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -7530, @h0), DATEADD(MINUTE, -7405, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -9090, @h0)),  -- Trần Thị Bích | POS | COMPLETED | P03 18:30 -6d
('MN-MAU-0042', NULL, 'ONLINE', 'DAT_SAN', N'Trần Thị Bích', '0900000002', 'bich.tran@example.com', 60000, 6000, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -14820, @h0), DATEADD(MINUTE, -14755, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -16380, @h0)),  -- Trần Thị Bích | ONLINE | COMPLETED | S02 17:00 -11d
('MN-MAU-0043', NULL, 'ONLINE', 'DAT_SAN', N'Lê Hoàng Cường', '0900000003', 'cuong.le@example.com', 60000, 6000, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -19020, @h0), DATEADD(MINUTE, -18955, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -20580, @h0)),  -- Lê Hoàng Cường | ONLINE | COMPLETED | S04 19:00 -14d
('MN-MAU-0044', NULL, 'ONLINE', 'DAT_SAN', N'Nguyễn Văn An', '0900000001', 'an.nguyen@example.com', 90000, 9000, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -23400, @h0), DATEADD(MINUTE, -23305, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -24960, @h0)),  -- Nguyễn Văn An | ONLINE | COMPLETED | S01 18:00 -17d
('MN-MAU-0045', @hung, 'POS', 'DAT_SAN', N'Nguyễn Văn An', '0900000001', 'an.nguyen@example.com', 90000, 0, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -29100, @h0), DATEADD(MINUTE, -29005, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -30660, @h0)),  -- Nguyễn Văn An | POS | COMPLETED | S04 19:00 -21d
('MN-MAU-0046', @hung, 'POS', 'DAT_SAN', N'Đỗ Mỹ Linh', '0900000010', 'linh.do@example.com', 70000, 0, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -36480, @h0), DATEADD(MINUTE, -36415, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -38040, @h0)),  -- Đỗ Mỹ Linh | POS | COMPLETED | S02 16:00 -26d
('MN-MAU-0047', NULL, 'ONLINE', 'DAT_SAN', N'Bùi Thu Hà', '0900000007', 'ha.bui@example.com', 114000, 11400, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -8910, @h0), DATEADD(MINUTE, -8845, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -10470, @h0)),  -- Bùi Thu Hà | ONLINE | COMPLETED | S08 19:30 -7d
('MN-MAU-0048', @hung, 'POS', 'DAT_SAN', N'Bùi Thu Hà', '0900000007', 'ha.bui@example.com', 100000, 0, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -27600, @h0), DATEADD(MINUTE, -27535, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -29160, @h0)),  -- Bùi Thu Hà | POS | COMPLETED | P03 20:00 -20d
('MN-MAU-0049', @hung, 'POS', 'DAT_SAN', N'Phạm Minh Đức', '0900000004', 'duc.pham@example.com', 60000, 0, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -34140, @h0), DATEADD(MINUTE, -34045, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -35700, @h0)),  -- Phạm Minh Đức | POS | COMPLETED | S02 07:00 -24d
('MN-MAU-0050', NULL, 'ONLINE', 'DAT_SAN', N'Lê Hoàng Cường', '0900000003', 'cuong.le@example.com', 90000, 9000, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -16230, @h0), DATEADD(MINUTE, -16165, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -17790, @h0)),  -- Lê Hoàng Cường | ONLINE | COMPLETED | S09 17:30 -12d
('MN-MAU-0051', NULL, 'ONLINE', 'DAT_SAN', N'Võ Thị Giang', '0900000005', 'giang.vo@example.com', 48000, 4800, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -24060, @h0), DATEADD(MINUTE, -23995, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -25620, @h0)),  -- Võ Thị Giang | ONLINE | COMPLETED | S04 07:00 -17d
('MN-MAU-0052', NULL, 'ONLINE', 'DAT_SAN', N'Đặng Quốc Huy', '0900000006', 'huy.dang@example.com', 100000, 10000, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -29220, @h0), DATEADD(MINUTE, -29155, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -30780, @h0)),  -- Đặng Quốc Huy | ONLINE | COMPLETED | P01 17:00 -21d
('MN-MAU-0053', @lan, 'POS', 'DAT_SAN', N'Đặng Quốc Huy', '0900000006', 'huy.dang@example.com', 80000, 0, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -9660, @h0), DATEADD(MINUTE, -9535, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -11220, @h0)),  -- Đặng Quốc Huy | POS | COMPLETED | S01 07:00 -7d
('MN-MAU-0054', @lan, 'POS', 'DAT_SAN', N'Lê Hoàng Cường', '0900000003', 'cuong.le@example.com', 140000, 0, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -40680, @h0), DATEADD(MINUTE, -40585, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -42240, @h0)),  -- Lê Hoàng Cường | POS | COMPLETED | S02 18:00 -29d
('MN-MAU-0055', @lan, 'POS', 'DAT_SAN', N'Trần Thị Bích', '0900000002', 'bich.tran@example.com', 100000, 0, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -12000, @h0), DATEADD(MINUTE, -11875, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -13560, @h0)),  -- Trần Thị Bích | POS | COMPLETED | S06 16:00 -9d
('MN-MAU-0056', @lan, 'POS', 'DAT_SAN', N'Bùi Thu Hà', '0900000007', 'ha.bui@example.com', 120000, 0, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -10320, @h0), DATEADD(MINUTE, -10195, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -11880, @h0)),  -- Bùi Thu Hà | POS | COMPLETED | S01 20:00 -8d
('MN-MAU-0057', @hung, 'POS', 'DAT_SAN', N'Bùi Thu Hà', '0900000007', 'ha.bui@example.com', 90000, 0, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -31980, @h0), DATEADD(MINUTE, -31885, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -33540, @h0)),  -- Bùi Thu Hà | POS | COMPLETED | S05 19:00 -23d
('MN-MAU-0058', @lan, 'POS', 'DAT_SAN', N'Võ Thị Giang', '0900000005', 'giang.vo@example.com', 60000, 0, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -480, @h0), DATEADD(MINUTE, -415, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -2040, @h0)),  -- Võ Thị Giang | POS | COMPLETED | S09 16:00 -1d
('MN-MAU-0059', @lan, 'POS', 'DAT_SAN', N'Võ Thị Giang', '0900000005', 'giang.vo@example.com', 200000, 0, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -39090, @h0), DATEADD(MINUTE, -38965, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -40650, @h0)),  -- Võ Thị Giang | POS | COMPLETED | P01 20:30 -28d
('MN-MAU-0060', @hung, 'POS', 'DAT_SAN', N'Hoàng Gia Khang', '0900000008', 'khang.hoang@example.com', 120000, 0, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -29130, @h0), DATEADD(MINUTE, -29005, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -30690, @h0)),  -- Hoàng Gia Khang | POS | COMPLETED | S03 18:30 -21d
('MN-MAU-0061', @lan, 'POS', 'DAT_SAN', N'Phạm Minh Đức', '0900000004', 'duc.pham@example.com', 120000, 0, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -3270, @h0), DATEADD(MINUTE, -3145, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -4830, @h0)),  -- Phạm Minh Đức | POS | COMPLETED | S04 17:30 -3d
('MN-MAU-0062', @lan, 'POS', 'DAT_SAN', N'Võ Thị Giang', '0900000005', 'giang.vo@example.com', 70000, 0, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -39900, @h0), DATEADD(MINUTE, -39835, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -41460, @h0)),  -- Võ Thị Giang | POS | COMPLETED | S06 07:00 -28d
('MN-MAU-0063', @hung, 'POS', 'DAT_SAN', N'Đặng Quốc Huy', '0900000006', 'huy.dang@example.com', 200000, 0, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -7470, @h0), DATEADD(MINUTE, -7345, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -9030, @h0)),  -- Đặng Quốc Huy | POS | COMPLETED | P02 19:30 -6d
('MN-MAU-0064', @lan, 'POS', 'DAT_SAN', N'Võ Thị Giang', '0900000005', 'giang.vo@example.com', 60000, 0, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -36360, @h0), DATEADD(MINUTE, -36295, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -37920, @h0)),  -- Võ Thị Giang | POS | COMPLETED | S01 18:00 -26d
('MN-MAU-0065', NULL, 'ONLINE', 'DAT_SAN', N'Võ Thị Giang', '0900000005', 'giang.vo@example.com', 114000, 11400, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -6150, @h0), DATEADD(MINUTE, -6085, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -7710, @h0)),  -- Võ Thị Giang | ONLINE | COMPLETED | S08 17:30 -5d
('MN-MAU-0066', @lan, 'POS', 'DAT_SAN', N'Trần Thị Bích', '0900000002', 'bich.tran@example.com', 180000, 0, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -33390, @h0), DATEADD(MINUTE, -33295, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -34950, @h0)),  -- Trần Thị Bích | POS | COMPLETED | P02 19:30 -24d
('MN-MAU-0067', NULL, 'ONLINE', 'DAT_SAN', N'Lê Hoàng Cường', '0900000003', 'cuong.le@example.com', 90000, 9000, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -40500, @h0), DATEADD(MINUTE, -40435, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -42060, @h0)),  -- Lê Hoàng Cường | ONLINE | COMPLETED | S09 21:00 -29d
('MN-MAU-0068', NULL, 'ONLINE', 'DAT_SAN', N'Lê Hoàng Cường', '0900000003', 'cuong.le@example.com', 136000, 13600, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -21900, @h0), DATEADD(MINUTE, -21775, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -23460, @h0)),  -- Lê Hoàng Cường | ONLINE | COMPLETED | S02 19:00 -16d
('MN-MAU-0069', NULL, 'ONLINE', 'DAT_SAN', N'Trần Thị Bích', '0900000002', 'bich.tran@example.com', 100000, 10000, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -13350, @h0), DATEADD(MINUTE, -13285, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -14910, @h0)),  -- Trần Thị Bích | ONLINE | COMPLETED | P02 17:30 -10d
('MN-MAU-0070', NULL, 'ONLINE', 'DAT_SAN', N'Đặng Quốc Huy', '0900000006', 'huy.dang@example.com', 90000, 9000, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -20520, @h0), DATEADD(MINUTE, -20455, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -22080, @h0)),  -- Đặng Quốc Huy | ONLINE | COMPLETED | S06 18:00 -15d
('MN-MAU-0071', NULL, 'ONLINE', 'DAT_SAN', N'Nguyễn Văn An', '0900000001', 'an.nguyen@example.com', 90000, 9000, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -40830, @h0), DATEADD(MINUTE, -40705, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -42390, @h0)),  -- Nguyễn Văn An | ONLINE | COMPLETED | S04 15:30 -29d
('MN-MAU-0072', @lan, 'POS', 'DAT_SAN', N'Hoàng Gia Khang', '0900000008', 'khang.hoang@example.com', 180000, 0, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -29070, @h0), DATEADD(MINUTE, -28945, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -30630, @h0)),  -- Hoàng Gia Khang | POS | COMPLETED | S09 19:30 -21d
('MN-MAU-0073', NULL, 'ONLINE', 'DAT_SAN', N'Ngô Thanh Lâm', '0900000009', 'lam.ngo@example.com', 90000, 9000, 'PAID', 'COMPLETED', NULL, DATEADD(MINUTE, -29160, @h0), DATEADD(MINUTE, -29095, @h0), N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -30720, @h0)),  -- Ngô Thanh Lâm | ONLINE | COMPLETED | S09 18:00 -21d
('MN-MAU-0074', NULL, 'ONLINE', 'DAT_SAN', N'Võ Thị Giang', '0900000005', 'giang.vo@example.com', 100000, 10000, 'PARTIAL', 'CONFIRMED', NULL, NULL, NULL, N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -180, SYSDATETIME())),  -- Võ Thị Giang | ONLINE | CONFIRMED | P02 18:30 +1d
('MN-MAU-0075', NULL, 'ONLINE', 'DAT_SAN', N'Phạm Minh Đức', '0900000004', 'duc.pham@example.com', 204000, 20400, 'PARTIAL', 'CONFIRMED', NULL, NULL, NULL, N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -180, SYSDATETIME())),  -- Phạm Minh Đức | ONLINE | CONFIRMED | S09 18:00 +1d
('MN-MAU-0076', NULL, 'ONLINE', 'DAT_SAN', N'Ngô Thanh Lâm', '0900000009', 'lam.ngo@example.com', 60000, 6000, 'PARTIAL', 'CONFIRMED', NULL, NULL, NULL, N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -180, SYSDATETIME())),  -- Ngô Thanh Lâm | ONLINE | CONFIRMED | S07 07:00 +2d
('MN-MAU-0077', NULL, 'ONLINE', 'DAT_SAN', N'Trần Thị Bích', '0900000002', 'bich.tran@example.com', 60000, 6000, 'PARTIAL', 'CONFIRMED', NULL, NULL, NULL, N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -180, SYSDATETIME())),  -- Trần Thị Bích | ONLINE | CONFIRMED | S02 21:00 +3d
('MN-MAU-0078', NULL, 'ONLINE', 'DAT_SAN', N'Hoàng Gia Khang', '0900000008', 'khang.hoang@example.com', 90000, 9000, 'PARTIAL', 'CONFIRMED', NULL, NULL, NULL, N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -180, SYSDATETIME())),  -- Hoàng Gia Khang | ONLINE | CONFIRMED | S07 18:00 +4d
('MN-MAU-0079', NULL, 'ONLINE', 'DAT_SAN', N'Trần Thị Bích', '0900000002', 'bich.tran@example.com', 135000, 13500, 'PARTIAL', 'CONFIRMED', NULL, NULL, NULL, N'[DỮ LIỆU MẪU]', NULL, NULL, NULL, DATEADD(MINUTE, -180, SYSDATETIME()));  -- Trần Thị Bích | ONLINE | CONFIRMED | S08 19:30 +6d

-- Gắn đơn vào khách theo số điện thoại
UPDATE d SET d.ma_khach_hang = k.ma_khach_hang
FROM dbo.DonDatSan d JOIN dbo.KhachHang k ON k.so_dien_thoai = d.sdt_khach
WHERE d.ghi_chu = N'[DỮ LIỆU MẪU]';

/* ---- 2.3 ChiTietDonDat: mỗi dòng là một khung 30 phút (don_gia_gio là giá 1 giờ; hl = 0 nghĩa là đã nhả sân) ---- */
INSERT INTO dbo.ChiTietDonDat (ma_don, ma_san, ngay_choi, gio_bat_dau, gio_ket_thuc, don_gia_gio, con_hieu_luc)
SELECT d.ma_don, s.ma_san, DATEADD(DAY, v.lech, @hom_nay), v.tu, v.den, v.gia, v.hl
FROM (VALUES
    ('MN-MAU-0001', 'S01', -21, '18:00', '18:30', 60000, 1),
    ('MN-MAU-0001', 'S01', -21, '18:30', '19:00', 60000, 1),
    ('MN-MAU-0002', 'S02', -14, '19:00', '19:30', 60000, 1),
    ('MN-MAU-0002', 'S02', -14, '19:30', '20:00', 60000, 1),
    ('MN-MAU-0002', 'S02', -14, '20:00', '20:30', 60000, 1),
    ('MN-MAU-0002', 'S02', -14, '20:30', '21:00', 60000, 1),
    ('MN-MAU-0003', 'S01', -7, '18:00', '18:30', 60000, 1),
    ('MN-MAU-0003', 'S01', -7, '18:30', '19:00', 60000, 1),
    ('MN-MAU-0004', 'S07', -18, '19:00', '19:30', 90000, 1),
    ('MN-MAU-0004', 'S07', -18, '19:30', '20:00', 90000, 1),
    ('MN-MAU-0004', 'S07', -18, '20:00', '20:30', 90000, 1),
    ('MN-MAU-0005', 'S08', -10, '20:00', '20:30', 90000, 1),
    ('MN-MAU-0005', 'S08', -10, '20:30', '21:00', 90000, 1),
    ('MN-MAU-0006', 'P01', -20, '17:00', '17:30', 100000, 1),
    ('MN-MAU-0006', 'P01', -20, '17:30', '18:00', 100000, 1),
    ('MN-MAU-0007', 'P02', -12, '18:00', '18:30', 100000, 1),
    ('MN-MAU-0007', 'P02', -12, '18:30', '19:00', 100000, 1),
    ('MN-MAU-0007', 'P02', -12, '19:00', '19:30', 100000, 1),
    ('MN-MAU-0007', 'P02', -12, '19:30', '20:00', 100000, 1),
    ('MN-MAU-0008', 'S03', -16, '06:00', '06:30', 40000, 1),
    ('MN-MAU-0008', 'S03', -16, '06:30', '07:00', 40000, 1),
    ('MN-MAU-0009', 'S03', -9, '19:00', '19:30', 60000, 1),
    ('MN-MAU-0009', 'S03', -9, '19:30', '20:00', 60000, 1),
    ('MN-MAU-0010', 'S04', -3, '20:00', '20:30', 60000, 1),
    ('MN-MAU-0010', 'S04', -3, '20:30', '21:00', 60000, 1),
    ('MN-MAU-0010', 'S04', -3, '21:00', '21:30', 60000, 1),
    ('MN-MAU-0011', 'S05', -15, '18:00', '18:30', 60000, 1),
    ('MN-MAU-0011', 'S05', -15, '18:30', '19:00', 60000, 1),
    ('MN-MAU-0012', 'S05', -6, '18:00', '18:30', 60000, 1),
    ('MN-MAU-0012', 'S05', -6, '18:30', '19:00', 60000, 1),
    ('MN-MAU-0013', 'S09', -13, '19:30', '20:00', 90000, 1),
    ('MN-MAU-0013', 'S09', -13, '20:00', '20:30', 90000, 1),
    ('MN-MAU-0013', 'S09', -13, '20:30', '21:00', 90000, 1),
    ('MN-MAU-0014', 'S09', -5, '19:30', '20:00', 90000, 1),
    ('MN-MAU-0014', 'S09', -5, '20:00', '20:30', 90000, 1),
    ('MN-MAU-0014', 'S09', -5, '20:30', '21:00', 90000, 1),
    ('MN-MAU-0015', 'S06', -11, '07:00', '07:30', 40000, 1),
    ('MN-MAU-0015', 'S06', -11, '07:30', '08:00', 40000, 1),
    ('MN-MAU-0016', 'P03', -8, '18:00', '18:30', 100000, 1),
    ('MN-MAU-0016', 'P03', -8, '18:30', '19:00', 100000, 1),
    ('MN-MAU-0017', 'S02', -4, '17:30', '18:00', 60000, 1),
    ('MN-MAU-0017', 'S02', -4, '18:00', '18:30', 60000, 1),
    ('MN-MAU-0018', 'S01', -2, '19:00', '19:30', 60000, 1),
    ('MN-MAU-0018', 'S01', -2, '19:30', '20:00', 60000, 1),
    ('MN-MAU-0019', 'S06', -1, '18:00', '18:30', 60000, 1),
    ('MN-MAU-0019', 'S06', -1, '18:30', '19:00', 60000, 1),
    ('MN-MAU-0019', 'S06', -1, '19:00', '19:30', 60000, 1),
    ('MN-MAU-0019', 'S06', -1, '19:30', '20:00', 60000, 1),
    ('MN-MAU-0020', 'S01', 2, '18:00', '18:30', 60000, 1),
    ('MN-MAU-0020', 'S01', 2, '18:30', '19:00', 60000, 1),
    ('MN-MAU-0021', 'S07', 1, '19:00', '19:30', 90000, 1),
    ('MN-MAU-0021', 'S07', 1, '19:30', '20:00', 90000, 1),
    ('MN-MAU-0021', 'S07', 1, '20:00', '20:30', 90000, 1),
    ('MN-MAU-0021', 'S07', 1, '20:30', '21:00', 90000, 1),
    ('MN-MAU-0022', 'P01', 3, '18:00', '18:30', 100000, 1),
    ('MN-MAU-0022', 'P01', 3, '18:30', '19:00', 100000, 1),
    ('MN-MAU-0023', 'S04', 1, '20:00', '20:30', 60000, 1),
    ('MN-MAU-0023', 'S04', 1, '20:30', '21:00', 60000, 1),
    ('MN-MAU-0024', 'S03', 4, '19:00', '19:30', 60000, 1),
    ('MN-MAU-0024', 'S03', 4, '19:30', '20:00', 60000, 1),
    ('MN-MAU-0024', 'S03', 4, '20:00', '20:30', 60000, 1),
    ('MN-MAU-0025', 'S05', 2, '18:00', '18:30', 60000, 1),
    ('MN-MAU-0025', 'S05', 2, '18:30', '19:00', 60000, 1),
    ('MN-MAU-0026', 'S02', 5, '19:00', '19:30', 60000, 1),
    ('MN-MAU-0026', 'S02', 5, '19:30', '20:00', 60000, 1),
    ('MN-MAU-0027', 'S08', 6, '19:00', '19:30', 90000, 0),
    ('MN-MAU-0027', 'S08', 6, '19:30', '20:00', 90000, 0),
    ('MN-MAU-0028', 'S06', 3, '18:00', '18:30', 60000, 0),
    ('MN-MAU-0028', 'S06', 3, '18:30', '19:00', 60000, 0),
    ('MN-MAU-0029', 'S06', -14, '19:00', '19:30', 60000, 0),
    ('MN-MAU-0029', 'S06', -14, '19:30', '20:00', 60000, 0),
    ('MN-MAU-0030', 'S02', -6, '19:00', '19:30', 60000, 0),
    ('MN-MAU-0030', 'S02', -6, '19:30', '20:00', 60000, 0),
    ('MN-MAU-0031', 'S08', -4, '18:00', '18:30', 90000, 0),
    ('MN-MAU-0031', 'S08', -4, '18:30', '19:00', 90000, 0),
    ('MN-MAU-0032', 'P02', -2, '18:00', '18:30', 100000, 0),
    ('MN-MAU-0032', 'P02', -2, '18:30', '19:00', 100000, 0),
    ('MN-MAU-0033', 'S09', 7, '20:00', '20:30', 90000, 0),
    ('MN-MAU-0033', 'S09', 7, '20:30', '21:00', 90000, 0),
    ('MN-MAU-0034', 'S09', -2, '19:00', '19:30', 90000, 1),
    ('MN-MAU-0034', 'S09', -2, '19:30', '20:00', 90000, 1),
    ('MN-MAU-0034', 'S09', -2, '20:00', '20:30', 90000, 1),
    ('MN-MAU-0034', 'S09', -2, '20:30', '21:00', 90000, 1),
    ('MN-MAU-0035', 'S05', -2, '17:00', '17:30', 60000, 1),
    ('MN-MAU-0035', 'S05', -2, '17:30', '18:00', 60000, 1),
    ('MN-MAU-0036', 'P02', -2, '20:00', '20:30', 100000, 1),
    ('MN-MAU-0036', 'P02', -2, '20:30', '21:00', 100000, 1),
    ('MN-MAU-0037', 'S04', -18, '20:00', '20:30', 60000, 1),
    ('MN-MAU-0037', 'S04', -18, '20:30', '21:00', 60000, 1),
    ('MN-MAU-0038', 'S08', -12, '06:00', '06:30', 60000, 1),
    ('MN-MAU-0038', 'S08', -12, '06:30', '07:00', 60000, 1),
    ('MN-MAU-0039', 'S04', -10, '19:30', '20:00', 60000, 1),
    ('MN-MAU-0039', 'S04', -10, '20:00', '20:30', 60000, 1),
    ('MN-MAU-0039', 'S04', -10, '20:30', '21:00', 60000, 1),
    ('MN-MAU-0040', 'S07', -12, '15:30', '16:00', 60000, 1),
    ('MN-MAU-0040', 'S07', -12, '16:00', '16:30', 60000, 1),
    ('MN-MAU-0041', 'P03', -6, '18:30', '19:00', 100000, 1),
    ('MN-MAU-0041', 'P03', -6, '19:00', '19:30', 100000, 1),
    ('MN-MAU-0041', 'P03', -6, '19:30', '20:00', 100000, 1),
    ('MN-MAU-0041', 'P03', -6, '20:00', '20:30', 100000, 1),
    ('MN-MAU-0042', 'S02', -11, '17:00', '17:30', 60000, 1),
    ('MN-MAU-0042', 'S02', -11, '17:30', '18:00', 60000, 1),
    ('MN-MAU-0043', 'S04', -14, '19:00', '19:30', 60000, 1),
    ('MN-MAU-0043', 'S04', -14, '19:30', '20:00', 60000, 1),
    ('MN-MAU-0044', 'S01', -17, '18:00', '18:30', 60000, 1),
    ('MN-MAU-0044', 'S01', -17, '18:30', '19:00', 60000, 1),
    ('MN-MAU-0044', 'S01', -17, '19:00', '19:30', 60000, 1),
    ('MN-MAU-0045', 'S04', -21, '19:00', '19:30', 60000, 1),
    ('MN-MAU-0045', 'S04', -21, '19:30', '20:00', 60000, 1),
    ('MN-MAU-0045', 'S04', -21, '20:00', '20:30', 60000, 1),
    ('MN-MAU-0046', 'S02', -26, '16:00', '16:30', 40000, 1),
    ('MN-MAU-0046', 'S02', -26, '16:30', '17:00', 40000, 1),
    ('MN-MAU-0047', 'S08', -7, '19:30', '20:00', 90000, 1),
    ('MN-MAU-0047', 'S08', -7, '20:00', '20:30', 90000, 1),
    ('MN-MAU-0048', 'P03', -20, '20:00', '20:30', 100000, 1),
    ('MN-MAU-0048', 'P03', -20, '20:30', '21:00', 100000, 1),
    ('MN-MAU-0049', 'S02', -24, '07:00', '07:30', 40000, 1),
    ('MN-MAU-0049', 'S02', -24, '07:30', '08:00', 40000, 1),
    ('MN-MAU-0049', 'S02', -24, '08:00', '08:30', 40000, 1),
    ('MN-MAU-0050', 'S09', -12, '17:30', '18:00', 90000, 1),
    ('MN-MAU-0050', 'S09', -12, '18:00', '18:30', 90000, 1),
    ('MN-MAU-0051', 'S04', -17, '07:00', '07:30', 40000, 1),
    ('MN-MAU-0051', 'S04', -17, '07:30', '08:00', 40000, 1),
    ('MN-MAU-0052', 'P01', -21, '17:00', '17:30', 100000, 1),
    ('MN-MAU-0052', 'P01', -21, '17:30', '18:00', 100000, 1),
    ('MN-MAU-0053', 'S01', -7, '07:00', '07:30', 40000, 1),
    ('MN-MAU-0053', 'S01', -7, '07:30', '08:00', 40000, 1),
    ('MN-MAU-0053', 'S01', -7, '08:00', '08:30', 40000, 1),
    ('MN-MAU-0053', 'S01', -7, '08:30', '09:00', 40000, 1),
    ('MN-MAU-0054', 'S02', -29, '18:00', '18:30', 60000, 1),
    ('MN-MAU-0054', 'S02', -29, '18:30', '19:00', 60000, 1),
    ('MN-MAU-0054', 'S02', -29, '19:00', '19:30', 60000, 1),
    ('MN-MAU-0055', 'S06', -9, '16:00', '16:30', 40000, 1),
    ('MN-MAU-0055', 'S06', -9, '16:30', '17:00', 40000, 1),
    ('MN-MAU-0055', 'S06', -9, '17:00', '17:30', 60000, 1),
    ('MN-MAU-0055', 'S06', -9, '17:30', '18:00', 60000, 1),
    ('MN-MAU-0056', 'S01', -8, '20:00', '20:30', 60000, 1),
    ('MN-MAU-0056', 'S01', -8, '20:30', '21:00', 60000, 1),
    ('MN-MAU-0056', 'S01', -8, '21:00', '21:30', 60000, 1),
    ('MN-MAU-0056', 'S01', -8, '21:30', '22:00', 60000, 1),
    ('MN-MAU-0057', 'S05', -23, '19:00', '19:30', 60000, 1),
    ('MN-MAU-0057', 'S05', -23, '19:30', '20:00', 60000, 1),
    ('MN-MAU-0057', 'S05', -23, '20:00', '20:30', 60000, 1),
    ('MN-MAU-0058', 'S09', -1, '16:00', '16:30', 60000, 1),
    ('MN-MAU-0058', 'S09', -1, '16:30', '17:00', 60000, 1),
    ('MN-MAU-0059', 'P01', -28, '20:30', '21:00', 100000, 1),
    ('MN-MAU-0059', 'P01', -28, '21:00', '21:30', 100000, 1),
    ('MN-MAU-0059', 'P01', -28, '21:30', '22:00', 100000, 1),
    ('MN-MAU-0059', 'P01', -28, '22:00', '22:30', 100000, 1),
    ('MN-MAU-0060', 'S03', -21, '18:30', '19:00', 60000, 1),
    ('MN-MAU-0060', 'S03', -21, '19:00', '19:30', 60000, 1),
    ('MN-MAU-0060', 'S03', -21, '19:30', '20:00', 60000, 1),
    ('MN-MAU-0060', 'S03', -21, '20:00', '20:30', 60000, 1),
    ('MN-MAU-0061', 'S04', -3, '17:30', '18:00', 60000, 1),
    ('MN-MAU-0061', 'S04', -3, '18:00', '18:30', 60000, 1),
    ('MN-MAU-0061', 'S04', -3, '18:30', '19:00', 60000, 1),
    ('MN-MAU-0061', 'S04', -3, '19:00', '19:30', 60000, 1),
    ('MN-MAU-0062', 'S06', -28, '07:00', '07:30', 40000, 1),
    ('MN-MAU-0062', 'S06', -28, '07:30', '08:00', 40000, 1),
    ('MN-MAU-0063', 'P02', -6, '19:30', '20:00', 100000, 1),
    ('MN-MAU-0063', 'P02', -6, '20:00', '20:30', 100000, 1),
    ('MN-MAU-0063', 'P02', -6, '20:30', '21:00', 100000, 1),
    ('MN-MAU-0063', 'P02', -6, '21:00', '21:30', 100000, 1),
    ('MN-MAU-0064', 'S01', -26, '18:00', '18:30', 60000, 1),
    ('MN-MAU-0064', 'S01', -26, '18:30', '19:00', 60000, 1),
    ('MN-MAU-0065', 'S08', -5, '17:30', '18:00', 90000, 1),
    ('MN-MAU-0065', 'S08', -5, '18:00', '18:30', 90000, 1),
    ('MN-MAU-0066', 'P02', -24, '19:30', '20:00', 100000, 1),
    ('MN-MAU-0066', 'P02', -24, '20:00', '20:30', 100000, 1),
    ('MN-MAU-0066', 'P02', -24, '20:30', '21:00', 100000, 1),
    ('MN-MAU-0067', 'S09', -29, '21:00', '21:30', 90000, 1),
    ('MN-MAU-0067', 'S09', -29, '21:30', '22:00', 90000, 1),
    ('MN-MAU-0068', 'S02', -16, '19:00', '19:30', 60000, 1),
    ('MN-MAU-0068', 'S02', -16, '19:30', '20:00', 60000, 1),
    ('MN-MAU-0068', 'S02', -16, '20:00', '20:30', 60000, 1),
    ('MN-MAU-0068', 'S02', -16, '20:30', '21:00', 60000, 1),
    ('MN-MAU-0069', 'P02', -10, '17:30', '18:00', 100000, 1),
    ('MN-MAU-0069', 'P02', -10, '18:00', '18:30', 100000, 1),
    ('MN-MAU-0070', 'S06', -15, '18:00', '18:30', 60000, 1),
    ('MN-MAU-0070', 'S06', -15, '18:30', '19:00', 60000, 1),
    ('MN-MAU-0071', 'S04', -29, '15:30', '16:00', 40000, 1),
    ('MN-MAU-0071', 'S04', -29, '16:00', '16:30', 40000, 1),
    ('MN-MAU-0071', 'S04', -29, '16:30', '17:00', 40000, 1),
    ('MN-MAU-0071', 'S04', -29, '17:00', '17:30', 60000, 1),
    ('MN-MAU-0072', 'S09', -21, '19:30', '20:00', 90000, 1),
    ('MN-MAU-0072', 'S09', -21, '20:00', '20:30', 90000, 1),
    ('MN-MAU-0072', 'S09', -21, '20:30', '21:00', 90000, 1),
    ('MN-MAU-0072', 'S09', -21, '21:00', '21:30', 90000, 1),
    ('MN-MAU-0073', 'S09', -21, '18:00', '18:30', 90000, 1),
    ('MN-MAU-0073', 'S09', -21, '18:30', '19:00', 90000, 1),
    ('MN-MAU-0074', 'P02', 1, '18:30', '19:00', 100000, 1),
    ('MN-MAU-0074', 'P02', 1, '19:00', '19:30', 100000, 1),
    ('MN-MAU-0075', 'S09', 1, '18:00', '18:30', 90000, 1),
    ('MN-MAU-0075', 'S09', 1, '18:30', '19:00', 90000, 1),
    ('MN-MAU-0075', 'S09', 1, '19:00', '19:30', 90000, 1),
    ('MN-MAU-0075', 'S09', 1, '19:30', '20:00', 90000, 1),
    ('MN-MAU-0076', 'S07', 2, '07:00', '07:30', 60000, 1),
    ('MN-MAU-0076', 'S07', 2, '07:30', '08:00', 60000, 1),
    ('MN-MAU-0077', 'S02', 3, '21:00', '21:30', 60000, 1),
    ('MN-MAU-0077', 'S02', 3, '21:30', '22:00', 60000, 1),
    ('MN-MAU-0078', 'S07', 4, '18:00', '18:30', 90000, 1),
    ('MN-MAU-0078', 'S07', 4, '18:30', '19:00', 90000, 1),
    ('MN-MAU-0079', 'S08', 6, '19:30', '20:00', 90000, 1),
    ('MN-MAU-0079', 'S08', 6, '20:00', '20:30', 90000, 1),
    ('MN-MAU-0079', 'S08', 6, '20:30', '21:00', 90000, 1)
) AS v (so_don, san, lech, tu, den, gia, hl)
JOIN dbo.DonDatSan d ON d.so_don = v.so_don
JOIN dbo.SanDau s ON s.so_hieu_san = v.san;

/* ---- 2.4 DichVuDonDat: dịch vụ kèm theo (đã_trả chỉ dùng cho đồ thuê) ---- */
INSERT INTO dbo.DichVuDonDat (ma_don, ma_san_pham, so_luong, don_gia, so_luong_da_tra)
SELECT d.ma_don, p.ma_san_pham, v.sl, v.gia, v.da_tra
FROM (VALUES
    ('MN-MAU-0001', N'Nước suối', 2, 8000, 0),
    ('MN-MAU-0002', N'Thuê vợt cầu lông', 2, 20000, 2),
    ('MN-MAU-0005', N'Nước tăng lực', 2, 15000, 0),
    ('MN-MAU-0006', N'Thuê vợt pickleball', 2, 30000, 2),
    ('MN-MAU-0009', N'Thuê giày', 1, 15000, 1),
    ('MN-MAU-0010', N'Nước suối', 3, 8000, 0),
    ('MN-MAU-0013', N'Khăn thể thao', 1, 25000, 0),
    ('MN-MAU-0016', N'Thuê vợt pickleball', 1, 30000, 1),
    ('MN-MAU-0017', N'Cầu lông (ống 12 quả)', 1, 190000, 0),
    ('MN-MAU-0019', N'Nước suối', 2, 8000, 0),
    ('MN-MAU-0026', N'Thuê vợt cầu lông', 2, 20000, 0),
    ('MN-MAU-0034', N'Khăn thể thao', 2, 25000, 0),
    ('MN-MAU-0041', N'Thuê vợt pickleball', 2, 30000, 2),
    ('MN-MAU-0046', N'Nước tăng lực', 2, 15000, 0),
    ('MN-MAU-0047', N'Nước suối', 3, 8000, 0),
    ('MN-MAU-0051', N'Nước suối', 1, 8000, 0),
    ('MN-MAU-0054', N'Khăn thể thao', 2, 25000, 0),
    ('MN-MAU-0062', N'Thuê giày', 2, 15000, 2),
    ('MN-MAU-0065', N'Nước suối', 3, 8000, 0),
    ('MN-MAU-0066', N'Thuê giày', 2, 15000, 2),
    ('MN-MAU-0068', N'Nước suối', 2, 8000, 0),
    ('MN-MAU-0070', N'Nước tăng lực', 2, 15000, 0),
    ('MN-MAU-0075', N'Nước suối', 3, 8000, 0)
) AS v (so_don, ten_sp, sl, gia, da_tra)
JOIN dbo.DonDatSan d ON d.so_don = v.so_don
JOIN dbo.SanPham p ON p.ten_san_pham = v.ten_sp;

-- Trừ kho các món bán đứt (đồ thuê không trừ kho)
UPDATE dbo.SanPham SET so_luong_ton = so_luong_ton - 1 WHERE ten_san_pham = N'Cầu lông (ống 12 quả)';
UPDATE dbo.SanPham SET so_luong_ton = so_luong_ton - 5 WHERE ten_san_pham = N'Khăn thể thao';
UPDATE dbo.SanPham SET so_luong_ton = so_luong_ton - 19 WHERE ten_san_pham = N'Nước suối';
UPDATE dbo.SanPham SET so_luong_ton = so_luong_ton - 6 WHERE ten_san_pham = N'Nước tăng lực';

/* ---- 2.5 ThanhToan: QR PayOS (cọc online) và thu tại quầy bằng tiền mặt / chuyển khoản ---- */
INSERT INTO dbo.ThanhToan (ma_don, phuong_thuc, muc_dich, ma_don_payos, ma_giao_dich, so_tien, tien_khach_dua, trang_thai, ngay_thanh_toan, ma_nhan_vien_thu, ngay_tao)
SELECT d.ma_don, v.pt, v.muc, v.payos, v.ma_gd, v.so_tien, v.khach_dua, v.tt, v.ngay_tt, n.ma_nguoi_dung, v.ngay_tao
FROM (VALUES
    ('MN-MAU-0001', 'CASH', 'THANH_TOAN', NULL, NULL, 76000, 80000, 'SUCCESS', DATEADD(MINUTE, -29095, @h0), 'nv.lan', DATEADD(MINUTE, -29095, @h0)),
    ('MN-MAU-0002', 'PAYOS_QR', 'COC', 900000000020, 'MAU-0002-QR', 16000, NULL, 'SUCCESS', DATEADD(MINUTE, -20578, @h0), NULL, DATEADD(MINUTE, -20578, @h0)),
    ('MN-MAU-0002', 'CASH', 'THANH_TOAN', NULL, NULL, 144000, 150000, 'SUCCESS', DATEADD(MINUTE, -18895, @h0), 'nv.lan', DATEADD(MINUTE, -18895, @h0)),
    ('MN-MAU-0003', 'TRANSFER', 'THANH_TOAN', NULL, 'MAU-0003-QUAY', 60000, NULL, 'SUCCESS', DATEADD(MINUTE, -8935, @h0), 'nv.hung', DATEADD(MINUTE, -8935, @h0)),
    ('MN-MAU-0004', 'PAYOS_QR', 'COC', 900000000040, 'MAU-0004-QR', 13500, NULL, 'SUCCESS', DATEADD(MINUTE, -26338, @h0), NULL, DATEADD(MINUTE, -26338, @h0)),
    ('MN-MAU-0004', 'CASH', 'THANH_TOAN', NULL, NULL, 121500, 130000, 'SUCCESS', DATEADD(MINUTE, -24685, @h0), 'nv.hung', DATEADD(MINUTE, -24685, @h0)),
    ('MN-MAU-0005', 'PAYOS_QR', 'COC', 900000000050, 'MAU-0005-QR', 12000, NULL, 'SUCCESS', DATEADD(MINUTE, -14758, @h0), NULL, DATEADD(MINUTE, -14758, @h0)),
    ('MN-MAU-0005', 'TRANSFER', 'THANH_TOAN', NULL, 'MAU-0005-QUAY', 108000, NULL, 'SUCCESS', DATEADD(MINUTE, -13135, @h0), 'nv.lan', DATEADD(MINUTE, -13135, @h0)),
    ('MN-MAU-0006', 'PAYOS_QR', 'COC', 900000000060, 'MAU-0006-QR', 16000, NULL, 'SUCCESS', DATEADD(MINUTE, -29338, @h0), NULL, DATEADD(MINUTE, -29338, @h0)),
    ('MN-MAU-0006', 'CASH', 'THANH_TOAN', NULL, NULL, 144000, 150000, 'SUCCESS', DATEADD(MINUTE, -27715, @h0), 'nv.lan', DATEADD(MINUTE, -27715, @h0)),
    ('MN-MAU-0007', 'CASH', 'THANH_TOAN', NULL, NULL, 200000, 200000, 'SUCCESS', DATEADD(MINUTE, -16075, @h0), 'nv.lan', DATEADD(MINUTE, -16075, @h0)),
    ('MN-MAU-0008', 'PAYOS_QR', 'COC', 900000000080, 'MAU-0008-QR', 4000, NULL, 'SUCCESS', DATEADD(MINUTE, -24238, @h0), NULL, DATEADD(MINUTE, -24238, @h0)),
    ('MN-MAU-0008', 'CASH', 'THANH_TOAN', NULL, NULL, 36000, 40000, 'SUCCESS', DATEADD(MINUTE, -22615, @h0), 'nv.hung', DATEADD(MINUTE, -22615, @h0)),
    ('MN-MAU-0009', 'PAYOS_QR', 'COC', 900000000090, 'MAU-0009-QR', 7500, NULL, 'SUCCESS', DATEADD(MINUTE, -13378, @h0), NULL, DATEADD(MINUTE, -13378, @h0)),
    ('MN-MAU-0009', 'TRANSFER', 'THANH_TOAN', NULL, 'MAU-0009-QUAY', 67500, NULL, 'SUCCESS', DATEADD(MINUTE, -11755, @h0), 'nv.lan', DATEADD(MINUTE, -11755, @h0)),
    ('MN-MAU-0010', 'CASH', 'THANH_TOAN', NULL, NULL, 114000, 120000, 'SUCCESS', DATEADD(MINUTE, -3025, @h0), 'nv.hung', DATEADD(MINUTE, -3025, @h0)),
    ('MN-MAU-0011', 'PAYOS_QR', 'COC', 900000000110, 'MAU-0011-QR', 6000, NULL, 'SUCCESS', DATEADD(MINUTE, -22078, @h0), NULL, DATEADD(MINUTE, -22078, @h0)),
    ('MN-MAU-0011', 'CASH', 'THANH_TOAN', NULL, NULL, 54000, 60000, 'SUCCESS', DATEADD(MINUTE, -20455, @h0), 'nv.lan', DATEADD(MINUTE, -20455, @h0)),
    ('MN-MAU-0012', 'TRANSFER', 'THANH_TOAN', NULL, 'MAU-0012-QUAY', 60000, NULL, 'SUCCESS', DATEADD(MINUTE, -7495, @h0), 'nv.lan', DATEADD(MINUTE, -7495, @h0)),
    ('MN-MAU-0013', 'PAYOS_QR', 'COC', 900000000130, 'MAU-0013-QR', 16000, NULL, 'SUCCESS', DATEADD(MINUTE, -19108, @h0), NULL, DATEADD(MINUTE, -19108, @h0)),
    ('MN-MAU-0013', 'CASH', 'THANH_TOAN', NULL, NULL, 144000, 150000, 'SUCCESS', DATEADD(MINUTE, -17455, @h0), 'nv.hung', DATEADD(MINUTE, -17455, @h0)),
    ('MN-MAU-0014', 'PAYOS_QR', 'COC', 900000000140, 'MAU-0014-QR', 13500, NULL, 'SUCCESS', DATEADD(MINUTE, -7588, @h0), NULL, DATEADD(MINUTE, -7588, @h0)),
    ('MN-MAU-0014', 'CASH', 'THANH_TOAN', NULL, NULL, 121500, 130000, 'SUCCESS', DATEADD(MINUTE, -5935, @h0), 'nv.lan', DATEADD(MINUTE, -5935, @h0)),
    ('MN-MAU-0015', 'CASH', 'THANH_TOAN', NULL, NULL, 40000, 40000, 'SUCCESS', DATEADD(MINUTE, -15355, @h0), 'nv.hung', DATEADD(MINUTE, -15355, @h0)),
    ('MN-MAU-0016', 'PAYOS_QR', 'COC', 900000000160, 'MAU-0016-QR', 13000, NULL, 'SUCCESS', DATEADD(MINUTE, -11998, @h0), NULL, DATEADD(MINUTE, -11998, @h0)),
    ('MN-MAU-0016', 'CASH', 'THANH_TOAN', NULL, NULL, 117000, 120000, 'SUCCESS', DATEADD(MINUTE, -10375, @h0), 'nv.lan', DATEADD(MINUTE, -10375, @h0)),
    ('MN-MAU-0017', 'CASH', 'THANH_TOAN', NULL, NULL, 250000, 250000, 'SUCCESS', DATEADD(MINUTE, -4645, @h0), 'nv.lan', DATEADD(MINUTE, -4645, @h0)),
    ('MN-MAU-0018', 'PAYOS_QR', 'COC', 900000000180, 'MAU-0018-QR', 6000, NULL, 'SUCCESS', DATEADD(MINUTE, -3298, @h0), NULL, DATEADD(MINUTE, -3298, @h0)),
    ('MN-MAU-0018', 'TRANSFER', 'THANH_TOAN', NULL, 'MAU-0018-QUAY', 54000, NULL, 'SUCCESS', DATEADD(MINUTE, -1675, @h0), 'nv.hung', DATEADD(MINUTE, -1675, @h0)),
    ('MN-MAU-0019', 'CASH', 'THANH_TOAN', NULL, NULL, 136000, 140000, 'SUCCESS', DATEADD(MINUTE, -235, @h0), 'nv.hung', DATEADD(MINUTE, -235, @h0)),
    ('MN-MAU-0020', 'PAYOS_QR', 'COC', 900000000200, 'MAU-0020-QR', 6000, NULL, 'SUCCESS', DATEADD(MINUTE, -178, SYSDATETIME()), NULL, DATEADD(MINUTE, -178, SYSDATETIME())),
    ('MN-MAU-0021', 'PAYOS_QR', 'COC', 900000000210, 'MAU-0021-QR', 18000, NULL, 'SUCCESS', DATEADD(MINUTE, -178, SYSDATETIME()), NULL, DATEADD(MINUTE, -178, SYSDATETIME())),
    ('MN-MAU-0022', 'PAYOS_QR', 'COC', 900000000220, 'MAU-0022-QR', 10000, NULL, 'SUCCESS', DATEADD(MINUTE, -178, SYSDATETIME()), NULL, DATEADD(MINUTE, -178, SYSDATETIME())),
    ('MN-MAU-0023', 'TRANSFER', 'THANH_TOAN', NULL, 'MAU-0023-QUAY', 60000, NULL, 'SUCCESS', DATEADD(MINUTE, -180, SYSDATETIME()), 'nv.lan', DATEADD(MINUTE, -180, SYSDATETIME())),
    ('MN-MAU-0024', 'PAYOS_QR', 'COC', 900000000240, 'MAU-0024-QR', 9000, NULL, 'SUCCESS', DATEADD(MINUTE, -178, SYSDATETIME()), NULL, DATEADD(MINUTE, -178, SYSDATETIME())),
    ('MN-MAU-0026', 'PAYOS_QR', 'COC', 900000000260, 'MAU-0026-QR', 10000, NULL, 'SUCCESS', DATEADD(MINUTE, -178, SYSDATETIME()), NULL, DATEADD(MINUTE, -178, SYSDATETIME())),
    ('MN-MAU-0027', 'PAYOS_QR', 'COC', 900000000270, 'MAU-0027-QR', 9000, NULL, 'SUCCESS', DATEADD(MINUTE, -178, SYSDATETIME()), NULL, DATEADD(MINUTE, -178, SYSDATETIME())),
    ('MN-MAU-0028', 'TRANSFER', 'THANH_TOAN', NULL, 'MAU-0028-QUAY', 60000, NULL, 'SUCCESS', DATEADD(MINUTE, -180, SYSDATETIME()), 'nv.lan', DATEADD(MINUTE, -180, SYSDATETIME())),
    ('MN-MAU-0029', 'PAYOS_QR', 'COC', 900000000290, 'MAU-0029-QR', 6000, NULL, 'SUCCESS', DATEADD(MINUTE, -20578, @h0), NULL, DATEADD(MINUTE, -20578, @h0)),
    ('MN-MAU-0030', 'PAYOS_QR', 'COC', 900000000300, 'MAU-0030-QR', 6000, NULL, 'SUCCESS', DATEADD(MINUTE, -9058, @h0), NULL, DATEADD(MINUTE, -9058, @h0)),
    ('MN-MAU-0031', 'PAYOS_QR', 'COC', 900000000310, NULL, 9000, NULL, 'CANCELLED', NULL, NULL, DATEADD(MINUTE, -6240, @h0)),
    ('MN-MAU-0032', 'PAYOS_QR', 'COC', 900000000320, NULL, 10000, NULL, 'CANCELLED', NULL, NULL, DATEADD(MINUTE, -3360, @h0)),
    ('MN-MAU-0033', 'PAYOS_QR', 'COC', 900000000330, NULL, 9000, NULL, 'CANCELLED', NULL, NULL, DATEADD(MINUTE, -180, SYSDATETIME())),
    ('MN-MAU-0034', 'CASH', 'THANH_TOAN', NULL, NULL, 230000, 230000, 'SUCCESS', DATEADD(MINUTE, -1615, @h0), 'nv.lan', DATEADD(MINUTE, -1615, @h0)),
    ('MN-MAU-0035', 'TRANSFER', 'THANH_TOAN', NULL, 'MAU-0035-QUAY', 60000, NULL, 'SUCCESS', DATEADD(MINUTE, -1795, @h0), 'nv.lan', DATEADD(MINUTE, -1795, @h0)),
    ('MN-MAU-0036', 'PAYOS_QR', 'COC', 900000000360, 'MAU-0036-QR', 10000, NULL, 'SUCCESS', DATEADD(MINUTE, -3238, @h0), NULL, DATEADD(MINUTE, -3238, @h0)),
    ('MN-MAU-0036', 'CASH', 'THANH_TOAN', NULL, NULL, 90000, 90000, 'SUCCESS', DATEADD(MINUTE, -1615, @h0), 'nv.lan', DATEADD(MINUTE, -1615, @h0)),
    ('MN-MAU-0037', 'PAYOS_QR', 'COC', 900000000370, 'MAU-0037-QR', 6000, NULL, 'SUCCESS', DATEADD(MINUTE, -26278, @h0), NULL, DATEADD(MINUTE, -26278, @h0)),
    ('MN-MAU-0037', 'CASH', 'THANH_TOAN', NULL, NULL, 54000, 60000, 'SUCCESS', DATEADD(MINUTE, -24655, @h0), 'nv.lan', DATEADD(MINUTE, -24655, @h0)),
    ('MN-MAU-0038', 'TRANSFER', 'THANH_TOAN', NULL, 'MAU-0038-QUAY', 60000, NULL, 'SUCCESS', DATEADD(MINUTE, -16855, @h0), 'nv.lan', DATEADD(MINUTE, -16855, @h0)),
    ('MN-MAU-0039', 'PAYOS_QR', 'COC', 900000000390, 'MAU-0039-QR', 9000, NULL, 'SUCCESS', DATEADD(MINUTE, -14788, @h0), NULL, DATEADD(MINUTE, -14788, @h0)),
    ('MN-MAU-0039', 'CASH', 'THANH_TOAN', NULL, NULL, 81000, 90000, 'SUCCESS', DATEADD(MINUTE, -13135, @h0), 'nv.hung', DATEADD(MINUTE, -13135, @h0)),
    ('MN-MAU-0040', 'PAYOS_QR', 'COC', 900000000400, 'MAU-0040-QR', 6000, NULL, 'SUCCESS', DATEADD(MINUTE, -17908, @h0), NULL, DATEADD(MINUTE, -17908, @h0)),
    ('MN-MAU-0040', 'TRANSFER', 'THANH_TOAN', NULL, 'MAU-0040-QUAY', 54000, NULL, 'SUCCESS', DATEADD(MINUTE, -16285, @h0), 'nv.lan', DATEADD(MINUTE, -16285, @h0)),
    ('MN-MAU-0041', 'CASH', 'THANH_TOAN', NULL, NULL, 260000, 260000, 'SUCCESS', DATEADD(MINUTE, -7405, @h0), 'nv.hung', DATEADD(MINUTE, -7405, @h0)),
    ('MN-MAU-0042', 'PAYOS_QR', 'COC', 900000000420, 'MAU-0042-QR', 6000, NULL, 'SUCCESS', DATEADD(MINUTE, -16378, @h0), NULL, DATEADD(MINUTE, -16378, @h0)),
    ('MN-MAU-0042', 'CASH', 'THANH_TOAN', NULL, NULL, 54000, 60000, 'SUCCESS', DATEADD(MINUTE, -14755, @h0), 'nv.hung', DATEADD(MINUTE, -14755, @h0)),
    ('MN-MAU-0043', 'PAYOS_QR', 'COC', 900000000430, 'MAU-0043-QR', 6000, NULL, 'SUCCESS', DATEADD(MINUTE, -20578, @h0), NULL, DATEADD(MINUTE, -20578, @h0)),
    ('MN-MAU-0043', 'TRANSFER', 'THANH_TOAN', NULL, 'MAU-0043-QUAY', 54000, NULL, 'SUCCESS', DATEADD(MINUTE, -18955, @h0), 'nv.hung', DATEADD(MINUTE, -18955, @h0)),
    ('MN-MAU-0044', 'PAYOS_QR', 'COC', 900000000440, 'MAU-0044-QR', 9000, NULL, 'SUCCESS', DATEADD(MINUTE, -24958, @h0), NULL, DATEADD(MINUTE, -24958, @h0)),
    ('MN-MAU-0044', 'CASH', 'THANH_TOAN', NULL, NULL, 81000, 90000, 'SUCCESS', DATEADD(MINUTE, -23305, @h0), 'nv.lan', DATEADD(MINUTE, -23305, @h0)),
    ('MN-MAU-0045', 'TRANSFER', 'THANH_TOAN', NULL, 'MAU-0045-QUAY', 90000, NULL, 'SUCCESS', DATEADD(MINUTE, -29005, @h0), 'nv.hung', DATEADD(MINUTE, -29005, @h0)),
    ('MN-MAU-0046', 'CASH', 'THANH_TOAN', NULL, NULL, 70000, 70000, 'SUCCESS', DATEADD(MINUTE, -36415, @h0), 'nv.hung', DATEADD(MINUTE, -36415, @h0)),
    ('MN-MAU-0047', 'PAYOS_QR', 'COC', 900000000470, 'MAU-0047-QR', 11400, NULL, 'SUCCESS', DATEADD(MINUTE, -10468, @h0), NULL, DATEADD(MINUTE, -10468, @h0)),
    ('MN-MAU-0047', 'CASH', 'THANH_TOAN', NULL, NULL, 102600, 110000, 'SUCCESS', DATEADD(MINUTE, -8845, @h0), 'nv.lan', DATEADD(MINUTE, -8845, @h0)),
    ('MN-MAU-0048', 'CASH', 'THANH_TOAN', NULL, NULL, 100000, 100000, 'SUCCESS', DATEADD(MINUTE, -27535, @h0), 'nv.hung', DATEADD(MINUTE, -27535, @h0)),
    ('MN-MAU-0049', 'TRANSFER', 'THANH_TOAN', NULL, 'MAU-0049-QUAY', 60000, NULL, 'SUCCESS', DATEADD(MINUTE, -34045, @h0), 'nv.hung', DATEADD(MINUTE, -34045, @h0)),
    ('MN-MAU-0050', 'PAYOS_QR', 'COC', 900000000500, 'MAU-0050-QR', 9000, NULL, 'SUCCESS', DATEADD(MINUTE, -17788, @h0), NULL, DATEADD(MINUTE, -17788, @h0)),
    ('MN-MAU-0050', 'TRANSFER', 'THANH_TOAN', NULL, 'MAU-0050-QUAY', 81000, NULL, 'SUCCESS', DATEADD(MINUTE, -16165, @h0), 'nv.lan', DATEADD(MINUTE, -16165, @h0)),
    ('MN-MAU-0051', 'PAYOS_QR', 'COC', 900000000510, 'MAU-0051-QR', 4800, NULL, 'SUCCESS', DATEADD(MINUTE, -25618, @h0), NULL, DATEADD(MINUTE, -25618, @h0)),
    ('MN-MAU-0051', 'TRANSFER', 'THANH_TOAN', NULL, 'MAU-0051-QUAY', 43200, NULL, 'SUCCESS', DATEADD(MINUTE, -23995, @h0), 'nv.hung', DATEADD(MINUTE, -23995, @h0)),
    ('MN-MAU-0052', 'PAYOS_QR', 'COC', 900000000520, 'MAU-0052-QR', 10000, NULL, 'SUCCESS', DATEADD(MINUTE, -30778, @h0), NULL, DATEADD(MINUTE, -30778, @h0)),
    ('MN-MAU-0052', 'CASH', 'THANH_TOAN', NULL, NULL, 90000, 90000, 'SUCCESS', DATEADD(MINUTE, -29155, @h0), 'nv.hung', DATEADD(MINUTE, -29155, @h0)),
    ('MN-MAU-0053', 'CASH', 'THANH_TOAN', NULL, NULL, 80000, 80000, 'SUCCESS', DATEADD(MINUTE, -9535, @h0), 'nv.lan', DATEADD(MINUTE, -9535, @h0)),
    ('MN-MAU-0054', 'CASH', 'THANH_TOAN', NULL, NULL, 140000, 140000, 'SUCCESS', DATEADD(MINUTE, -40585, @h0), 'nv.lan', DATEADD(MINUTE, -40585, @h0)),
    ('MN-MAU-0055', 'TRANSFER', 'THANH_TOAN', NULL, 'MAU-0055-QUAY', 100000, NULL, 'SUCCESS', DATEADD(MINUTE, -11875, @h0), 'nv.lan', DATEADD(MINUTE, -11875, @h0)),
    ('MN-MAU-0056', 'CASH', 'THANH_TOAN', NULL, NULL, 120000, 120000, 'SUCCESS', DATEADD(MINUTE, -10195, @h0), 'nv.lan', DATEADD(MINUTE, -10195, @h0)),
    ('MN-MAU-0057', 'TRANSFER', 'THANH_TOAN', NULL, 'MAU-0057-QUAY', 90000, NULL, 'SUCCESS', DATEADD(MINUTE, -31885, @h0), 'nv.hung', DATEADD(MINUTE, -31885, @h0)),
    ('MN-MAU-0058', 'CASH', 'THANH_TOAN', NULL, NULL, 60000, 60000, 'SUCCESS', DATEADD(MINUTE, -415, @h0), 'nv.lan', DATEADD(MINUTE, -415, @h0)),
    ('MN-MAU-0059', 'CASH', 'THANH_TOAN', NULL, NULL, 200000, 200000, 'SUCCESS', DATEADD(MINUTE, -38965, @h0), 'nv.lan', DATEADD(MINUTE, -38965, @h0)),
    ('MN-MAU-0060', 'CASH', 'THANH_TOAN', NULL, NULL, 120000, 120000, 'SUCCESS', DATEADD(MINUTE, -29005, @h0), 'nv.hung', DATEADD(MINUTE, -29005, @h0)),
    ('MN-MAU-0061', 'CASH', 'THANH_TOAN', NULL, NULL, 120000, 120000, 'SUCCESS', DATEADD(MINUTE, -3145, @h0), 'nv.lan', DATEADD(MINUTE, -3145, @h0)),
    ('MN-MAU-0062', 'TRANSFER', 'THANH_TOAN', NULL, 'MAU-0062-QUAY', 70000, NULL, 'SUCCESS', DATEADD(MINUTE, -39835, @h0), 'nv.lan', DATEADD(MINUTE, -39835, @h0)),
    ('MN-MAU-0063', 'TRANSFER', 'THANH_TOAN', NULL, 'MAU-0063-QUAY', 200000, NULL, 'SUCCESS', DATEADD(MINUTE, -7345, @h0), 'nv.hung', DATEADD(MINUTE, -7345, @h0)),
    ('MN-MAU-0064', 'CASH', 'THANH_TOAN', NULL, NULL, 60000, 60000, 'SUCCESS', DATEADD(MINUTE, -36295, @h0), 'nv.lan', DATEADD(MINUTE, -36295, @h0)),
    ('MN-MAU-0065', 'PAYOS_QR', 'COC', 900000000650, 'MAU-0065-QR', 11400, NULL, 'SUCCESS', DATEADD(MINUTE, -7708, @h0), NULL, DATEADD(MINUTE, -7708, @h0)),
    ('MN-MAU-0065', 'TRANSFER', 'THANH_TOAN', NULL, 'MAU-0065-QUAY', 102600, NULL, 'SUCCESS', DATEADD(MINUTE, -6085, @h0), 'nv.lan', DATEADD(MINUTE, -6085, @h0)),
    ('MN-MAU-0066', 'CASH', 'THANH_TOAN', NULL, NULL, 180000, 180000, 'SUCCESS', DATEADD(MINUTE, -33295, @h0), 'nv.lan', DATEADD(MINUTE, -33295, @h0)),
    ('MN-MAU-0067', 'PAYOS_QR', 'COC', 900000000670, 'MAU-0067-QR', 9000, NULL, 'SUCCESS', DATEADD(MINUTE, -42058, @h0), NULL, DATEADD(MINUTE, -42058, @h0)),
    ('MN-MAU-0067', 'TRANSFER', 'THANH_TOAN', NULL, 'MAU-0067-QUAY', 81000, NULL, 'SUCCESS', DATEADD(MINUTE, -40435, @h0), 'nv.lan', DATEADD(MINUTE, -40435, @h0)),
    ('MN-MAU-0068', 'PAYOS_QR', 'COC', 900000000680, 'MAU-0068-QR', 13600, NULL, 'SUCCESS', DATEADD(MINUTE, -23458, @h0), NULL, DATEADD(MINUTE, -23458, @h0)),
    ('MN-MAU-0068', 'TRANSFER', 'THANH_TOAN', NULL, 'MAU-0068-QUAY', 122400, NULL, 'SUCCESS', DATEADD(MINUTE, -21775, @h0), 'nv.hung', DATEADD(MINUTE, -21775, @h0)),
    ('MN-MAU-0069', 'PAYOS_QR', 'COC', 900000000690, 'MAU-0069-QR', 10000, NULL, 'SUCCESS', DATEADD(MINUTE, -14908, @h0), NULL, DATEADD(MINUTE, -14908, @h0)),
    ('MN-MAU-0069', 'TRANSFER', 'THANH_TOAN', NULL, 'MAU-0069-QUAY', 90000, NULL, 'SUCCESS', DATEADD(MINUTE, -13285, @h0), 'nv.lan', DATEADD(MINUTE, -13285, @h0)),
    ('MN-MAU-0070', 'PAYOS_QR', 'COC', 900000000700, 'MAU-0070-QR', 9000, NULL, 'SUCCESS', DATEADD(MINUTE, -22078, @h0), NULL, DATEADD(MINUTE, -22078, @h0)),
    ('MN-MAU-0070', 'TRANSFER', 'THANH_TOAN', NULL, 'MAU-0070-QUAY', 81000, NULL, 'SUCCESS', DATEADD(MINUTE, -20455, @h0), 'nv.hung', DATEADD(MINUTE, -20455, @h0)),
    ('MN-MAU-0071', 'PAYOS_QR', 'COC', 900000000710, 'MAU-0071-QR', 9000, NULL, 'SUCCESS', DATEADD(MINUTE, -42388, @h0), NULL, DATEADD(MINUTE, -42388, @h0)),
    ('MN-MAU-0071', 'TRANSFER', 'THANH_TOAN', NULL, 'MAU-0071-QUAY', 81000, NULL, 'SUCCESS', DATEADD(MINUTE, -40705, @h0), 'nv.lan', DATEADD(MINUTE, -40705, @h0)),
    ('MN-MAU-0072', 'TRANSFER', 'THANH_TOAN', NULL, 'MAU-0072-QUAY', 180000, NULL, 'SUCCESS', DATEADD(MINUTE, -28945, @h0), 'nv.lan', DATEADD(MINUTE, -28945, @h0)),
    ('MN-MAU-0073', 'PAYOS_QR', 'COC', 900000000730, 'MAU-0073-QR', 9000, NULL, 'SUCCESS', DATEADD(MINUTE, -30718, @h0), NULL, DATEADD(MINUTE, -30718, @h0)),
    ('MN-MAU-0073', 'TRANSFER', 'THANH_TOAN', NULL, 'MAU-0073-QUAY', 81000, NULL, 'SUCCESS', DATEADD(MINUTE, -29095, @h0), 'nv.hung', DATEADD(MINUTE, -29095, @h0)),
    ('MN-MAU-0074', 'PAYOS_QR', 'COC', 900000000740, 'MAU-0074-QR', 10000, NULL, 'SUCCESS', DATEADD(MINUTE, -178, SYSDATETIME()), NULL, DATEADD(MINUTE, -178, SYSDATETIME())),
    ('MN-MAU-0075', 'PAYOS_QR', 'COC', 900000000750, 'MAU-0075-QR', 20400, NULL, 'SUCCESS', DATEADD(MINUTE, -178, SYSDATETIME()), NULL, DATEADD(MINUTE, -178, SYSDATETIME())),
    ('MN-MAU-0076', 'PAYOS_QR', 'COC', 900000000760, 'MAU-0076-QR', 6000, NULL, 'SUCCESS', DATEADD(MINUTE, -178, SYSDATETIME()), NULL, DATEADD(MINUTE, -178, SYSDATETIME())),
    ('MN-MAU-0077', 'PAYOS_QR', 'COC', 900000000770, 'MAU-0077-QR', 6000, NULL, 'SUCCESS', DATEADD(MINUTE, -178, SYSDATETIME()), NULL, DATEADD(MINUTE, -178, SYSDATETIME())),
    ('MN-MAU-0078', 'PAYOS_QR', 'COC', 900000000780, 'MAU-0078-QR', 9000, NULL, 'SUCCESS', DATEADD(MINUTE, -178, SYSDATETIME()), NULL, DATEADD(MINUTE, -178, SYSDATETIME())),
    ('MN-MAU-0079', 'PAYOS_QR', 'COC', 900000000790, 'MAU-0079-QR', 13500, NULL, 'SUCCESS', DATEADD(MINUTE, -178, SYSDATETIME()), NULL, DATEADD(MINUTE, -178, SYSDATETIME()))
) AS v (so_don, pt, muc, payos, ma_gd, so_tien, khach_dua, tt, ngay_tt, nv, ngay_tao)
JOIN dbo.DonDatSan d ON d.so_don = v.so_don
LEFT JOIN dbo.NguoiDung n ON n.ten_dang_nhap = v.nv;

/* ---- 2.6 HoanTien: PENDING = chờ nhân viên hoàn (hiện ở màn Hoàn tiền), DONE = đã hoàn ---- */
INSERT INTO dbo.HoanTien (ma_thanh_toan, ma_don, so_tien, phuong_thuc, ly_do, trang_thai, ma_nguoi_xu_ly, ngay_tao, ngay_hoan)
SELECT t.ma_thanh_toan, d.ma_don, v.so_tien, v.pt, v.ly_do, v.tt, n.ma_nguoi_dung, v.ngay_tao, v.ngay_hoan
FROM (VALUES
    ('MN-MAU-0027', 'PAYOS_QR', 9000, N'Hủy đơn: Khách báo bận đột xuất (hoàn 100%)', 'PENDING', NULL, SYSDATETIME(), NULL),
    ('MN-MAU-0028', 'TRANSFER', 60000, N'Hủy đơn: Khách đổi sang ngày khác (hoàn 100%)', 'PENDING', NULL, SYSDATETIME(), NULL),
    ('MN-MAU-0029', 'PAYOS_QR', 6000, N'Hủy đơn: Khách đổi lịch (hoàn 100%)', 'DONE', 'nv.hung', DATEADD(MINUTE, -19320, @h0), DATEADD(MINUTE, 180, DATEADD(MINUTE, -19320, @h0)))
) AS v (so_don, pt, so_tien, ly_do, tt, nv, ngay_tao, ngay_hoan)
JOIN dbo.DonDatSan d ON d.so_don = v.so_don
JOIN dbo.ThanhToan t ON t.ma_don = d.ma_don AND t.phuong_thuc = v.pt AND t.trang_thai = 'SUCCESS'
LEFT JOIN dbo.NguoiDung n ON n.ten_dang_nhap = v.nv;

/* ---- 2.7 HoaDon: đơn đã thanh toán đủ ---- */
INSERT INTO dbo.HoaDon (ma_don, so_hoa_don, tien_san, tien_dich_vu, ngay_lap)
SELECT d.ma_don, v.so_hd, v.tien_san, v.tien_dv, v.ngay_lap
FROM (VALUES
    ('MN-MAU-0001', 'HD-MAU-0001', 60000, 16000, DATEADD(MINUTE, -29095, @h0)),
    ('MN-MAU-0002', 'HD-MAU-0002', 120000, 40000, DATEADD(MINUTE, -18895, @h0)),
    ('MN-MAU-0003', 'HD-MAU-0003', 60000, 0, DATEADD(MINUTE, -8935, @h0)),
    ('MN-MAU-0004', 'HD-MAU-0004', 135000, 0, DATEADD(MINUTE, -24685, @h0)),
    ('MN-MAU-0005', 'HD-MAU-0005', 90000, 30000, DATEADD(MINUTE, -13135, @h0)),
    ('MN-MAU-0006', 'HD-MAU-0006', 100000, 60000, DATEADD(MINUTE, -27715, @h0)),
    ('MN-MAU-0007', 'HD-MAU-0007', 200000, 0, DATEADD(MINUTE, -16075, @h0)),
    ('MN-MAU-0008', 'HD-MAU-0008', 40000, 0, DATEADD(MINUTE, -22615, @h0)),
    ('MN-MAU-0009', 'HD-MAU-0009', 60000, 15000, DATEADD(MINUTE, -11755, @h0)),
    ('MN-MAU-0010', 'HD-MAU-0010', 90000, 24000, DATEADD(MINUTE, -3025, @h0)),
    ('MN-MAU-0011', 'HD-MAU-0011', 60000, 0, DATEADD(MINUTE, -20455, @h0)),
    ('MN-MAU-0012', 'HD-MAU-0012', 60000, 0, DATEADD(MINUTE, -7495, @h0)),
    ('MN-MAU-0013', 'HD-MAU-0013', 135000, 25000, DATEADD(MINUTE, -17455, @h0)),
    ('MN-MAU-0014', 'HD-MAU-0014', 135000, 0, DATEADD(MINUTE, -5935, @h0)),
    ('MN-MAU-0015', 'HD-MAU-0015', 40000, 0, DATEADD(MINUTE, -15355, @h0)),
    ('MN-MAU-0016', 'HD-MAU-0016', 100000, 30000, DATEADD(MINUTE, -10375, @h0)),
    ('MN-MAU-0017', 'HD-MAU-0017', 60000, 190000, DATEADD(MINUTE, -4645, @h0)),
    ('MN-MAU-0018', 'HD-MAU-0018', 60000, 0, DATEADD(MINUTE, -1675, @h0)),
    ('MN-MAU-0019', 'HD-MAU-0019', 120000, 16000, DATEADD(MINUTE, -235, @h0)),
    ('MN-MAU-0023', 'HD-MAU-0023', 60000, 0, DATEADD(MINUTE, -180, SYSDATETIME())),
    ('MN-MAU-0034', 'HD-MAU-0034', 180000, 50000, DATEADD(MINUTE, -1615, @h0)),
    ('MN-MAU-0035', 'HD-MAU-0035', 60000, 0, DATEADD(MINUTE, -1795, @h0)),
    ('MN-MAU-0036', 'HD-MAU-0036', 100000, 0, DATEADD(MINUTE, -1615, @h0)),
    ('MN-MAU-0037', 'HD-MAU-0037', 60000, 0, DATEADD(MINUTE, -24655, @h0)),
    ('MN-MAU-0038', 'HD-MAU-0038', 60000, 0, DATEADD(MINUTE, -16855, @h0)),
    ('MN-MAU-0039', 'HD-MAU-0039', 90000, 0, DATEADD(MINUTE, -13135, @h0)),
    ('MN-MAU-0040', 'HD-MAU-0040', 60000, 0, DATEADD(MINUTE, -16285, @h0)),
    ('MN-MAU-0041', 'HD-MAU-0041', 200000, 60000, DATEADD(MINUTE, -7405, @h0)),
    ('MN-MAU-0042', 'HD-MAU-0042', 60000, 0, DATEADD(MINUTE, -14755, @h0)),
    ('MN-MAU-0043', 'HD-MAU-0043', 60000, 0, DATEADD(MINUTE, -18955, @h0)),
    ('MN-MAU-0044', 'HD-MAU-0044', 90000, 0, DATEADD(MINUTE, -23305, @h0)),
    ('MN-MAU-0045', 'HD-MAU-0045', 90000, 0, DATEADD(MINUTE, -29005, @h0)),
    ('MN-MAU-0046', 'HD-MAU-0046', 40000, 30000, DATEADD(MINUTE, -36415, @h0)),
    ('MN-MAU-0047', 'HD-MAU-0047', 90000, 24000, DATEADD(MINUTE, -8845, @h0)),
    ('MN-MAU-0048', 'HD-MAU-0048', 100000, 0, DATEADD(MINUTE, -27535, @h0)),
    ('MN-MAU-0049', 'HD-MAU-0049', 60000, 0, DATEADD(MINUTE, -34045, @h0)),
    ('MN-MAU-0050', 'HD-MAU-0050', 90000, 0, DATEADD(MINUTE, -16165, @h0)),
    ('MN-MAU-0051', 'HD-MAU-0051', 40000, 8000, DATEADD(MINUTE, -23995, @h0)),
    ('MN-MAU-0052', 'HD-MAU-0052', 100000, 0, DATEADD(MINUTE, -29155, @h0)),
    ('MN-MAU-0053', 'HD-MAU-0053', 80000, 0, DATEADD(MINUTE, -9535, @h0)),
    ('MN-MAU-0054', 'HD-MAU-0054', 90000, 50000, DATEADD(MINUTE, -40585, @h0)),
    ('MN-MAU-0055', 'HD-MAU-0055', 100000, 0, DATEADD(MINUTE, -11875, @h0)),
    ('MN-MAU-0056', 'HD-MAU-0056', 120000, 0, DATEADD(MINUTE, -10195, @h0)),
    ('MN-MAU-0057', 'HD-MAU-0057', 90000, 0, DATEADD(MINUTE, -31885, @h0)),
    ('MN-MAU-0058', 'HD-MAU-0058', 60000, 0, DATEADD(MINUTE, -415, @h0)),
    ('MN-MAU-0059', 'HD-MAU-0059', 200000, 0, DATEADD(MINUTE, -38965, @h0)),
    ('MN-MAU-0060', 'HD-MAU-0060', 120000, 0, DATEADD(MINUTE, -29005, @h0)),
    ('MN-MAU-0061', 'HD-MAU-0061', 120000, 0, DATEADD(MINUTE, -3145, @h0)),
    ('MN-MAU-0062', 'HD-MAU-0062', 40000, 30000, DATEADD(MINUTE, -39835, @h0)),
    ('MN-MAU-0063', 'HD-MAU-0063', 200000, 0, DATEADD(MINUTE, -7345, @h0)),
    ('MN-MAU-0064', 'HD-MAU-0064', 60000, 0, DATEADD(MINUTE, -36295, @h0)),
    ('MN-MAU-0065', 'HD-MAU-0065', 90000, 24000, DATEADD(MINUTE, -6085, @h0)),
    ('MN-MAU-0066', 'HD-MAU-0066', 150000, 30000, DATEADD(MINUTE, -33295, @h0)),
    ('MN-MAU-0067', 'HD-MAU-0067', 90000, 0, DATEADD(MINUTE, -40435, @h0)),
    ('MN-MAU-0068', 'HD-MAU-0068', 120000, 16000, DATEADD(MINUTE, -21775, @h0)),
    ('MN-MAU-0069', 'HD-MAU-0069', 100000, 0, DATEADD(MINUTE, -13285, @h0)),
    ('MN-MAU-0070', 'HD-MAU-0070', 60000, 30000, DATEADD(MINUTE, -20455, @h0)),
    ('MN-MAU-0071', 'HD-MAU-0071', 90000, 0, DATEADD(MINUTE, -40705, @h0)),
    ('MN-MAU-0072', 'HD-MAU-0072', 180000, 0, DATEADD(MINUTE, -28945, @h0)),
    ('MN-MAU-0073', 'HD-MAU-0073', 90000, 0, DATEADD(MINUTE, -29095, @h0))
) AS v (so_don, so_hd, tien_san, tien_dv, ngay_lap)
JOIN dbo.DonDatSan d ON d.so_don = v.so_don;

COMMIT TRANSACTION;
GO

/* ---------------------------------------------------------------------------
   3. KIỂM TRA NHANH
   --------------------------------------------------------------------------- */
SELECT trang_thai_don, trang_thai_thanh_toan, COUNT(*) AS so_don, SUM(tong_tien) AS tong_tien
FROM dbo.DonDatSan WHERE ghi_chu = N'[DỮ LIỆU MẪU]' GROUP BY trang_thai_don, trang_thai_thanh_toan ORDER BY trang_thai_don;

SELECT TOP 10 k.ma_code, k.ten, k.so_dien_thoai, COUNT(*) AS so_don,
       SUM(CASE WHEN d.trang_thai_don = 'COMPLETED' THEN d.tong_tien ELSE 0 END) AS tong_chi_tieu
FROM dbo.KhachHang k JOIN dbo.DonDatSan d ON d.ma_khach_hang = k.ma_khach_hang
WHERE d.ghi_chu = N'[DỮ LIỆU MẪU]' GROUP BY k.ma_code, k.ten, k.so_dien_thoai ORDER BY tong_chi_tieu DESC;

SELECT * FROM dbo.vw_DoanhThuNgay ORDER BY ngay DESC;
GO
