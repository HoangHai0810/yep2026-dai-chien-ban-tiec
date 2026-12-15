# Chợ Phiên Không Tiền 🏮🛍

Game sự kiện **nguyên bản** cho YEP 2026 của FPT Retail, cho **500–1.000 người chơi cùng lúc**.

Điểm khác biệt: **game không nằm trên màn hình điện thoại, game nằm trong hội trường.** Mỗi người nhận 4 thẻ hàng và một danh sách mua sắm bí mật (combo 3 món). Muốn đủ combo thì phải đứng dậy, đi tìm người thật đang giữ món mình cần, mặc cả bằng miệng và chốt đổi đồ bằng mã gian hàng 4 số trên điện thoại của nhau. Điện thoại chỉ là gian hàng — phiên chợ thật diễn ra giữa người với người.

![Gian hàng trên điện thoại](docs/img/gameplay-phone.png)
![Bảng giá sân khấu](docs/img/stage.png)

## Cách chơi (phiên chợ 10 phút)

1. Quét QR, nhập tên + phòng ban → nhận **mã gian hàng 4 số**, 4 thẻ hàng và 1 combo bí mật.
2. Thiếu món nào thì đi hỏi quanh hội trường: *"Ai có tai nghe không? Đổi tủ lạnh mini lấy tai nghe nè!"*
3. Gặp người ưng ý: nhập mã gian hàng của họ, xem hàng, chọn món mình đưa + món mình muốn nhận, gửi lời mời. Bạn kia bấm đồng ý trên điện thoại của họ là chốt.
4. Đủ 3 món của combo → **chốt đơn** nhận điểm (giá trị combo × 1,6), nhận combo bí mật mới và đi chợ tiếp.
5. Hết phiên chợ: **tay buôn nhiều điểm nhất thắng**, kèm giải phòng ban buôn bán giỏi nhất.

## Gia vị làm phiên chợ sôi động

- **📈 Thị trường sống:** bảng giá trên LED nhảy theo giao dịch thật. Cứ khoảng 1 phút một ngành hàng (Công nghệ / Điện máy / Gia dụng / Làm đẹp) **nóng lên**, combo chứa hàng ngành đó thưởng ×1,5 trong 60 giây — cả chợ đổi hướng săn hàng.
- **🌟 Khách vàng bí ẩn:** thỉnh thoảng một người chơi ngẫu nhiên trở thành khách vàng trong 60 giây. Sân khấu chỉ tiết lộ họ thuộc phòng ban nào; ai đổi đồ với họ, cả hai được +25 điểm. Cả hội trường đổ xô đi tìm.
- **🎯 Combo bí mật:** không ai biết bạn đang săn món gì, nên mặc cả mới vui — món rác với người này là kho báu với người kia.
- **Không ai bị loại, không ai phải chờ:** ai cũng có hàng để đổi từ giây đầu tiên.

## Chạy thử

```bash
npm install
npm run demo        # server + 80 bot đi chợ, mặc cả và chốt combo
# Mở http://localhost:3000            -> gian hàng người chơi
# Mở http://localhost:3000/stage.html  -> bảng giá sân khấu (chiếu LED)
npm run smoke       # test tự động: 2 người đổi đồ, thẻ đổi chủ thật
```

## Vận hành sự kiện thật

```bash
ADMIN_TOKEN="<chuỗi-bí-mật-dài>" DEMO_BOTS=0 EVENT_LOBBY=1 npm start
```

| Lệnh MC/điều phối (header `x-admin-token`) | Tác dụng |
|---|---|
| `POST /admin/start` | Mở phiên chợ |
| `POST /admin/pause` | Tạm dừng |
| `POST /admin/finish` | Tan chợ sớm, hiện tay buôn giỏi nhất |
| `POST /admin/reset` | Phiên chợ mới |
| `GET /admin/export` | Tải CSV kết quả trao giải |
| `GET /health` | Kiểm tra server sống |

Checklist ngày sự kiện: [docs/EVENT-OPS.md](docs/EVENT-OPS.md) · Kiến trúc chịu tải: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

## Vì sao hợp 500–1.000 người

- **Càng đông càng vui:** 1.000 người là 1.000 gian hàng, món nào cũng có người giữ — phiên chợ tự cân bằng, không cần ghép trận hay xếp hàng chờ.
- **Băng thông cực nhẹ:** chỉ có lời mời đổi đồ và tóm tắt thị trường nhẹ 1 lần/giây; load test 1.000 client đổi đồ liên tục đo được khoảng 1,3 KB/giây mỗi điện thoại.
- **Chống gian lận:** server giữ thẻ, combo và điểm; đổi đồ phải cả hai cùng xác nhận, thẻ đổi chủ nguyên tử nên không nhân bản được. Rớt mạng vào lại giữ nguyên gian hàng và điểm.
- **Đúng chất YEP bán lẻ:** mặc cả, săn hàng, chốt đơn, khách vàng — và quan trọng nhất là mọi người phải nói chuyện với nhau, kể cả người chưa quen.

## Cấu trúc repo

```
server.js            Server authoritative (Node + WebSocket, 1 dependency: ws)
public/index.html    Gian hàng người chơi (thẻ hàng, combo, đổi đồ bằng mã)
public/stage.html    Bảng giá sân khấu: thị trường, thương vụ, xếp hạng
tools/smoke.mjs      Test đổi đồ 2 người
tools/loadtest.mjs   Mô phỏng 500–1.000 client đi chợ cùng lúc
docs/                Kiến trúc + vận hành sự kiện
Dockerfile           Đóng gói deploy VPS/cloud
```

## Việc còn lại trước YEP

1. Danh sách phòng ban thật (sửa `<select id="dept">` trong `public/index.html`).
2. Chốt danh mục hàng hoá/combo theo ngành hàng thật của FPT Retail nếu muốn (sửa `ITEMS`/`COMBOS` trong `server.js`).
3. Chốt độ dài phiên chợ và cơ cấu giải; cân nhắc không gian hội trường cho mọi người di chuyển đổi đồ.
4. Load test 1.000 client từ máy khác + diễn tập mạng tại hội trường, chốt phương án server/QR/kịch bản MC.
