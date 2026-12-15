# Kiến trúc chịu tải 500–1.000 người chơi cùng lúc

## Vì sao game này nhẹ

Trạng thái mỗi người chỉ là 4 thẻ hàng, 1 combo bí mật và điểm số. Không có vị trí, không có snapshot liên tục:

| Luồng dữ liệu | Tần suất | Kích thước |
|---|---|---|
| Lời mời đổi đồ / kết quả (chỉ 2 người liên quan) | theo giao dịch | ~300 byte |
| Tóm tắt nhẹ cho điện thoại (đồng hồ + hệ số giá) | 1Hz | ~0,2 KB |
| Bảng giá + xếp hạng đầy đủ | 1Hz | chỉ gửi cho màn hình sân khấu |
| Sự kiện thị trường / khách vàng | vài lần mỗi ván | ~200 byte |

Load test 1.000 client cùng máy (đổi đồ liên tục, nhanh hơn người thật nhiều lần) đo được **~1,3 KB/giây mỗi điện thoại**, ping p95 ~1ms cùng máy. Một tiến trình Node duy nhất xử lý 1.000 gian hàng rất nhẹ; giao dịch là thao tác nguyên tử trên server nên không nhân bản thẻ được.

## Nút thắt thật: mạng + không gian hội trường

1. **Wi-Fi hội trường:** 1.000 thiết bị cùng một Access Point là thảm hoạ kinh điển. Cần đủ AP (kinh nghiệm: 1 AP tốt chịu ~100–150 thiết bị hoạt động) hoặc để mọi người dùng 4G/5G với server cloud.
2. **Không gian di chuyển:** game cần mọi người đứng dậy đi đổi đồ. Hội trường ghế cố định chật thì đổi đồ với người xung quanh vẫn chơi được, nhưng ban tổ chức nên chừa lối đi và MC khuyến khích di chuyển.

## Phương án triển khai (chọn 1)

**A. Server tại hội trường** — laptop/mini-PC chạy Docker trong LAN, độ trễ thấp nhất, cần IT hội trường cấp AP + quyền truy cập IP nội bộ.
**B. Cloud Singapore (VPS 2 vCPU / 4GB là đủ)** — deploy bằng `Dockerfile`, người chơi dùng 4G/5G, nên có tên miền + HTTPS cho QR.
**C. Kết hợp** — cloud làm chính, máy tại hội trường dự phòng, MC có QR dự phòng.

Không dùng hosting free-tier ngủ đông cho sự kiện trực tiếp.

## Kiểm chứng bằng load test

```bash
ADMIN_TOKEN=... EVENT_LOBBY=1 npm start                 # máy A
CLIENTS=1000 DURATION_SEC=120 ADMIN_TOKEN=... \
  BASE=ws://<ip-server>:3000 npm run loadtest           # máy B
```

Tiêu chí đạt: `joined >= 99%`, ping p95 dưới ~150ms trong mạng nội bộ, giao dịch hoàn thành đều, băng thông/client thấp. Load test cùng máy chỉ cho số tham khảo, không thay diễn tập mạng thật.

## Chống gian lận & độ bền

- Server giữ thẻ/combo/điểm; đổi đồ cần cả hai xác nhận, kiểm tra thẻ còn đúng chủ trước khi hoán đổi.
- Mã gian hàng 4 số chỉ để tìm nhau trong hội trường; biết mã không lấy được đồ nếu chủ gian hàng không đồng ý.
- Giới hạn tốc độ tin nhắn; lời mời hết hạn sau 30 giây.
- Rớt mạng vào lại bằng token, giữ nguyên gian hàng, combo và điểm.
- Điểm nằm trong RAM; export CSV ngay khi tan chợ.
