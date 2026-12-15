# Người Khổng Lồ 🤖🕺

Game sự kiện **nguyên bản** cho YEP 2026 của FPT Retail, cho **500–1.000 người chơi cùng lúc, ngồi yên tại bàn tiệc** — không ai phải đứng dậy đi lại trong bữa tiệc.

Cả hội trường cùng điều khiển **một người khổng lồ** trên màn hình LED. Mỗi người là một **cơ bắp** của nó: tay trái, tay phải, chân trái, chân phải, đầu hoặc hông. Sân khấu ra lệnh nhảy từng nhịp, đúng nhóm cơ bắp đó phải gồng thật nhanh, nhóm khác mà bấm nham thì người khổng lồ giật giật. Càng nhiều người đúng nhịp, nó nhảy càng đẹp.

![Điện thoại người chơi](docs/img/gameplay-phone.png)
![Người khổng lồ trên sân khấu](docs/img/stage.png)

## Cách chơi (một màn nhảy 5 phút)

1. Quét QR tại bàn, nhập tên + phòng ban → nhận một cơ bắp của người khổng lồ.
2. LED và điện thoại cùng ra lệnh: *"GIƠ TAY PHẢI!"*, *"LẮC HÔNG!"*, *"GẬT ĐẦU + ĐÁ CHÂN TRÁI!"*…
3. Đúng cơ của mình: **giữ nút GỒNG CƠ** càng nhanh càng tốt và giữ hết nhịp lệnh. Tay còn lại cứ múa theo cho cả bàn cười.
4. Không phải lượt mình: **đừng chạm nút** — bấm nham là cơ sai giật, bị trừ điểm và đứt chuỗi.
5. Thỉnh thoảng có lệnh bẫy **"ĐỨNG YÊN!"** (ai cũng phải thả nút) và **"TẤT CẢ NHẢY!"** (cả hội trường cùng gồng).
6. Hết màn: **cơ bắp phản xạ + giữ nhịp giỏi nhất thắng**, kèm giải phòng ban đồng đều nhất (tính điểm trung bình/người).

Nhịp lệnh tăng dần qua 4 chặng: Khởi động → Vào nhạc → Tăng tốc → Bão cơ bắp (lệnh combo 2 cơ cùng lúc, lệnh bẫy dày hơn). Thanh **Độ Sung** trên LED cho cả hội trường thấy mình đang nhảy đẹp hay đang làm nó giật.

## Vì sao hợp bữa tiệc 500–1.000 người

- **Ngồi yên tại bàn:** không di chuyển, không chen lấn, không loạn tiệc. Náo nhiệt đến từ 1.000 cánh tay múa tại chỗ và người khổng lồ trên LED.
- **Ai cũng có vai từ giây đầu:** không chờ ghép trận, không bị loại, lệnh nào cũng có khoảng 1/6 hội trường phải phản xạ.
- **Băng thông cực nhẹ:** lệnh nhảy vài giây một lần, tóm tắt điểm 1 lần/giây; tư thế người khổng lồ chỉ gửi cho màn hình sân khấu.
- **Chống gian lận:** server chấm phản xạ, thời gian gồng và bấm nham; rớt mạng vào lại giữ nguyên cơ bắp và điểm.
- **Khoảnh khắc để chụp ảnh/quay clip:** lúc "TẤT CẢ NHẢY!" hoặc Độ Sung chạm đỉnh, pháo giấy nổ trên LED và cả hội trường cùng múa.

## Chạy thử

```bash
npm install
npm run demo        # server + 240 bot làm cơ bắp cho người khổng lồ nhảy
# Mở http://localhost:3000            -> điện thoại người chơi
# Mở http://localhost:3000/stage.html  -> người khổng lồ trên LED
npm run smoke       # test tự động: nhận cơ bắp, gồng đúng lệnh, điểm tăng
```

## Vận hành sự kiện thật

```bash
ADMIN_TOKEN="<chuỗi-bí-mật-dài>" DEMO_BOTS=0 EVENT_LOBBY=1 npm start
```

| Lệnh MC/điều phối (header `x-admin-token`) | Tác dụng |
|---|---|
| `POST /admin/start` | Bắt đầu màn nhảy |
| `POST /admin/pause` | Tạm dừng |
| `POST /admin/finish` | Kết thúc sớm, hiện cơ bắp giỏi nhất |
| `POST /admin/reset` | Màn nhảy mới |
| `GET /admin/export` | Tải CSV kết quả trao giải |
| `GET /health` | Kiểm tra server sống |

Checklist ngày sự kiện: [docs/EVENT-OPS.md](docs/EVENT-OPS.md) · Kiến trúc chịu tải: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

## Cấu trúc repo

```
server.js            Server authoritative (Node + WebSocket, 1 dependency: ws)
public/index.html    Điện thoại người chơi (cơ bắp, lệnh nhảy, nút gồng cơ)
public/stage.html    Người khổng lồ nhảy trên LED + xếp hạng
tools/smoke.mjs      Test gồng cơ đúng lệnh
tools/loadtest.mjs   Mô phỏng 500–1.000 client cùng nhảy
docs/                Kiến trúc + vận hành sự kiện
Dockerfile           Đóng gói deploy VPS/cloud
```

## Việc còn lại trước YEP

1. Danh sách phòng ban thật (sửa `<select id="dept">` trong `public/index.html`).
2. Chốt độ dài màn nhảy, cơ cấu giải và nhạc nền MC phát kèm (game cố ý không phát nhạc từ điện thoại).
3. Load test 1.000 client từ máy khác + diễn tập mạng tại hội trường, chốt phương án server/QR/kịch bản MC.
4. Tùy chọn: thay người khổng lồ robot bằng linh vật/logo sự kiện trong `public/stage.html`.
