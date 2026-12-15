# Đại Chiến Bàn Tiệc — game YEP 2026 cho 500–1.000 người ngồi tại bàn

Bản thời gian thực, phát triển từ bản AI Studio của Hải Anh
(https://ai.studio/apps/9314d3c2-48ae-49d4-8e68-337847f077eb),
nâng lên quy mô sự kiện thật: mỗi **bàn tiệc là một quốc gia** trên bản đồ
chiến tranh chiếu LED, chơi ngồi yên tại bàn bằng điện thoại.

## Cách chơi

1. Quét QR, nhập tên + **số bàn** (cả bàn cùng số = cùng quốc gia).
2. **Kéo từ thành/tháp của mình sang tháp kề bên** để xuất quân theo tỷ lệ
   25/50/75/100% (nút bên trái). Quân chạy theo đường, đến nơi đánh nhau,
   chiếm được thì tháp đổi màu và chữ "CHIẾM!" bật lên.
3. Mỗi người chọn **một vai** ở hàng thẻ dưới cùng, cả bàn phân bổ lực lượng:
   - Lương thực: +lương/giây. 100 quân tốn 1 lương/giây, hết lương quân hao.
   - Tuyển quân: +lính/giây tại thành chính.
   - Hành quân: quân chạy nhanh hơn và công mạnh hơn.
   - Phòng thủ: tháp/thành thủ chắc hơn, sức chứa quân lớn hơn.
4. Kéo nền để di chuyển bản đồ, nút +/− để phóng to/thu nhỏ, nút nhà về thành.
5. Hạ thủ đô địch thì nước đó bị xóa sổ. **Bàn trụ lại cuối cùng thắng**;
   hết giờ (mặc định 8 phút) xếp hạng theo số tháp + quân còn lại,
   kèm giải Tướng giỏi nhất.

Chiến đấu theo công thức xác định, **không xúc xắc**: sức công = quân ×
(1 + người hành quân × 2,5%); sức thủ = quân đồn trú × địa hình
(đồng bằng 1 · sông 1,1 · rừng 1,15 · núi 1,3) × (1 + người phòng thủ × 3%).
Đánh thắng vẫn mất quân tương ứng sức thủ đã phá.

## Chạy

```bash
npm install
npm run demo        # 36 quốc gia bot tự đánh nhau, vào chơi cùng được
npm start           # sự kiện thật: EVENT_LOBBY=1 chờ MC khai chiến
```

- Người chơi: `http://<host>:3000/` · LED: `http://<host>:3000/stage.html`
- Biến môi trường: `PORT`, `ADMIN_TOKEN`, `MATCH_SEC` (mặc định 480),
  `DEMO_TABLES`, `BOTS_PER_TABLE`, `EVENT_LOBBY=1`.
- Quản trị (header `x-admin-token`): `POST /admin/start`, `POST /admin/finish`,
  `GET /admin/export` (CSV kết quả), `GET /health`.
- Kiểm chứng: `npm run smoke`, `npm run loadtest`
  (CLIENTS=1000 TABLES=100), `node tools/shot.mjs` chụp điện thoại + LED.

Điểm và bản đồ nằm trong RAM: export CSV ngay khi kết thúc trận.
