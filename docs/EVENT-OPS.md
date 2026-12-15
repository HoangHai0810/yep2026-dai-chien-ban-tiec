# Vận hành ngày sự kiện — checklist cho MC / điều phối

## Trước giờ G (1 ngày)

- [ ] Load test 1.000 client đạt tiêu chí (docs/ARCHITECTURE.md), chạy từ máy khác với server.
- [ ] Câu hỏi thật đã nạp, đáp án đã duyệt; chơi thử trọn 1 ván bằng điện thoại thật.
- [ ] Bức tranh cuối + danh sách phòng ban thật đã chốt.
- [ ] QR vào game in/chiếu thử, quét bằng cả iPhone lẫn Android, cả Wi-Fi lẫn 4G.
- [ ] Máy chiếu LED mở sẵn `/stage.html`, kiểm tra độ phân giải và chữ đọc được từ cuối hội trường.
- [ ] `ADMIN_TOKEN` đã đặt, chỉ điều phối biết; `DEMO_BOTS=0`, `EVENT_LOBBY=1` (phòng chờ, MC bắt đầu mới chốt kích thước tranh theo số người).
- [ ] Phương án dự phòng: server thứ hai / QR dự phòng / kịch bản MC khi mạng chậm.

## Kịch bản MC (khoảng 12–18 phút)

1. **Giới thiệu (2 phút):** chiếu QR, mời mọi người vào game nhập tên + phòng ban. Server ở phòng chờ (`EVENT_LOBBY=1`) để không ai chạy trước và đếm đúng số người.
2. **Giải thích luật (1 phút):** "Lái xe — gắp mảnh sáng — trả lời đúng — mảnh bay lên tranh. Ai góp nhiều nhất thắng, phòng ban nào góp nhiều nhất cũng có giải."
3. **Bắt đầu:** điều phối gọi `POST /admin/start`. MC bình luận theo màn hình sân khấu: tiến độ tranh, top cá nhân, phòng ban đang dẫn.
4. **Về đích:** tranh hoàn thành → màn hình tự hiện quán quân. Điều phối `GET /admin/export` lấy CSV trao giải.
5. **Chơi ván 2 (nếu có):** `POST /admin/reset` rồi `start` lại. Điểm ván trước đã export xong mới reset.

## Lệnh điều phối

```bash
TOKEN="<ADMIN_TOKEN>"
curl -X POST -H "x-admin-token: $TOKEN" http://<server>:3000/admin/pause
curl -X POST -H "x-admin-token: $TOKEN" http://<server>:3000/admin/start
curl -X POST -H "x-admin-token: $TOKEN" http://<server>:3000/admin/reset
curl -H "x-admin-token: $TOKEN" http://<server>:3000/admin/export -o ket-qua.csv
curl http://<server>:3000/health
```

## Sự cố thường gặp

| Hiện tượng | Xử lý |
|---|---|
| Nhiều người không vào được | Kiểm tra Wi-Fi hội trường trước tiên; nhắc mọi người thử 4G/5G; kiểm tra `/health`. |
| Xe giật, chậm | Mạng yếu: game vẫn chơi được vì client nội suy vị trí; MC kéo dài thời gian ván, đừng reset. |
| Một người rớt mạng | Vào lại bằng cùng điện thoại/trình duyệt: điểm tự khôi phục nhờ token. |
| Tranh xong quá nhanh | Ván sau tăng `TILES_PER_PLAYER` (mặc định 10, ví dụ 14) để tranh lớn hơn. |
| Tranh quá lâu không xong | MC tuyên bố chốt theo thời gian, trao giải theo bảng xếp hạng hiện tại + export CSV. |
| Server treo | Chuyển QR dự phòng sang máy dự phòng; điểm ván đang chạy nằm trong RAM nên mất — vì vậy export CSV ngay khi tranh xong, đừng chờ. |
