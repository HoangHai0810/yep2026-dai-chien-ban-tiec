# Kiến trúc — Đại Chiến Bàn Tiệc

- Server authoritative: bản đồ 16×11 ô (địa hình cố định theo seed), quốc gia
  theo số bàn, tài nguyên quân/lương/vàng/thành/tinh thần, liên minh, tình báo
  trinh sát, điểm cống hiến cá nhân. Client chỉ gửi lệnh nhiệm vụ + mục tiêu.
- Vòng chơi: `lobby → planning (35s) → report (8s) → … → finished`.
  Giao tranh giải quyết đồng thời từ trạng thái đầu vòng, công thức xác định,
  không dùng số ngẫu nhiên trong chiến đấu hay sinh bản đồ.
- Thủ đô đặt rải đều theo seed; bàn vào muộn được cấp ô trống gần vị trí dự kiến.
- Băng thông: tóm tắt nhẹ 1 Hz; trạng thái cá nhân gửi khi vào bàn, khi đổi
  lệnh (gom 1,2 giây cho cả bàn) và khi có chiến báo; bản đồ đầy đủ chỉ gửi
  cho màn hình sân khấu. Đo được ~0,97 KB/giây/client ở 1.000 client cùng máy.
- Bot demo quyết định theo tình hình (thiếu lương thì sản xuất, địch yếu thì
  đánh, địch mạnh thì thủ/liên minh) để sân khấu có chiến tranh khi chưa có
  người thật; sự kiện thật đặt `DEMO_TABLES=0`.
- Rớt mạng vào lại bằng token, giữ nguyên quốc gia và điểm cống hiến.
- Giới hạn: trạng thái trong RAM, chưa lưu bền chống mất điện giữa ván.
