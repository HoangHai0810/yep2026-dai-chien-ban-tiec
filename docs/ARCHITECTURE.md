# Kiến trúc chịu tải 500–1.000 người chơi cùng lúc

## Vì sao game này nhẹ hơn hẳn game di chuyển

Game di chuyển phải gửi vị trí của hàng trăm thực thể cho từng người chơi nhiều lần mỗi giây. Một Nghìn Ngọn Lửa thì khác: trạng thái của mỗi người chỉ là **một con số độ sáng ngọn lửa (0–100)** và điểm số.

| Luồng dữ liệu | Tần suất | Kích thước |
|---|---|---|
| Server → điện thoại người chơi (trạng thái của chính họ) | 2Hz | ~120 byte |
| Server → điện thoại (sự kiện gió/tia lửa/kết quả quạt) | theo sự kiện | ~80 byte |
| Server → sân khấu (độ sáng 1.000 người, nhị phân) | 2Hz | ~3 KB |
| Server → mọi người (tóm tắt xếp hạng + giai đoạn) | 1Hz | ~700 byte |

Ước lượng mỗi điện thoại nhận khoảng **0,5–1 KB/giây** — cả hội trường 1.000 người chỉ ~1 MB/giây phía server. Một tiến trình Node duy nhất xử lý vòng lặp game 10Hz cho 1.000 người rất nhẹ.

## Nút thắt thật: mạng hội trường

Server không phải vấn đề; **Wi-Fi hội trường** mới là. 1.000 thiết bị cùng một Access Point là thảm hoạ kinh điển. Ba phương án:

**A. Server tại hội trường (khuyến nghị nếu IT hội trường hỗ trợ)**
Một laptop/mini-PC chạy Docker trong LAN, người chơi vào qua Wi-Fi sự kiện. Cần đội IT cấp đủ Access Point (kinh nghiệm: 1 AP tốt chịu ~100–150 thiết bị hoạt động) và cho phép truy cập IP nội bộ của máy chủ game.

**B. Cloud Singapore (VPS 2 vCPU / 4GB là đủ)**
Deploy bằng `Dockerfile` sẵn có, người chơi dùng 4G/5G của chính họ — né nút thắt Wi-Fi, phụ thuộc sóng di động trong khán phòng. Nên có tên miền + HTTPS cho QR.

**C. Kết hợp (an toàn nhất)**
Cloud làm chính, máy tại hội trường dự phòng, MC có sẵn QR dự phòng.

Không dùng hosting free-tier ngủ đông cho sự kiện trực tiếp.

## Kiểm chứng bằng load test

```bash
# Terminal 1: server (máy A)
ADMIN_TOKEN=... EVENT_LOBBY=1 npm start
# Terminal 2: mô phỏng (máy B, khác máy với server)
CLIENTS=1000 DURATION_SEC=120 ADMIN_TOKEN=... BASE=ws://<ip-server>:3000 npm run loadtest
```

Tiêu chí đạt: `joined >= 99%`, ping p95 dưới ~150ms trong mạng nội bộ, băng thông/client thấp như bảng trên. Load test cùng máy với server cho số liệu tham khảo, không thay diễn tập mạng thật.

## Chống gian lận & độ bền

- Server chấm toàn bộ: nhịp quạt lửa theo đồng hồ server, cửa sổ hứng tia lửa, điều kiện truyền lửa, tốc độ tắt lửa.
- Giới hạn tốc độ tin nhắn mỗi người; quạt lửa có hồi chiêu nên bấm spam không có tác dụng.
- Rớt mạng vào lại bằng token, giữ nguyên điểm và vị trí trong đội hình phượng hoàng.
- Điểm nằm trong RAM; export CSV ngay khi ván kết thúc. Nếu cần chống mất điện giữa ván, ghi snapshot điểm xuống SQLite mỗi 5 giây (chưa làm, chỉ thêm khi ban tổ chức yêu cầu).
