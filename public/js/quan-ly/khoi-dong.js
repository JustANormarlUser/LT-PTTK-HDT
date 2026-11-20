/* ===========================================================================
   js/quan-ly/khoi-dong.js - KHỞI ĐỘNG TRANG QUẢN LÝ (file này nạp cuối cùng)
   Chỉ vai trò ADMIN được vào. Server cũng kiểm tra quyền ở từng API, không chỉ ở giao diện.
   =========================================================================== */
document.addEventListener('DOMContentLoaded', () => khoiDongTrang({ cacVaiTro: ['ADMIN'], trang: 'thong-ke' }));
