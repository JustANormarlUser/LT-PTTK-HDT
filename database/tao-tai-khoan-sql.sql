/* ============================================================================
   TẠO TÀI KHOẢN SQL RIÊNG CHO ỨNG DỤNG (không cần dùng tài khoản sa)

   Dùng khi bạn không có / không muốn dùng mật khẩu sa.
   CÁCH LÀM:
     1. Đã chạy xong file QuanLyDatSan.sql (database QuanLyDatSan đã tồn tại).
     2. Mở file này trong SSMS, kết nối bằng Windows Authentication (cách SSMS đăng nhập mặc định)
        bằng tài khoản Windows đã cài SQL Server, rồi bấm Execute.
     3. Trong file .env của dự án điền:
          DB_USER=mini9_app
          DB_PASSWORD=<đúng mật khẩu đặt ở dòng @MAT_KHAU bên dưới>
     4. Server phải bật chế độ "SQL Server and Windows Authentication mode"
        (SSMS: chuột phải tên server -> Properties -> Security), rồi khởi động lại dịch vụ SQL Server.

   QUYỀN: tài khoản này chỉ có quyền db_owner TRONG database QuanLyDatSan, không có quyền gì
   trên các database khác và không phải quản trị toàn server.
   ============================================================================ */
USE master;
GO

DECLARE @MAT_KHAU NVARCHAR(100) = N'Mini9@2026!DoiNgay';   -- <-- đổi mật khẩu này (và điền giống hệt vào .env)

IF NOT EXISTS (SELECT 1 FROM sys.server_principals WHERE name = N'mini9_app')
BEGIN
    DECLARE @tao NVARCHAR(400) = N'CREATE LOGIN [mini9_app] WITH PASSWORD = N''' + REPLACE(@MAT_KHAU, '''', '''''') + N''', CHECK_POLICY = OFF';
    EXEC (@tao);
    PRINT N'Đã tạo đăng nhập mini9_app';
END
ELSE
    PRINT N'Đăng nhập mini9_app đã tồn tại, giữ nguyên mật khẩu cũ.';
GO

USE QuanLyDatSan;
GO

IF NOT EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'mini9_app')
    CREATE USER [mini9_app] FOR LOGIN [mini9_app];
GO

ALTER ROLE db_owner ADD MEMBER [mini9_app];
GO

PRINT N'Xong. Điền DB_USER=mini9_app và DB_PASSWORD vào file .env rồi chạy: npm run kiem-tra-db';
GO


USE QuanLyDatSan;
ALTER LOGIN mini9_app WITH PASSWORD = '123456', CHECK_POLICY = OFF;
ALTER LOGIN mini9_app ENABLE;