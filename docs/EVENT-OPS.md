# Vận hành sự kiện — Đại Chiến Bàn Tiệc

## Trước sự kiện
- [ ] Chốt số bàn thật và in số bàn rõ trên từng bàn (người chơi nhập số bàn).
- [ ] Server chạy với `EVENT_LOBBY=1`, `ADMIN_TOKEN` bí mật, `DEMO_TABLES=0`.
- [ ] QR vào game dán tại bàn; màn hình LED mở `/stage.html` toàn màn hình.
- [ ] Diễn tập mạng hội trường: Wi-Fi sự kiện/4G với vài trăm máy thật,
      đo độ trễ khi cả hội trường bấm lệnh cùng lúc.
- [ ] Chốt số vòng và độ dài vòng theo kịch bản MC (mặc định 10 vòng × 43 giây
      ≈ 7–8 phút; muốn kịch tính hơn tăng `MAX_ROUNDS` lên 12).
- [ ] Chốt cơ cấu giải: quốc gia thắng, á quân, Tướng giỏi nhất.

## Trong sự kiện
- MC giới thiệu luật 30 giây: mỗi bàn một quốc gia, mỗi vòng mỗi người một
  nhiệm vụ, không xúc xắc, hạ thủ đô là xóa sổ.
- Khai chiến: `POST /admin/start` (header `x-admin-token`).
- Tạm dừng khi MC cần nói: `POST /admin/pause` rồi `POST /admin/start` để tiếp tục
  (lưu ý start đặt lại vòng 1 — chỉ dùng pause khi thật cần, hoặc chờ hết vòng).
- Kết thúc sớm: `POST /admin/finish`. Chơi lại ván mới: `POST /admin/reset`.

## Sau sự kiện
- Export CSV ngay: `GET /admin/export` (xếp hạng quốc gia + điểm từng người).
- Trao giải theo CSV và màn hình kết thúc trên LED.
