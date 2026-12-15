# Một Nghìn Ngọn Lửa 🔥🦅

Game sự kiện **nguyên bản** cho YEP 2026 của FPT Retail, thiết kế cho **500–1.000 người chơi cùng lúc** trên điện thoại, không cần cài app.

Mỗi người giữ **một ngọn lửa** trên điện thoại của mình. Trên màn hình sân khấu, ngọn lửa của tất cả mọi người xếp thành hình **phượng hoàng lửa đang bay lên** — lửa của từng người càng sáng, phượng hoàng càng rực rỡ. Không ai đứng ngoài: chính bạn là một chấm sáng trong bức tranh sống đó.

![Màn hình người chơi](docs/img/gameplay-phone.png)
![Màn hình sân khấu](docs/img/stage.png)

## Cách chơi (ván 8 phút, 4 giai đoạn)

| Giai đoạn | Diễn biến |
|---|---|
| 🔥 Nhóm lửa | Lửa tắt dần chậm, làm quen nhịp quạt lửa |
| 🌬 Gió nổi lên | Gió thổi từng đợt — không che gió là lửa tụt nhanh |
| ✨ Mưa tia lửa | Tia lửa rơi xuống màn hình, chạm kịp để hứng |
| 🦅 Phượng hoàng trỗi dậy | Lửa tắt nhanh nhất nhưng **điểm ×2** — đoạn về đích |

Bốn thao tác duy nhất, học trong 10 giây:

1. **🔥 Quạt lửa** — kim quét qua thanh nhịp, bấm đúng **vùng vàng** để lửa bùng lên (+3 điểm nếu hoàn hảo). Bấm bừa lệch nhịp thì lửa còn yếu đi.
2. **🛡 Che gió** — giữ nút khi có gió thổi. Che hoài khi không gió thì lửa ngợp, tắt dần.
3. **✨ Hứng tia lửa** — tia lửa xuất hiện ngẫu nhiên trên màn hình, chạm trong 2,6 giây được +5 điểm và lửa mạnh lên.
4. **💞 Truyền lửa** — khi lửa của bạn đủ mạnh, truyền cho đồng đội cùng phòng ban sắp tắt nhất (+8 điểm). Đây là cách ghi điểm cao nhất, và là khoảnh khắc đẹp nhất của game.

Lửa tắt hẳn không bị loại: quạt đúng vùng vàng để nhóm lại, hoặc chờ đồng đội truyền lửa cứu. **Ai nhiều điểm tia lửa nhất thắng**, kèm giải **phòng ban giữ lửa tốt nhất**.

## Chạy thử

```bash
npm install
npm run demo        # server + 60 bot giữ lửa cho phượng hoàng sống động
# Mở http://localhost:3000            -> màn hình người chơi
# Mở http://localhost:3000/stage.html  -> màn hình sân khấu (chiếu LED)
npm run smoke       # test tự động: vào game, quạt đúng vùng vàng, điểm tăng
```

## Vận hành sự kiện thật

```bash
ADMIN_TOKEN="<chuỗi-bí-mật-dài>" DEMO_BOTS=0 EVENT_LOBBY=1 npm start
```

| Lệnh MC/điều phối (header `x-admin-token`) | Tác dụng |
|---|---|
| `POST /admin/start` | Thắp lửa — bắt đầu ván |
| `POST /admin/pause` | Tạm dừng |
| `POST /admin/finish` | Chốt ván sớm, hiện quán quân |
| `POST /admin/reset` | Ván mới |
| `GET /admin/export` | Tải CSV kết quả trao giải |
| `GET /health` | Kiểm tra server sống |

Checklist ngày sự kiện: [docs/EVENT-OPS.md](docs/EVENT-OPS.md) · Kiến trúc chịu tải: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

## Vì sao game này hợp 500–1.000 người

- **Trạng thái cực nhẹ:** mỗi người chỉ là một độ sáng ngọn lửa. Server gửi cho mỗi điện thoại trạng thái của chính họ 2 lần/giây, cho sân khấu 1 byte/người — tổng băng thông cả hội trường chỉ vài chục KB/giây, nhẹ hơn game di chuyển hàng chục lần. Nút thắt còn lại là Wi-Fi hội trường, không phải game.
- **Ai cũng nhìn thấy mình trong hình lớn:** mỗi người được cấp một vị trí cố định trong đội hình phượng hoàng (~1.400 điểm), vào trước hay sau đều rải đều khắp hình.
- **Không ai bị loại, không ai chờ:** lửa tắt vẫn nhóm lại được; mọi thao tác đều có tác dụng ngay.
- **Chống gian lận:** server chấm nhịp quạt lửa, hứng tia lửa và truyền lửa; client chỉ gửi thao tác. Rớt mạng vào lại giữ nguyên điểm.

## Cấu trúc repo

```
server.js            Server authoritative (Node + WebSocket, 1 dependency: ws)
public/index.html    Màn hình người chơi (ngọn lửa canvas, không asset ngoài)
public/stage.html    Màn hình sân khấu: phượng hoàng lửa + xếp hạng
tools/smoke.mjs      Test vòng chơi
tools/loadtest.mjs   Mô phỏng 500–1.000 client cùng lúc
docs/                Kiến trúc + vận hành sự kiện
Dockerfile           Đóng gói deploy VPS/cloud
```

## Việc còn lại trước YEP

1. Danh sách phòng ban thật (sửa `<select id="dept">` trong `public/index.html`).
2. Chốt độ dài ván và cơ cấu giải (cá nhân top 1–3 + phòng ban; hoà điểm hiện tại ai vào trước xếp trên).
3. Load test 1.000 client từ máy khác + diễn tập mạng tại hội trường.
4. Chốt phương án server tại hội trường hay cloud + QR vào game + kịch bản MC.
5. Tuỳ chọn: đổi đội hình phượng hoàng thành logo/hình tượng của sự kiện (sửa `buildFormation()` trong `server.js`).
