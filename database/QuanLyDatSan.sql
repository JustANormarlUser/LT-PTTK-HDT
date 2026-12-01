/* ============================================================================
   QUẢN LÝ ĐẶT SÂN CẦU LÔNG / PICKLEBALL - SQL SERVER

   File này tạo toàn bộ cơ sở dữ liệu: 14 bảng, 1 trigger, 1 hàm tính giá,
   1 thủ tục nhả sân hết hạn, 5 view báo cáo và dữ liệu mẫu.

   CÁCH CHẠY: mở file trong SQL Server Management Studio (SSMS) rồi bấm Execute.
   CẢNH BÁO: chạy lại file sẽ XÓA và tạo lại toàn bộ bảng (mất dữ liệu cũ).

   BỐN MODULE VÀ CÁC BẢNG TƯƠNG ỨNG
   Module 1 - Tài khoản:      NguoiDung, NhatKyThaoTac
   Module 2 - Sân & đặt sân:  LoaiSan, SanDau, BangGiaSan, DonDatSan, ChiTietDonDat
   Module 3 - Thanh toán:     ThanhToan, HoanTien, NhatKyWebhook, ThongBao
   Module 4 - POS & thống kê: SanPham, DichVuDonDat, HoaDon (+ các view báo cáo)

   MÃ LỖI DO DATABASE NÉM RA
     50001  Sân đã có người đặt trong khung giờ này (từ trigger)
   ============================================================================ */

USE master;
GO

IF DB_ID(N'QuanLyDatSan') IS NULL
    CREATE DATABASE QuanLyDatSan COLLATE Vietnamese_CI_AS;
GO

USE QuanLyDatSan;
GO

-- Hàm OPENJSON (backend dùng để thêm nhiều khung giờ một lần) cần compatibility level >= 130
IF (SELECT compatibility_level FROM sys.databases WHERE name = DB_NAME()) < 130
BEGIN
    DECLARE @lenh NVARCHAR(200) = N'ALTER DATABASE ' + QUOTENAME(DB_NAME()) + N' SET COMPATIBILITY_LEVEL = 130';
    EXEC (@lenh);
END
GO

SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
SET ARITHABORT ON;
GO

/* ----------------------------------------------------------------------------
   0. XÓA ĐỐI TƯỢNG CŨ (để chạy lại file nhiều lần được)
   ---------------------------------------------------------------------------- */
DROP VIEW IF EXISTS dbo.vw_TyLeLapDay;
DROP VIEW IF EXISTS dbo.vw_DoanhThuNgay;
DROP VIEW IF EXISTS dbo.vw_DonDatTongHop;
DROP VIEW IF EXISTS dbo.vw_TrangThaiSanHienTai;
DROP VIEW IF EXISTS dbo.vw_LichDatSan;
GO
DROP PROCEDURE IF EXISTS dbo.sp_HetHanGiuCho;
DROP FUNCTION IF EXISTS dbo.fn_GiaGio;
GO
DROP TABLE IF EXISTS dbo.NhatKyThaoTac;
DROP TABLE IF EXISTS dbo.NhatKyWebhook;
DROP TABLE IF EXISTS dbo.ThongBao;
DROP TABLE IF EXISTS dbo.HoaDon;
DROP TABLE IF EXISTS dbo.HoanTien;
DROP TABLE IF EXISTS dbo.ThanhToan;
DROP TABLE IF EXISTS dbo.DichVuDonDat;
DROP TABLE IF EXISTS dbo.SanPham;
DROP TABLE IF EXISTS dbo.ChiTietDonDat;
DROP TABLE IF EXISTS dbo.DonDatSan;
DROP TABLE IF EXISTS dbo.BangGiaSan;
DROP TABLE IF EXISTS dbo.SanDau;
DROP TABLE IF EXISTS dbo.LoaiSan;
DROP TABLE IF EXISTS dbo.NguoiDung;
DROP SEQUENCE IF EXISTS dbo.sq_SoDon;
DROP SEQUENCE IF EXISTS dbo.sq_HoaDon;
GO

/* ============================================================================
   PHẦN A - BẢNG
   ============================================================================ */

/* ----------------------------------------------------------------------------
   1. NGUOIDUNG: tài khoản nội bộ (nhân viên / quản lý), do quản lý cấp.
      Khách đặt sân online KHÔNG cần tài khoản.
   ---------------------------------------------------------------------------- */
CREATE TABLE dbo.NguoiDung (
    ma_nguoi_dung   INT IDENTITY(1,1) NOT NULL,
    ten_dang_nhap   VARCHAR(50)       NOT NULL,
    mat_khau_bam    VARCHAR(255)      NOT NULL,   -- mã băm bcrypt, KHÔNG lưu mật khẩu thô
    ho_ten          NVARCHAR(100)     NOT NULL,
    email           VARCHAR(100)      NULL,
    so_dien_thoai   VARCHAR(15)       NULL,
    vai_tro         VARCHAR(10)       NOT NULL CONSTRAINT DF_NguoiDung_VaiTro DEFAULT 'STAFF',
    dang_hoat_dong  BIT               NOT NULL CONSTRAINT DF_NguoiDung_HoatDong DEFAULT 1,
    ngay_tao        DATETIME2(0)      NOT NULL CONSTRAINT DF_NguoiDung_NgayTao DEFAULT SYSDATETIME(),
    CONSTRAINT PK_NguoiDung PRIMARY KEY CLUSTERED (ma_nguoi_dung),
    CONSTRAINT UQ_NguoiDung_TenDangNhap UNIQUE (ten_dang_nhap),
    CONSTRAINT CK_NguoiDung_VaiTro CHECK (vai_tro IN ('STAFF', 'ADMIN')),
    CONSTRAINT CK_NguoiDung_Email  CHECK (email IS NULL OR email LIKE '_%@_%._%'),
    CONSTRAINT CK_NguoiDung_Sdt    CHECK (so_dien_thoai IS NULL OR (so_dien_thoai NOT LIKE '%[^0-9]%' AND LEN(so_dien_thoai) BETWEEN 9 AND 11))
);
GO

/* ----------------------------------------------------------------------------
   2. LOAISAN: môn + hạng sân (Cầu lông thường, Cầu lông VIP, Pickleball...)
   ---------------------------------------------------------------------------- */
CREATE TABLE dbo.LoaiSan (
    ma_loai   INT IDENTITY(1,1) NOT NULL,
    ten_loai  NVARCHAR(100)     NOT NULL,
    mon       VARCHAR(15)       NOT NULL,
    hang      VARCHAR(10)       NOT NULL CONSTRAINT DF_LoaiSan_Hang DEFAULT 'THUONG',
    CONSTRAINT PK_LoaiSan PRIMARY KEY CLUSTERED (ma_loai),
    CONSTRAINT UQ_LoaiSan_TenLoai UNIQUE (ten_loai),
    CONSTRAINT CK_LoaiSan_Mon  CHECK (mon IN ('BADMINTON', 'PICKLEBALL')),
    CONSTRAINT CK_LoaiSan_Hang CHECK (hang IN ('THUONG', 'VIP'))
);
GO

/* ----------------------------------------------------------------------------
   3. SANDAU: từng sân cụ thể. Thêm sân mới = thêm một dòng.
      trang_thai: ACTIVE (nhận đặt) / INACTIVE (ngừng hoạt động hoặc đang bảo trì)
   ---------------------------------------------------------------------------- */
CREATE TABLE dbo.SanDau (
    ma_san        INT IDENTITY(1,1) NOT NULL,
    so_hieu_san   VARCHAR(20)       NOT NULL,
    ten_san       NVARCHAR(100)     NOT NULL,
    ma_loai       INT               NOT NULL,
    trang_thai    VARCHAR(10)       NOT NULL CONSTRAINT DF_SanDau_TrangThai DEFAULT 'ACTIVE',
    gio_mo_cua    TIME(0)           NOT NULL CONSTRAINT DF_SanDau_GioMo DEFAULT '05:00',
    gio_dong_cua  TIME(0)           NOT NULL CONSTRAINT DF_SanDau_GioDong DEFAULT '23:00',
    mo_ta         NVARCHAR(255)     NULL,
    CONSTRAINT PK_SanDau PRIMARY KEY CLUSTERED (ma_san),
    CONSTRAINT UQ_SanDau_SoHieu UNIQUE (so_hieu_san),
    CONSTRAINT FK_SanDau_LoaiSan FOREIGN KEY (ma_loai) REFERENCES dbo.LoaiSan (ma_loai),
    CONSTRAINT CK_SanDau_TrangThai CHECK (trang_thai IN ('ACTIVE', 'INACTIVE')),
    CONSTRAINT CK_SanDau_Gio CHECK (gio_dong_cua > gio_mo_cua)
);
GO

/* ----------------------------------------------------------------------------
   4. BANGGIASAN: giá thuê theo giờ của từng LOẠI SÂN, chia khung cao điểm / thường.
      Ví dụ: Cầu lông thường 05:00-17:00 = 40.000đ (OFFPEAK), 17:00-23:00 = 60.000đ (PEAK)
      Hai dòng giá của cùng một loại sân không được chồng giờ (backend kiểm tra khi lưu).
   ---------------------------------------------------------------------------- */
CREATE TABLE dbo.BangGiaSan (
    ma_bang_gia   INT IDENTITY(1,1) NOT NULL,
    ma_loai       INT               NOT NULL,
    khung_gio     VARCHAR(10)       NOT NULL,
    gio_bat_dau   TIME(0)           NOT NULL,
    gio_ket_thuc  TIME(0)           NOT NULL,
    gia_moi_gio   DECIMAL(12,0)     NOT NULL,
    CONSTRAINT PK_BangGiaSan PRIMARY KEY CLUSTERED (ma_bang_gia),
    CONSTRAINT FK_BangGiaSan_LoaiSan FOREIGN KEY (ma_loai) REFERENCES dbo.LoaiSan (ma_loai),
    CONSTRAINT CK_BangGiaSan_KhungGio CHECK (khung_gio IN ('PEAK', 'OFFPEAK')),
    CONSTRAINT CK_BangGiaSan_Gio CHECK (gio_ket_thuc > gio_bat_dau),
    CONSTRAINT CK_BangGiaSan_Moc30 CHECK (
        DATEDIFF(SECOND, CAST('00:00:00' AS TIME(0)), gio_bat_dau)  % 1800 = 0 AND
        DATEDIFF(SECOND, CAST('00:00:00' AS TIME(0)), gio_ket_thuc) % 1800 = 0),
    CONSTRAINT CK_BangGiaSan_Gia CHECK (gia_moi_gio > 0)
);
GO

/* ----------------------------------------------------------------------------
   5. DONDATSAN: đơn đặt sân (online / tại quầy) hoặc đơn bán hàng lẻ.

      Vòng đời trạng thái đơn:
        HOLDING (giữ chỗ chờ thanh toán) --thanh toán--> CONFIRMED (đã xác nhận)
        CONFIRMED --check-in--> CHECKED_IN (đang chơi) --thanh toán đủ + trả sân--> COMPLETED
        HOLDING --quá hạn--> EXPIRED        HOLDING / CONFIRMED --hủy--> CANCELLED

      Trạng thái thanh toán: PENDING -> PARTIAL (đã cọc / trả một phần) -> PAID -> REFUNDED

      tong_tien = tiền sân + tiền dịch vụ. tien_coc = số tiền khách phải trả ngay khi
      đặt online (bằng tong_tien nếu không thu cọc).
   ---------------------------------------------------------------------------- */
CREATE TABLE dbo.DonDatSan (
    ma_don                 INT IDENTITY(1,1) NOT NULL,
    so_don                 VARCHAR(20)       NOT NULL,
    ma_nhan_vien_tao       INT               NULL,       -- NULL nếu khách tự đặt online
    kenh_dat               VARCHAR(10)       NOT NULL,   -- ONLINE / POS
    loai_don               VARCHAR(12)       NOT NULL CONSTRAINT DF_Don_LoaiDon DEFAULT 'DAT_SAN',
    ten_khach              NVARCHAR(100)     NULL,
    sdt_khach              VARCHAR(15)       NULL,
    email_khach            VARCHAR(254)      NULL,
    tong_tien              DECIMAL(12,0)     NOT NULL CONSTRAINT DF_Don_TongTien DEFAULT 0,
    tien_coc               DECIMAL(12,0)     NOT NULL CONSTRAINT DF_Don_TienCoc DEFAULT 0,
    trang_thai_thanh_toan  VARCHAR(10)       NOT NULL CONSTRAINT DF_Don_TTThanhToan DEFAULT 'PENDING',
    trang_thai_don         VARCHAR(10)       NOT NULL,
    het_han_giu_cho        DATETIME2(0)      NULL,
    gio_vao_thuc_te        DATETIME2(0)      NULL,       -- lúc check-in
    gio_ra_thuc_te         DATETIME2(0)      NULL,       -- lúc trả sân
    ghi_chu                NVARCHAR(500)     NULL,
    huy_luc                DATETIME2(0)      NULL,
    ly_do_huy              NVARCHAR(255)     NULL,
    ma_nguoi_huy           INT               NULL,       -- NULL nếu khách tự hủy / hệ thống hủy
    ngay_tao               DATETIME2(0)      NOT NULL CONSTRAINT DF_Don_NgayTao DEFAULT SYSDATETIME(),
    CONSTRAINT PK_DonDatSan PRIMARY KEY CLUSTERED (ma_don),
    CONSTRAINT UQ_DonDatSan_SoDon UNIQUE (so_don),
    CONSTRAINT FK_DonDatSan_NhanVien FOREIGN KEY (ma_nhan_vien_tao) REFERENCES dbo.NguoiDung (ma_nguoi_dung),
    CONSTRAINT FK_DonDatSan_NguoiHuy FOREIGN KEY (ma_nguoi_huy) REFERENCES dbo.NguoiDung (ma_nguoi_dung),
    CONSTRAINT CK_Don_KenhVaNguoiTao CHECK (
        (kenh_dat = 'ONLINE' AND ma_nhan_vien_tao IS NULL) OR (kenh_dat = 'POS' AND ma_nhan_vien_tao IS NOT NULL)),
    CONSTRAINT CK_Don_OnlineCoLienHe CHECK (kenh_dat <> 'ONLINE' OR (sdt_khach IS NOT NULL AND email_khach IS NOT NULL)),
    CONSTRAINT CK_Don_HoldingCoHan CHECK (trang_thai_don <> 'HOLDING' OR het_han_giu_cho IS NOT NULL),
    CONSTRAINT CK_Don_LoaiDon CHECK (loai_don IN ('DAT_SAN', 'BAN_DICH_VU')),
    CONSTRAINT CK_Don_BanDichVuLaPOS CHECK (loai_don <> 'BAN_DICH_VU' OR kenh_dat = 'POS'),
    CONSTRAINT CK_Don_Tien CHECK (tong_tien >= 0 AND tien_coc >= 0),
    CONSTRAINT CK_Don_TTThanhToan CHECK (trang_thai_thanh_toan IN ('PENDING', 'PARTIAL', 'PAID', 'REFUNDED')),
    CONSTRAINT CK_Don_TrangThai CHECK (trang_thai_don IN ('HOLDING', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED', 'CANCELLED', 'EXPIRED')),
    CONSTRAINT CK_Don_Sdt CHECK (sdt_khach IS NULL OR (sdt_khach NOT LIKE '%[^0-9]%' AND LEN(sdt_khach) BETWEEN 9 AND 11)),
    CONSTRAINT CK_Don_Email CHECK (email_khach IS NULL OR email_khach LIKE '_%@_%._%'),
    CONSTRAINT CK_Don_CheckIn CHECK (trang_thai_don NOT IN ('CHECKED_IN', 'COMPLETED') OR loai_don = 'BAN_DICH_VU' OR gio_vao_thuc_te IS NOT NULL),
    CONSTRAINT CK_Don_HoanThanhPhaiDaTra CHECK (trang_thai_don <> 'COMPLETED' OR trang_thai_thanh_toan = 'PAID'),
    CONSTRAINT CK_Don_HuyCoThoiDiem CHECK (trang_thai_don <> 'CANCELLED' OR huy_luc IS NOT NULL)
);
GO

/* ----------------------------------------------------------------------------
   6. CHITIETDONDAT: mỗi dòng là MỘT KHUNG 30 PHÚT của một sân trong một ngày.
      Một đơn có thể có nhiều dòng (nhiều sân, nhiều khung giờ).
      con_hieu_luc = 1: đang giữ sân. Hủy / hết hạn: đặt về 0 để NHẢ SÂN nhưng vẫn giữ lịch sử.
      Chống đặt trùng 2 lớp: unique index (bên dưới) + trigger trg_ChiTiet_ChongTrung.
   ---------------------------------------------------------------------------- */
CREATE TABLE dbo.ChiTietDonDat (
    ma_chi_tiet   INT IDENTITY(1,1) NOT NULL,
    ma_don        INT               NOT NULL,
    ma_san        INT               NOT NULL,
    ngay_choi     DATE              NOT NULL,
    gio_bat_dau   TIME(0)           NOT NULL,
    gio_ket_thuc  TIME(0)           NOT NULL,
    don_gia_gio   DECIMAL(12,0)     NOT NULL,
    thanh_tien    AS CAST(don_gia_gio * DATEDIFF(MINUTE, gio_bat_dau, gio_ket_thuc) / 60.0 AS DECIMAL(12,0)) PERSISTED,
    con_hieu_luc  BIT               NOT NULL CONSTRAINT DF_ChiTiet_ConHieuLuc DEFAULT 1,
    CONSTRAINT PK_ChiTietDonDat PRIMARY KEY CLUSTERED (ma_chi_tiet),
    CONSTRAINT FK_ChiTiet_Don FOREIGN KEY (ma_don) REFERENCES dbo.DonDatSan (ma_don) ON DELETE CASCADE,
    CONSTRAINT FK_ChiTiet_San FOREIGN KEY (ma_san) REFERENCES dbo.SanDau (ma_san),
    CONSTRAINT CK_ChiTiet_Gio CHECK (gio_ket_thuc > gio_bat_dau),
    CONSTRAINT CK_ChiTiet_Moc30 CHECK (
        DATEDIFF(SECOND, CAST('00:00:00' AS TIME(0)), gio_bat_dau)  % 1800 = 0 AND
        DATEDIFF(SECOND, CAST('00:00:00' AS TIME(0)), gio_ket_thuc) % 1800 = 0),
    CONSTRAINT CK_ChiTiet_DonGia CHECK (don_gia_gio > 0)
);
GO

/* ----------------------------------------------------------------------------
   7. SANPHAM: nước uống, đồ cho thuê (vợt, giày), hàng bán lẻ (cầu, khăn...)
      THUE_DO: cho thuê, KHÔNG trừ kho vì khách trả lại (chỉ kiểm tra còn đủ)
      DO_UONG / BAN_LE: bán đứt, tự trừ kho
   ---------------------------------------------------------------------------- */
CREATE TABLE dbo.SanPham (
    ma_san_pham      INT IDENTITY(1,1) NOT NULL,
    ten_san_pham     NVARCHAR(100)     NOT NULL,
    loai_san_pham    VARCHAR(10)       NOT NULL,
    don_vi_tinh      NVARCHAR(20)      NOT NULL CONSTRAINT DF_SanPham_DonVi DEFAULT N'cái',
    don_gia          DECIMAL(12,0)     NOT NULL,
    so_luong_ton     INT               NOT NULL CONSTRAINT DF_SanPham_Ton DEFAULT 0,
    dang_kinh_doanh  BIT               NOT NULL CONSTRAINT DF_SanPham_KinhDoanh DEFAULT 1,
    CONSTRAINT PK_SanPham PRIMARY KEY CLUSTERED (ma_san_pham),
    CONSTRAINT UQ_SanPham_Ten UNIQUE (ten_san_pham),
    CONSTRAINT CK_SanPham_Loai CHECK (loai_san_pham IN ('DO_UONG', 'THUE_DO', 'BAN_LE')),
    CONSTRAINT CK_SanPham_DonGia CHECK (don_gia >= 0),
    CONSTRAINT CK_SanPham_Ton CHECK (so_luong_ton >= 0)
);
GO

/* ----------------------------------------------------------------------------
   8. DICHVUDONDAT: sản phẩm / dịch vụ nằm trong một đơn (lưu đơn giá tại lúc bán).
      so_luong_da_tra chỉ dùng cho đồ cho thuê.
   ---------------------------------------------------------------------------- */
CREATE TABLE dbo.DichVuDonDat (
    ma_dich_vu_don   INT IDENTITY(1,1) NOT NULL,
    ma_don           INT               NOT NULL,
    ma_san_pham      INT               NOT NULL,
    so_luong         INT               NOT NULL,
    don_gia          DECIMAL(12,0)     NOT NULL,
    thanh_tien       AS (so_luong * don_gia) PERSISTED,
    so_luong_da_tra  INT               NOT NULL CONSTRAINT DF_DichVu_DaTra DEFAULT 0,
    CONSTRAINT PK_DichVuDonDat PRIMARY KEY CLUSTERED (ma_dich_vu_don),
    CONSTRAINT FK_DichVu_Don FOREIGN KEY (ma_don) REFERENCES dbo.DonDatSan (ma_don) ON DELETE CASCADE,
    CONSTRAINT FK_DichVu_SanPham FOREIGN KEY (ma_san_pham) REFERENCES dbo.SanPham (ma_san_pham),
    CONSTRAINT CK_DichVu_SoLuong CHECK (so_luong > 0),
    CONSTRAINT CK_DichVu_DaTra CHECK (so_luong_da_tra >= 0 AND so_luong_da_tra <= so_luong)
);
GO

/* ----------------------------------------------------------------------------
   9. THANHTOAN: các lần thanh toán của một đơn.
      PAYOS_QR: khách quét QR (online hoặc tại quầy); CASH / TRANSFER: nhân viên thu tại quầy.
      muc_dich: COC (đặt cọc / trả một phần) hoặc THANH_TOAN (trả đủ phần còn lại).
   ---------------------------------------------------------------------------- */
CREATE TABLE dbo.ThanhToan (
    ma_thanh_toan     INT IDENTITY(1,1) NOT NULL,
    ma_don            INT               NOT NULL,
    phuong_thuc       VARCHAR(15)       NOT NULL,
    muc_dich          VARCHAR(12)       NOT NULL CONSTRAINT DF_ThanhToan_MucDich DEFAULT 'THANH_TOAN',
    ma_don_payos      BIGINT            NULL,        -- orderCode gửi sang PayOS
    link_thanh_toan   NVARCHAR(500)     NULL,
    ma_giao_dich      VARCHAR(100)      NULL,        -- mã giao dịch ngân hàng (chống ghi trùng)
    so_tien           DECIMAL(12,0)     NOT NULL,
    tien_khach_dua    DECIMAL(12,0)     NULL,        -- chỉ với tiền mặt
    tien_thoi         AS (CASE WHEN tien_khach_dua IS NULL THEN NULL ELSE tien_khach_dua - so_tien END) PERSISTED,
    trang_thai        VARCHAR(10)       NOT NULL CONSTRAINT DF_ThanhToan_TrangThai DEFAULT 'PENDING',
    ngay_thanh_toan   DATETIME2(0)      NULL,
    ma_nhan_vien_thu  INT               NULL,
    ngay_tao          DATETIME2(0)      NOT NULL CONSTRAINT DF_ThanhToan_NgayTao DEFAULT SYSDATETIME(),
    CONSTRAINT PK_ThanhToan PRIMARY KEY CLUSTERED (ma_thanh_toan),
    CONSTRAINT FK_ThanhToan_Don FOREIGN KEY (ma_don) REFERENCES dbo.DonDatSan (ma_don),
    CONSTRAINT FK_ThanhToan_NhanVien FOREIGN KEY (ma_nhan_vien_thu) REFERENCES dbo.NguoiDung (ma_nguoi_dung),
    CONSTRAINT CK_ThanhToan_PhuongThuc CHECK (phuong_thuc IN ('PAYOS_QR', 'CASH', 'TRANSFER')),
    CONSTRAINT CK_ThanhToan_MucDich CHECK (muc_dich IN ('COC', 'THANH_TOAN')),
    CONSTRAINT CK_ThanhToan_PayOS CHECK (phuong_thuc = 'PAYOS_QR' OR ma_don_payos IS NULL),
    CONSTRAINT CK_ThanhToan_SoTien CHECK (so_tien > 0),
    CONSTRAINT CK_ThanhToan_TienKhachDua CHECK (tien_khach_dua IS NULL OR (phuong_thuc = 'CASH' AND tien_khach_dua >= so_tien)),
    CONSTRAINT CK_ThanhToan_TaiQuayCoNguoiThu CHECK (phuong_thuc = 'PAYOS_QR' OR ma_nhan_vien_thu IS NOT NULL),
    CONSTRAINT CK_ThanhToan_TrangThai CHECK (trang_thai IN ('PENDING', 'SUCCESS', 'FAILED', 'CANCELLED', 'REFUNDED')),
    CONSTRAINT CK_ThanhToan_ThanhCongCoNgay CHECK (trang_thai <> 'SUCCESS' OR ngay_thanh_toan IS NOT NULL)
);
GO

/* ----------------------------------------------------------------------------
   10. HOANTIEN: yêu cầu hoàn tiền khi hủy đơn đã thanh toán.
       PENDING: chờ nhân viên chuyển / đưa tiền lại cho khách. DONE: đã hoàn xong.
   ---------------------------------------------------------------------------- */
CREATE TABLE dbo.HoanTien (
    ma_hoan_tien   INT IDENTITY(1,1) NOT NULL,
    ma_thanh_toan  INT               NOT NULL,
    ma_don         INT               NOT NULL,
    so_tien        DECIMAL(12,0)     NOT NULL,
    phuong_thuc    VARCHAR(15)       NOT NULL,
    ly_do          NVARCHAR(255)     NOT NULL,
    trang_thai     VARCHAR(10)       NOT NULL CONSTRAINT DF_HoanTien_TrangThai DEFAULT 'PENDING',
    ma_nguoi_xu_ly INT               NULL,
    ngay_tao       DATETIME2(0)      NOT NULL CONSTRAINT DF_HoanTien_NgayTao DEFAULT SYSDATETIME(),
    ngay_hoan      DATETIME2(0)      NULL,
    CONSTRAINT PK_HoanTien PRIMARY KEY CLUSTERED (ma_hoan_tien),
    CONSTRAINT FK_HoanTien_ThanhToan FOREIGN KEY (ma_thanh_toan) REFERENCES dbo.ThanhToan (ma_thanh_toan),
    CONSTRAINT FK_HoanTien_Don FOREIGN KEY (ma_don) REFERENCES dbo.DonDatSan (ma_don),
    CONSTRAINT FK_HoanTien_NguoiXuLy FOREIGN KEY (ma_nguoi_xu_ly) REFERENCES dbo.NguoiDung (ma_nguoi_dung),
    CONSTRAINT CK_HoanTien_SoTien CHECK (so_tien > 0),
    CONSTRAINT CK_HoanTien_PhuongThuc CHECK (phuong_thuc IN ('PAYOS_QR', 'CASH', 'TRANSFER')),
    CONSTRAINT CK_HoanTien_TrangThai CHECK (trang_thai IN ('PENDING', 'DONE')),
    CONSTRAINT CK_HoanTien_XongCoNgay CHECK (trang_thai <> 'DONE' OR ngay_hoan IS NOT NULL)
);
GO

/* ----------------------------------------------------------------------------
   11. HOADON: hóa đơn nội bộ, mỗi đơn một hóa đơn, lập khi đã thanh toán đủ.
       Lưu sẵn số tiền tại lúc lập để in lại luôn đúng.
   ---------------------------------------------------------------------------- */
CREATE TABLE dbo.HoaDon (
    ma_hoa_don    INT IDENTITY(1,1) NOT NULL,
    ma_don        INT               NOT NULL,
    so_hoa_don    VARCHAR(30)       NOT NULL,
    tien_san      DECIMAL(12,0)     NOT NULL CONSTRAINT DF_HoaDon_TienSan DEFAULT 0,
    tien_dich_vu  DECIMAL(12,0)     NOT NULL CONSTRAINT DF_HoaDon_TienDV DEFAULT 0,
    tong_cong     AS (tien_san + tien_dich_vu) PERSISTED,
    ngay_lap      DATETIME2(0)      NOT NULL CONSTRAINT DF_HoaDon_NgayLap DEFAULT SYSDATETIME(),
    CONSTRAINT PK_HoaDon PRIMARY KEY CLUSTERED (ma_hoa_don),
    CONSTRAINT UQ_HoaDon_MaDon UNIQUE (ma_don),
    CONSTRAINT UQ_HoaDon_SoHoaDon UNIQUE (so_hoa_don),
    CONSTRAINT FK_HoaDon_Don FOREIGN KEY (ma_don) REFERENCES dbo.DonDatSan (ma_don),
    CONSTRAINT CK_HoaDon_Tien CHECK (tien_san >= 0 AND tien_dich_vu >= 0)
);
GO

/* ----------------------------------------------------------------------------
   12. THONGBAO: hàng đợi email. Backend tạo dòng PENDING rồi một việc nền gửi đi;
       lỗi thì thử lại tối đa 5 lần mà không làm hỏng luồng đặt sân.
   ---------------------------------------------------------------------------- */
CREATE TABLE dbo.ThongBao (
    ma_thong_bao  INT IDENTITY(1,1) NOT NULL,
    ma_don        INT               NOT NULL,
    loai_su_kien  VARCHAR(12)       NOT NULL,
    trang_thai    VARCHAR(10)       NOT NULL CONSTRAINT DF_ThongBao_TrangThai DEFAULT 'PENDING',
    so_lan_thu    INT               NOT NULL CONSTRAINT DF_ThongBao_SoLanThu DEFAULT 0,
    loi_cuoi      NVARCHAR(500)     NULL,
    ngay_tao      DATETIME2(0)      NOT NULL CONSTRAINT DF_ThongBao_NgayTao DEFAULT SYSDATETIME(),
    ngay_gui      DATETIME2(0)      NULL,
    CONSTRAINT PK_ThongBao PRIMARY KEY CLUSTERED (ma_thong_bao),
    CONSTRAINT FK_ThongBao_Don FOREIGN KEY (ma_don) REFERENCES dbo.DonDatSan (ma_don),
    CONSTRAINT CK_ThongBao_Loai CHECK (loai_su_kien IN ('XAC_NHAN', 'HET_HAN', 'HUY_DON')),
    CONSTRAINT CK_ThongBao_TrangThai CHECK (trang_thai IN ('PENDING', 'SENT', 'FAILED'))
);
GO

/* ----------------------------------------------------------------------------
   13. NHATKYWEBHOOK: ghi lại mọi webhook từ cổng thanh toán (kể cả hợp lệ hay không)
       để đối soát. Xem nhanh: SELECT TOP 50 * FROM NhatKyWebhook ORDER BY ma_nhat_ky DESC
   ---------------------------------------------------------------------------- */
CREATE TABLE dbo.NhatKyWebhook (
    ma_nhat_ky     INT IDENTITY(1,1) NOT NULL,
    ma_thanh_toan  INT               NULL,
    ma_don_payos   BIGINT            NULL,
    ket_qua        VARCHAR(12)       NOT NULL,
    ly_do          NVARCHAR(255)     NULL,
    noi_dung_goc   NVARCHAR(MAX)     NULL,
    ngay_nhan      DATETIME2(0)      NOT NULL CONSTRAINT DF_Webhook_Ngay DEFAULT SYSDATETIME(),
    CONSTRAINT PK_NhatKyWebhook PRIMARY KEY CLUSTERED (ma_nhat_ky),
    CONSTRAINT FK_Webhook_ThanhToan FOREIGN KEY (ma_thanh_toan) REFERENCES dbo.ThanhToan (ma_thanh_toan),
    CONSTRAINT CK_Webhook_KetQua CHECK (ket_qua IN ('ACCEPTED', 'REJECTED', 'DUPLICATE', 'NEEDS_REVIEW'))
);
GO

/* ----------------------------------------------------------------------------
   14. NHATKYTHAOTAC: nhật ký ai đã làm gì, lúc nào (sửa giá, hủy đơn, hoàn tiền,
       cấp tài khoản...). gia_tri_cu / gia_tri_moi lưu dạng JSON.
   ---------------------------------------------------------------------------- */
CREATE TABLE dbo.NhatKyThaoTac (
    ma_nhat_ky     BIGINT IDENTITY(1,1) NOT NULL,
    ma_nguoi_dung  INT               NULL,           -- NULL = khách online / hệ thống
    hanh_dong      VARCHAR(30)       NOT NULL,       -- TAO, SUA, XOA, HUY_DON, HOAN_TIEN...
    doi_tuong      VARCHAR(30)       NOT NULL,       -- SanDau, BangGiaSan, DonDatSan...
    ma_doi_tuong   VARCHAR(50)       NULL,
    gia_tri_cu     NVARCHAR(MAX)     NULL,
    gia_tri_moi    NVARCHAR(MAX)     NULL,
    dia_chi_ip     VARCHAR(45)       NULL,
    ngay           DATETIME2(0)      NOT NULL CONSTRAINT DF_NhatKy_Ngay DEFAULT SYSDATETIME(),
    CONSTRAINT PK_NhatKyThaoTac PRIMARY KEY CLUSTERED (ma_nhat_ky),
    CONSTRAINT FK_NhatKy_NguoiDung FOREIGN KEY (ma_nguoi_dung) REFERENCES dbo.NguoiDung (ma_nguoi_dung)
);
GO

--15 Mã khách hàng

IF OBJECT_ID(N'dbo.KhachHang', N'U') IS NULL
CREATE TABLE dbo.KhachHang (
    ma_khach_hang  INT IDENTITY(1,1) NOT NULL,
    ma_code        VARCHAR(12)       NOT NULL,   -- mã khách hàng, ví dụ KH-7K3P9QXM
    so_dien_thoai  VARCHAR(15)       NOT NULL,
    ten            NVARCHAR(100)     NULL,
    email          VARCHAR(254)      NULL,       -- email đăng ký: mã chỉ được gửi tới email này
    ngay_tao       DATETIME2(0)      NOT NULL CONSTRAINT DF_KhachHang_NgayTao DEFAULT SYSDATETIME(),
    CONSTRAINT PK_KhachHang PRIMARY KEY CLUSTERED (ma_khach_hang),
    CONSTRAINT UQ_KhachHang_MaCode UNIQUE (ma_code),
    CONSTRAINT UQ_KhachHang_Sdt UNIQUE (so_dien_thoai),
    CONSTRAINT CK_KhachHang_Sdt CHECK (so_dien_thoai NOT LIKE '%[^0-9]%' AND LEN(so_dien_thoai) BETWEEN 9 AND 11),
    CONSTRAINT CK_KhachHang_Email CHECK (email IS NULL OR email LIKE '_%@_%._%')
);
GO

-- Mỗi đơn trỏ về khách của nó (khách vãng lai không có SĐT thì để trống)
IF COL_LENGTH(N'dbo.DonDatSan', N'ma_khach_hang') IS NULL
    ALTER TABLE dbo.DonDatSan ADD ma_khach_hang INT NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_DonDatSan_KhachHang')
    ALTER TABLE dbo.DonDatSan ADD CONSTRAINT FK_DonDatSan_KhachHang
        FOREIGN KEY (ma_khach_hang) REFERENCES dbo.KhachHang (ma_khach_hang);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Don_KhachHang' AND object_id = OBJECT_ID(N'dbo.DonDatSan'))
    CREATE NONCLUSTERED INDEX IX_Don_KhachHang ON dbo.DonDatSan (ma_khach_hang) WHERE ma_khach_hang IS NOT NULL;
GO

-- Tạo khách cho các đơn đã có (mã tạm KH- + 8 ký tự từ NEWID), rồi gắn vào đơn cũ
INSERT INTO dbo.KhachHang (ma_code, so_dien_thoai, ten, email)
SELECT 'KH-' + LEFT(REPLACE(CONVERT(VARCHAR(36), NEWID()), '-', ''), 8), x.sdt_khach, x.ten, x.email
FROM (
    SELECT d.sdt_khach,
           MAX(d.ten_khach) AS ten,
           (SELECT TOP 1 d2.email_khach FROM dbo.DonDatSan d2
            WHERE d2.sdt_khach = d.sdt_khach AND d2.email_khach IS NOT NULL ORDER BY d2.ma_don) AS email
    FROM dbo.DonDatSan d
    WHERE d.sdt_khach IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM dbo.KhachHang k WHERE k.so_dien_thoai = d.sdt_khach)
    GROUP BY d.sdt_khach
) x;
GO
UPDATE d SET d.ma_khach_hang = k.ma_khach_hang
FROM dbo.DonDatSan d
JOIN dbo.KhachHang k ON k.so_dien_thoai = d.sdt_khach
WHERE d.ma_khach_hang IS NULL;
GO


/* ============================================================================
   PHẦN B - INDEX
   ============================================================================ */

-- CHỐNG ĐẶT TRÙNG (lớp 1): hai dòng còn hiệu lực không được cùng ngày + sân + giờ bắt đầu
CREATE UNIQUE NONCLUSTERED INDEX UX_ChiTiet_ChongTrung
    ON dbo.ChiTietDonDat (ngay_choi, ma_san, gio_bat_dau)
    INCLUDE (gio_ket_thuc, ma_don)
    WHERE con_hieu_luc = 1;

CREATE NONCLUSTERED INDEX IX_ChiTiet_MaDon ON dbo.ChiTietDonDat (ma_don);
CREATE NONCLUSTERED INDEX IX_DichVu_MaDon ON dbo.DichVuDonDat (ma_don);
CREATE NONCLUSTERED INDEX IX_BangGia_Loai ON dbo.BangGiaSan (ma_loai);

CREATE NONCLUSTERED INDEX IX_Don_Sdt ON dbo.DonDatSan (sdt_khach) WHERE sdt_khach IS NOT NULL;
CREATE NONCLUSTERED INDEX IX_Don_Email ON dbo.DonDatSan (email_khach) WHERE email_khach IS NOT NULL;
CREATE NONCLUSTERED INDEX IX_Don_HoldingHetHan ON dbo.DonDatSan (het_han_giu_cho) WHERE trang_thai_don = 'HOLDING';

CREATE NONCLUSTERED INDEX IX_ThanhToan_MaDon ON dbo.ThanhToan (ma_don, trang_thai);
-- Mỗi orderCode PayOS và mỗi mã giao dịch ngân hàng chỉ được ghi một lần (chống webhook trùng)
CREATE UNIQUE NONCLUSTERED INDEX UX_ThanhToan_OrderCode ON dbo.ThanhToan (ma_don_payos) WHERE ma_don_payos IS NOT NULL;
CREATE UNIQUE NONCLUSTERED INDEX UX_ThanhToan_MaGiaoDich ON dbo.ThanhToan (ma_giao_dich) WHERE ma_giao_dich IS NOT NULL;

CREATE NONCLUSTERED INDEX IX_HoanTien_MaDon ON dbo.HoanTien (ma_don);
CREATE NONCLUSTERED INDEX IX_ThongBao_CanGui ON dbo.ThongBao (trang_thai) WHERE trang_thai IN ('PENDING', 'FAILED');
CREATE NONCLUSTERED INDEX IX_NhatKy_Ngay ON dbo.NhatKyThaoTac (ngay DESC);
GO

/* ============================================================================
   PHẦN C - SEQUENCE: số đơn MNyyMMdd-00000 và số hóa đơn HDyyMMdd-00000
   ============================================================================ */
CREATE SEQUENCE dbo.sq_SoDon AS BIGINT START WITH 1000 INCREMENT BY 1;
CREATE SEQUENCE dbo.sq_HoaDon AS BIGINT START WITH 1000 INCREMENT BY 1;
GO

/* ============================================================================
   PHẦN D - TRIGGER CHỐNG ĐẶT TRÙNG (lớp 2, chốt chặn cuối cùng)
   Mỗi khi thêm / sửa ChiTietDonDat, kiểm tra có dòng nào cùng sân, cùng ngày,
   còn hiệu lực mà khoảng giờ CHỒNG lên không. Hai khoảng [a1,a2) và [b1,b2) chồng nhau
   khi:  a1 < b2  VÀ  a2 > b1.
   WITH (UPDLOCK, HOLDLOCK) khóa vùng dữ liệu để hai người đặt cùng lúc không lọt qua nhau.
   ============================================================================ */
CREATE TRIGGER dbo.trg_ChiTiet_ChongTrung
ON dbo.ChiTietDonDat
AFTER INSERT, UPDATE
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT (UPDATE(ma_san) OR UPDATE(ngay_choi) OR UPDATE(gio_bat_dau) OR UPDATE(gio_ket_thuc) OR UPDATE(con_hieu_luc))
        RETURN;

    IF EXISTS (
        SELECT 1
        FROM inserted AS moi
        JOIN dbo.ChiTietDonDat AS cu WITH (UPDLOCK, HOLDLOCK)
            ON  cu.ngay_choi    = moi.ngay_choi
            AND cu.ma_san       = moi.ma_san
            AND cu.con_hieu_luc = 1
            AND cu.ma_chi_tiet <> moi.ma_chi_tiet
            AND moi.gio_bat_dau  < cu.gio_ket_thuc
            AND moi.gio_ket_thuc > cu.gio_bat_dau
        WHERE moi.con_hieu_luc = 1
    )
    BEGIN
        ROLLBACK TRANSACTION;
        THROW 50001, N'Sân đã được đặt trong khung giờ này. Vui lòng chọn khung giờ khác.', 1;
    END
END;
GO

/* ============================================================================
   PHẦN E - HÀM VÀ THỦ TỤC
   ============================================================================ */

/* fn_GiaGio: giá thuê 1 GIỜ của sân @ma_san tại thời điểm @gio (đầu khung 30 phút).
   Tra bảng giá theo LOẠI của sân. Trả NULL nếu không có bảng giá nào phủ giờ đó.
   Giá của khung 30 phút = fn_GiaGio / 2. */
CREATE FUNCTION dbo.fn_GiaGio (@ma_san INT, @gio TIME(0))
RETURNS DECIMAL(12,0)
AS
BEGIN
    DECLARE @gia DECIMAL(12,0);

    SELECT TOP (1) @gia = b.gia_moi_gio
    FROM dbo.BangGiaSan AS b
    JOIN dbo.SanDau AS s ON s.ma_loai = b.ma_loai
    WHERE s.ma_san = @ma_san
      AND @gio >= b.gio_bat_dau
      AND @gio <  b.gio_ket_thuc;

    RETURN @gia;
END;
GO

/* sp_HetHanGiuCho: nhả sân cho các đơn HOLDING đã quá hạn giữ chỗ.
   Backend gọi mỗi phút. Trả về danh sách mã đơn vừa hết hạn. */
CREATE PROCEDURE dbo.sp_HetHanGiuCho
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @het TABLE (ma_don INT PRIMARY KEY);

    BEGIN TRY
        BEGIN TRANSACTION;

        UPDATE dbo.DonDatSan
        SET    trang_thai_don = 'EXPIRED'
        OUTPUT inserted.ma_don INTO @het (ma_don)
        WHERE  trang_thai_don = 'HOLDING'
          AND  het_han_giu_cho < SYSDATETIME();

        UPDATE ct
        SET    ct.con_hieu_luc = 0
        FROM   dbo.ChiTietDonDat AS ct
        JOIN   @het AS h ON h.ma_don = ct.ma_don
        WHERE  ct.con_hieu_luc = 1;

        INSERT INTO dbo.ThongBao (ma_don, loai_su_kien)
        SELECT ma_don, 'HET_HAN' FROM @het;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH;

    SELECT ma_don FROM @het;
END;
GO

/* ============================================================================
   PHẦN F - VIEW
   ============================================================================ */

/* Các khung giờ đang bị giữ / đã đặt (bỏ qua giữ chỗ đã quá hạn chưa được quét). Dùng cho lưới sân. */
CREATE VIEW dbo.vw_LichDatSan
AS
SELECT ct.ma_chi_tiet, ct.ma_san, ct.ngay_choi, ct.gio_bat_dau, ct.gio_ket_thuc,
       d.ma_don, d.so_don, d.trang_thai_don, d.trang_thai_thanh_toan, d.ten_khach, d.sdt_khach
FROM   dbo.ChiTietDonDat AS ct
JOIN   dbo.DonDatSan AS d ON d.ma_don = ct.ma_don
WHERE  ct.con_hieu_luc = 1
  AND  NOT (d.trang_thai_don = 'HOLDING' AND d.het_han_giu_cho < SYSDATETIME());
GO

/* Trạng thái từng sân NGAY LÚC NÀY: FREE / BOOKED / PLAYING / INACTIVE (cho sơ đồ sân của nhân viên) */
CREATE VIEW dbo.vw_TrangThaiSanHienTai
AS
SELECT s.ma_san, s.so_hieu_san, s.ten_san, l.ten_loai, l.mon, l.hang,
       CASE WHEN s.trang_thai = 'INACTIVE'          THEN 'INACTIVE'
            WHEN dang.trang_thai_don = 'CHECKED_IN' THEN 'PLAYING'
            WHEN dang.ma_don IS NOT NULL            THEN 'BOOKED'
            ELSE 'FREE' END AS trang_thai_hien_tai,
       dang.ma_don   AS ma_don_hien_tai,
       dang.so_don   AS so_don_hien_tai
FROM   dbo.SanDau AS s
JOIN   dbo.LoaiSan AS l ON l.ma_loai = s.ma_loai
OUTER APPLY (
    SELECT TOP (1) v.ma_don, v.so_don, v.trang_thai_don
    FROM   dbo.vw_LichDatSan AS v
    WHERE  v.ma_san = s.ma_san
      AND  v.ngay_choi    = CAST(CAST(SYSDATETIMEOFFSET() AT TIME ZONE 'SE Asia Standard Time' AS DATETIME2(0)) AS DATE)
      AND  v.gio_bat_dau <= CAST(CAST(SYSDATETIMEOFFSET() AT TIME ZONE 'SE Asia Standard Time' AS DATETIME2(0)) AS TIME(0))
      AND  v.gio_ket_thuc > CAST(CAST(SYSDATETIMEOFFSET() AT TIME ZONE 'SE Asia Standard Time' AS DATETIME2(0)) AS TIME(0))
      AND  v.trang_thai_don <> 'COMPLETED'
) AS dang;
GO

/* Danh sách đơn kèm số tiền đã thu và còn lại (dùng cho tra cứu và màn hình đơn đặt).
   da_thanh_toan = tổng thu thành công - tổng hoàn tiền đã xong. */
CREATE VIEW dbo.vw_DonDatTongHop
AS
SELECT d.ma_don, d.so_don, d.kenh_dat, d.loai_don, d.ten_khach, d.sdt_khach, d.email_khach,
       d.trang_thai_don, d.trang_thai_thanh_toan, d.tong_tien, d.tien_coc,
       ISNULL(tt.da_thu, 0) - ISNULL(hm.da_hoan, 0)               AS da_thanh_toan,
       d.tong_tien - (ISNULL(tt.da_thu, 0) - ISNULL(hm.da_hoan, 0)) AS con_phai_thu,
       sn.bat_dau_som_nhat,
       d.ngay_tao
FROM   dbo.DonDatSan AS d
OUTER APPLY (
    SELECT MIN(DATEADD(SECOND, DATEDIFF(SECOND, CAST('00:00:00' AS TIME(0)), ct.gio_bat_dau),
                       CAST(ct.ngay_choi AS DATETIME2(0)))) AS bat_dau_som_nhat
    FROM   dbo.ChiTietDonDat AS ct
    WHERE  ct.ma_don = d.ma_don
) AS sn
OUTER APPLY (
    SELECT SUM(p.so_tien) AS da_thu
    FROM   dbo.ThanhToan AS p
    WHERE  p.ma_don = d.ma_don AND p.trang_thai = 'SUCCESS'
) AS tt
OUTER APPLY (
    SELECT SUM(h.so_tien) AS da_hoan
    FROM   dbo.HoanTien AS h
    WHERE  h.ma_don = d.ma_don AND h.trang_thai = 'DONE'
) AS hm;
GO

/* Doanh thu theo ngày và phương thức (chỉ tính giao dịch thành công, CHƯA trừ hoàn tiền) */
CREATE VIEW dbo.vw_DoanhThuNgay
AS
SELECT CAST(ngay_thanh_toan AS DATE) AS ngay,
       phuong_thuc,
       COUNT(*)     AS so_giao_dich,
       SUM(so_tien) AS doanh_thu
FROM   dbo.ThanhToan
WHERE  trang_thai = 'SUCCESS'
GROUP BY CAST(ngay_thanh_toan AS DATE), phuong_thuc;
GO

/* Tỷ lệ lấp đầy theo ngày và từng sân (tính các đơn CONFIRMED / CHECKED_IN / COMPLETED).
   Ngày không có đơn nào sẽ không có dòng: backend tự điền 0%. */
CREATE VIEW dbo.vw_TyLeLapDay
AS
SELECT ct.ngay_choi AS ngay, ct.ma_san, s.so_hieu_san,
       SUM(DATEDIFF(MINUTE, ct.gio_bat_dau, ct.gio_ket_thuc)) AS phut_da_dat,
       DATEDIFF(MINUTE, s.gio_mo_cua, s.gio_dong_cua)         AS phut_mo_cua
FROM   dbo.ChiTietDonDat AS ct
JOIN   dbo.DonDatSan AS d ON d.ma_don = ct.ma_don
JOIN   dbo.SanDau AS s ON s.ma_san = ct.ma_san
WHERE  ct.con_hieu_luc = 1
  AND  d.trang_thai_don IN ('CONFIRMED', 'CHECKED_IN', 'COMPLETED')
GROUP BY ct.ngay_choi, ct.ma_san, s.so_hieu_san, s.gio_mo_cua, s.gio_dong_cua;
GO

/* ============================================================================
   PHẦN G - DỮ LIỆU MẪU (thay bằng số sân và giá thật của quán)
   ============================================================================ */
USE QuanLyDatSan;
GO
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
SET ARITHABORT ON;
GO

-- Tài khoản mẫu: mật khẩu cả 3 là 123456 (bcrypt). Hãy đổi mật khẩu sau khi đăng nhập.
-- nv.lan và nv.hung chỉ để chạy thử, nên xóa khi triển khai thật.
INSERT INTO dbo.NguoiDung (ten_dang_nhap, mat_khau_bam, ho_ten, vai_tro) VALUES
('quanly',  '$2b$12$L48gbA5FL7Jzx0CtCaDNA.GoFr/K1R4T114nk/cQW7iL.tCH.YivO', N'Nguyễn Thanh Sơn', 'ADMIN'),
('nv.lan',  '$2b$12$L48gbA5FL7Jzx0CtCaDNA.GoFr/K1R4T114nk/cQW7iL.tCH.YivO', N'Lê Thị Lan',       'STAFF'),
('nv.hung', '$2b$12$L48gbA5FL7Jzx0CtCaDNA.GoFr/K1R4T114nk/cQW7iL.tCH.YivO', N'Võ Quốc Hùng',     'STAFF');

INSERT INTO dbo.LoaiSan (ten_loai, mon, hang) VALUES
(N'Cầu lông thường', 'BADMINTON',  'THUONG'),
(N'Cầu lông VIP',    'BADMINTON',  'VIP'),
(N'Pickleball',      'PICKLEBALL', 'THUONG');

DECLARE @thuong INT = (SELECT ma_loai FROM dbo.LoaiSan WHERE ten_loai = N'Cầu lông thường');
DECLARE @vip    INT = (SELECT ma_loai FROM dbo.LoaiSan WHERE ten_loai = N'Cầu lông VIP');
DECLARE @pk     INT = (SELECT ma_loai FROM dbo.LoaiSan WHERE ten_loai = N'Pickleball');

-- 12 sân: 6 cầu lông thường, 3 cầu lông VIP, 3 pickleball
INSERT INTO dbo.SanDau (so_hieu_san, ten_san, ma_loai) VALUES
('S01', N'Sân 1', @thuong), ('S02', N'Sân 2', @thuong), ('S03', N'Sân 3', @thuong),
('S04', N'Sân 4', @thuong), ('S05', N'Sân 5', @thuong), ('S06', N'Sân 6', @thuong),
('S07', N'Sân 7 VIP', @vip), ('S08', N'Sân 8 VIP', @vip), ('S09', N'Sân 9 VIP', @vip),
('P01', N'Pickleball 1', @pk), ('P02', N'Pickleball 2', @pk), ('P03', N'Pickleball 3', @pk);

-- Bảng giá: 05:00-17:00 giờ thường, 17:00-23:00 giờ cao điểm
INSERT INTO dbo.BangGiaSan (ma_loai, khung_gio, gio_bat_dau, gio_ket_thuc, gia_moi_gio) VALUES
(@thuong, 'OFFPEAK', '05:00', '17:00',  40000), (@thuong, 'PEAK', '17:00', '23:00',  60000),
(@vip,    'OFFPEAK', '05:00', '17:00',  60000), (@vip,    'PEAK', '17:00', '23:00',  90000),
(@pk,     'OFFPEAK', '05:00', '17:00',  80000), (@pk,     'PEAK', '17:00', '23:00', 100000);

INSERT INTO dbo.SanPham (ten_san_pham, loai_san_pham, don_vi_tinh, don_gia, so_luong_ton) VALUES
(N'Thuê vợt cầu lông',     'THUE_DO', N'cây',   20000, 18),
(N'Thuê giày',             'THUE_DO', N'đôi',   15000, 12),
(N'Thuê vợt pickleball',   'THUE_DO', N'cây',   30000, 10),
(N'Nước suối',             'DO_UONG', N'chai',   8000, 88),
(N'Nước tăng lực',         'DO_UONG', N'lon',   15000, 40),
(N'Cầu lông (ống 12 quả)', 'BAN_LE',  N'ống',  190000, 14),
(N'Khăn thể thao',         'BAN_LE',  N'cái',   25000, 20),
(N'Bóng pickleball',       'BAN_LE',  N'quả',   35000, 25);
GO
