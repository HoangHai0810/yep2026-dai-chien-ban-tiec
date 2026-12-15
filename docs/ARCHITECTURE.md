# Kiến trúc chịu tải 500–1.000 người chơi cùng lúc

## Bài toán thật

1.000 người trong một hội trường cùng mở điện thoại. Ba nút thắt, theo thứ tự nguy hiểm:

1. **Mạng hội trường** (Wi-Fi sự kiện thường sập trước server): 1.000 thiết bị cùng một AP là thảm hoạ kinh điển.
2. **Băng thông broadcast**: nếu gửi vị trí của cả 1.000 xe cho từng người ở 10Hz, mỗi client nhận ~1.000 xe × ~60 byte × 10 = **600 KB/giây** — điện thoại và Wi-Fi đều chết.
3. **CPU server**: vòng lặp game 20Hz với 1.000 người là nhẹ, miễn là không làm việc O(n²) mỗi tick.

## Cách bản MVP này giải quyết

| Vấn đề | Giải pháp đã code |
|---|---|
| Broadcast | **Interest management**: snapshot 10Hz chỉ chứa xe + mảnh trong bán kính 780px quanh người chơi, đóng gói dạng mảng số gọn (tên/màu xe chỉ gửi một lần khi xe bước vào tầm nhìn), tra cứu bằng lưới không gian thay vì quét toàn bộ. Ở mật độ 1.000 người trên bản đồ 2400×1600, mỗi snapshot chỉ còn vài chục xe. |
| Bảng xếp hạng/tranh | Gửi **tóm tắt 1Hz** (top 10, phòng ban, mảnh vừa gắn dạng delta), không gửi toàn bộ trạng thái. |
| Tải trang | Client là 1 file HTML, không font/ảnh/thư viện ngoài → vài chục KB, mở được cả khi mạng yếu. |
| Rớt mạng | Token vào lại giữ nguyên điểm; mảnh đang giữ được thả ra cho người khác. |
| Gian lận | Server authoritative; đáp án không xuống client; giới hạn tốc độ xe + tin nhắn. |
| Tranh nhau mảnh | Số mảnh tự do tự co giãn theo số người online (tối đa 220), mỗi mảnh chỉ 1 người reserve. |

Ước lượng băng thông mỗi client: snapshot vài chục xe + mảnh dạng mảng số ≈ 1–2 KB × 10Hz ≈ **10–20 KB/giây/người** → 1.000 người ≈ 10–20 MB/giây phía server. Đây là con số phải kiểm chứng bằng load test thật (xem dưới), không phải lời hứa.

## Kiểm chứng bằng load test

```bash
# Terminal 1: server (máy A)
ADMIN_TOKEN=... npm start
# Terminal 2: mô phỏng (máy B, khác máy với server)
CLIENTS=1000 DURATION_SEC=120 BASE=ws://<ip-server>:3000 npm run loadtest
```

Tiêu chí đạt trước ngày sự kiện: `joined >= 99%`, ping p95 dưới ~150ms trong mạng nội bộ, snapshot/client/giây ổn định ~10, server CPU dưới 70%.

> Lưu ý: load test cùng máy với server sẽ cho số liệu sai (client ăn CPU của server). Phải chạy từ máy khác, lý tưởng là từ một VPS/máy trong cùng mạng hội trường khi diễn tập.

## Phương án triển khai ngày sự kiện (chọn 1)

**A. Server đặt tại hội trường (khuyến nghị cho YEP nội bộ)**
Một laptop/mini-PC mạnh chạy Docker trong mạng LAN hội trường, người chơi vào qua Wi-Fi sự kiện. Độ trễ thấp nhất, không phụ thuộc internet. Điều kiện: đội IT hội trường cấp đủ Access Point (kinh nghiệm: 1 AP tốt chịu ~100–150 thiết bị hoạt động; 1.000 người cần nhiều AP + controller) và cho phép thiết bị truy cập IP nội bộ của máy chủ game.

**B. Cloud Singapore (VPS 4 vCPU / 8GB trở lên)**
Deploy bằng `Dockerfile` sẵn có. Người chơi dùng 4G/5G của chính họ — né được nút thắt Wi-Fi hội trường, nhưng phụ thuộc sóng di động trong khán phòng. Nên có tên miền + HTTPS (reverse proxy Caddy/Nginx) để QR trông chuyên nghiệp.

**C. Kết hợp (an toàn nhất)**
Cloud làm chính, máy tại hội trường làm dự phòng đã đồng bộ sẵn; MC có sẵn QR dự phòng. Chi phí cloud cho 1 buổi tối là nhỏ so với rủi ro tiết mục đứng hình trước 1.000 người.

Không dùng hosting free-tier ngủ đông (cold start) cho sự kiện trực tiếp.

## Khi nào cần nâng cấp kiến trúc

Bản hiện tại là **một tiến trình Node duy nhất** — đủ cho một ván 1.000 người nếu load test đạt, và đơn giản = ít thứ hỏng giữa sự kiện. Chỉ nâng cấp khi có bằng chứng từ load test:

- **Chia khu (district sharding):** chia bản đồ thành 10–20 khu, mỗi khu một tiến trình, tranh + xếp hạng đồng bộ qua Redis pub/sub. Cần khi CPU một tiến trình không đủ.
- **Lưu kết quả bền:** hiện điểm nằm trong RAM, export CSV sau ván. Nếu cần chống mất điện giữa ván, ghi snapshot điểm xuống SQLite/Postgres mỗi 5 giây.
- **Ảnh tranh thật:** thay `tileColor()` bằng ảnh sự kiện cắt lưới theo kích thước tranh đã chốt (mỗi ô một màu trung bình, hoặc mỗi ô một mảnh ảnh thật hiển thị trên stage).

## Nhịp độ ván chơi (pacing)

1.000 người cùng trả lời đúng tạo ra khoảng 15–25 mảnh/giây, nên tranh cố định 1.000 mảnh sẽ xong trong chưa đầy 1 phút. Giải pháp đã code: tranh tự co giãn ~10 mảnh/người khi MC bấm bắt đầu (500 người → ~5.000 mảnh; 1.000 người → ~10.000 mảnh), nhắm ván 10–14 phút. Chạy sự kiện với `EVENT_LOBBY=1` để mọi người vào phòng chờ trước, MC bắt đầu mới chốt kích thước tranh.

## Việc còn lại trước YEP (theo thứ tự)

1. Thay 24 câu hỏi mẫu bằng ngân hàng câu hỏi thật (mục tiêu 80–150 câu để 1.000 người không lặp câu quá nhiều), duyệt đáp án.
2. Chốt bức tranh cuối (ảnh/logo sự kiện) + cắt lưới.
3. Danh sách phòng ban thật + cách xác thực người chơi nếu cần chống chơi hộ (mã nhân viên / QR riêng từng người).
4. Load test 1.000 client từ máy khác + diễn tập tại hội trường (mạng thật là biến số lớn nhất).
5. Chốt phương án A/B/C ở trên + QR + kịch bản MC (pause/start/reset/export).
6. Giải thưởng: cá nhân top 1–3 + phòng ban; quy tắc hoà điểm (hiện tại: hoà điểm thì ai vào trước xếp trên — nên chốt lại với ban tổ chức).
