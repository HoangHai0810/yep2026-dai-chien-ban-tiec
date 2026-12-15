# Kiến trúc chịu tải 500–1.000 người chơi cùng lúc

## Vì sao game này nhẹ

Trạng thái mỗi người chỉ là một cơ bắp, trạng thái gồng/thả và điểm số:

| Luồng dữ liệu | Tần suất | Kích thước |
|---|---|---|
| Lệnh nhảy cho mọi người | mỗi 2–4 giây | ~200 byte |
| Điểm + hạng cá nhân, tóm tắt nhẹ | 1Hz | ~250 byte |
| Tư thế người khổng lồ (6 hệ số cơ bắp) | 10Hz | chỉ gửi cho màn hình sân khấu |

Mỗi điện thoại nhận dưới **1 KB/giây**. Một tiến trình Node duy nhất xử lý 1.000 cơ bắp rất nhẹ; server chấm phản xạ và thời gian gồng theo nhịp 200ms nên không sửa điểm từ client được.

## Nút thắt thật: mạng hội trường

1. **Wi-Fi hội trường:** 1.000 thiết bị cùng một Access Point là thảm hoạ kinh điển. Cần đủ AP (kinh nghiệm: 1 AP tốt chịu ~100–150 thiết bị hoạt động) hoặc để mọi người dùng 4G/5G với server cloud.
2. **Độ trễ lệnh nhảy:** lệnh được gửi kèm mốc thời gian server; điện thoại tự bù lệch đồng hồ khi vẽ thanh đếm nhịp. Chấm điểm dựa trên thời điểm server nhận thao tác gồng, nên mạng chậm thiệt thòi nhẹ — diễn tập tại hội trường để kiểm chứng.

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

Tiêu chí đạt: `joined >= 99%`, ping p95 dưới ~150ms trong mạng nội bộ, điểm tối đa tăng đều theo lệnh, băng thông/client thấp. Load test cùng máy chỉ cho số tham khảo, không thay diễn tập mạng thật.

## Chống gian lận & độ bền

- Server giữ cơ bắp, điểm, chuỗi đúng; client chỉ gửi gồng/thả.
- Bấm nham cơ khác hoặc gồng lúc "ĐỨNG YÊN" bị trừ điểm và đứt chuỗi ngay trên server.
- Giới hạn tốc độ tin nhắn mỗi người chơi.
- Rớt mạng vào lại bằng token, giữ nguyên cơ bắp và điểm.
- Điểm nằm trong RAM; export CSV ngay khi màn nhảy kết thúc.
