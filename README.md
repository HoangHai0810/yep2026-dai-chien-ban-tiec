# Mosaic Rush — Đoàn Xe Ánh Sáng 🚗🧩

Game sự kiện **nguyên bản** cho YEP 2026 của FPT Retail, thiết kế cho **500–1.000 người chơi cùng lúc** trên điện thoại, không cần cài app.

> Concept lấy cảm hứng từ cơ chế "lái xe — gắp mảnh — trả lời — ghép tranh", nhưng tên gọi, hình ảnh, luật chi tiết, hệ thống phòng ban và màn hình sân khấu đều được sáng tạo riêng cho sự kiện này. Không sao chép tên, asset hay giao diện của bất kỳ game nào khác.

![Màn hình người chơi trên điện thoại](docs/img/gameplay-phone.png)
![Màn hình sân khấu](docs/img/stage.png)

## Cách chơi

1. Quét QR trên màn hình sân khấu → nhập **tên + phòng ban** → chọn màu xe.
2. Mỗi người là **một chiếc xe** trong thành phố đêm. Lái bằng cần lái cảm ứng (điện thoại) hoặc WASD/mũi tên (máy tính).
3. Chạm vào **mảnh sáng** ✨ để nhận câu hỏi thuộc 1 trong 4 nhóm: 🛍 Bán lẻ · 🤝 Đồng đội · 🧩 Logic · 🎉 YEP.
4. Trả lời **đúng** → +1 mảnh, mảnh bay lên **bức tranh chung** hiển thị trên màn hình sân khấu. Trả lời sai → chờ 3 giây mới gắp tiếp.
5. Khi bức tranh hoàn thành: **ai góp nhiều mảnh nhất thắng**, đồng thời trao giải **phòng ban góp nhiều nhất**.

Vì sao tranh tự co giãn? 1.000 người trả lời đúng rất nhanh — tranh cố định 1.000 mảnh sẽ xong trong chưa đầy 1 phút. Nên khi MC bấm bắt đầu, server tự chốt kích thước tranh theo số người đang online: **~10 mảnh/người** (500 người → ~5.000 mảnh, 1.000 người → ~10.000 mảnh), để ván kéo dài **10–14 phút** và ai cũng góp được khoảng 10 mảnh vào bức tranh cuối.

## Chạy thử

```bash
npm install
npm run demo        # server + 14 bot lái quanh cho sống động
# Mở http://localhost:3000          -> màn hình người chơi
# Mở http://localhost:3000/stage.html -> màn hình sân khấu (chiếu LED)
npm run smoke       # test tự động: vào game, lái tới mảnh, trả lời đúng, +1 điểm
```

## Vận hành sự kiện thật

```bash
ADMIN_TOKEN="<chuỗi-bí-mật-dài>" DEMO_BOTS=0 EVENT_LOBBY=1 npm start
```

MC/điều phối dùng các lệnh quản trị (header `x-admin-token`):

| Lệnh | Tác dụng |
|---|---|
| `POST /admin/pause` | Tạm dừng (MC giới thiệu luật) |
| `POST /admin/start` | Bắt đầu (chốt kích thước tranh theo số người online) / tiếp tục |
| `POST /admin/reset` | Ván mới: xoá điểm, tranh trắng lại |
| `GET /admin/export` | Tải CSV kết quả để trao giải |
| `GET /health` | Kiểm tra server sống |

Checklist ngày sự kiện, phương án mạng hội trường và kế hoạch dự phòng: xem [docs/EVENT-OPS.md](docs/EVENT-OPS.md).
Kiến trúc chịu tải 500–1.000 người: xem [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Đổi nội dung cho sự kiện

- **Câu hỏi:** sửa `data/questions.json` (hiện là 24 câu mẫu — cần thay bằng câu hỏi thật về FPT Retail, văn hoá công ty, YEP; đáp án đúng nằm ở trường `answer`, chỉ server biết).
- **Bức tranh:** hiện là hình bình minh vẽ bằng code trong `tileColor()` ở `server.js`. Bản chính thức nên thay bằng ảnh thật của sự kiện (logo/khoảnh khắc tập thể) cắt thành lưới theo kích thước tranh đã chốt — xem mục "Việc còn lại" trong docs/ARCHITECTURE.md.
- **Phòng ban:** sửa danh sách `<select id="dept">` trong `public/index.html` theo cơ cấu thật.

## Cấu trúc repo

```
server.js            Server authoritative (Node + WebSocket, 1 dependency duy nhất: ws)
public/index.html    Màn hình người chơi (canvas, không asset ngoài, tải rất nhẹ)
public/stage.html    Màn hình sân khấu cho LED/MC
data/questions.json  Ngân hàng câu hỏi
tools/smoke.mjs      Test vòng chơi đầy đủ
tools/loadtest.mjs   Mô phỏng 500–1.000 client cùng lúc
docs/                Kiến trúc + vận hành sự kiện
Dockerfile           Đóng gói deploy VPS/cloud
```

## Nguyên tắc chống gian lận

- Server tính toàn bộ: vị trí xe, chạm mảnh, đúng/sai, điểm. Client chỉ gửi hướng lái và lựa chọn đáp án.
- Đáp án đúng không bao giờ gửi xuống client trước khi trả lời; thứ tự đáp án được trộn ở server.
- Mỗi mảnh chỉ một người giữ (reserve) trong lúc trả lời; rớt mạng thì mảnh được thả ra, điểm vẫn giữ để vào lại bằng token.
- Giới hạn tốc độ tin nhắn và tốc độ xe ở server.
