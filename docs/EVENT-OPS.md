# Vận hành ngày sự kiện — checklist cho MC / điều phối

## Trước giờ G (1 ngày)

- [ ] Load test 1.000 client đạt tiêu chí (docs/ARCHITECTURE.md), chạy từ máy khác với server.
- [ ] Chơi thử trọn 1 ván bằng điện thoại thật (cả iPhone lẫn Android).
- [ ] Danh sách phòng ban thật đã cập nhật; cơ cấu giải đã chốt.
- [ ] QR vào game quét thử bằng cả Wi-Fi lẫn 4G.
- [ ] Máy chiếu LED mở sẵn `/stage.html`, kiểm tra phượng hoàng và chữ đọc được từ cuối hội trường.
- [ ] `ADMIN_TOKEN` đã đặt, chỉ điều phối biết; `DEMO_BOTS=0`, `EVENT_LOBBY=1`.
- [ ] Phương án dự phòng: server thứ hai / QR dự phòng / kịch bản MC khi mạng chậm.

## Kịch bản MC (khoảng 12 phút)

1. **Mời vào game (3 phút):** chiếu QR, mọi người nhập tên + phòng ban. Phượng hoàng trên LED sáng dần theo số người vào — đây là khoảnh khắc mở màn, MC bình luận theo số ngọn lửa.
2. **Giải thích luật (1 phút):** "Quạt lửa đúng vùng vàng. Gió thổi thì che gió. Tia lửa rơi thì hứng. Lửa mạnh thì truyền cứu đồng đội. Ai nhiều điểm nhất thắng, phòng ban giữ lửa tốt nhất cũng có giải."
3. **Thắp lửa:** điều phối gọi `POST /admin/start`. MC bình luận theo 4 giai đoạn và bảng xếp hạng trên LED; đặc biệt hô hào lúc gió thổi và giai đoạn điểm ×2.
4. **Về đích:** hết 8 phút game tự chốt quán quân; hoặc MC chốt sớm bằng `POST /admin/finish`. Điều phối `GET /admin/export` lấy CSV trao giải.
5. **Ván 2 (nếu có):** export xong mới `POST /admin/reset`.

## Lệnh điều phối

```bash
TOKEN="<ADMIN_TOKEN>"
curl -X POST -H "x-admin-token: $TOKEN" http://<server>:3000/admin/start
curl -X POST -H "x-admin-token: $TOKEN" http://<server>:3000/admin/pause
curl -X POST -H "x-admin-token: $TOKEN" http://<server>:3000/admin/finish
curl -X POST -H "x-admin-token: $TOKEN" http://<server>:3000/admin/reset
curl -H "x-admin-token: $TOKEN" http://<server>:3000/admin/export -o ket-qua.csv
curl http://<server>:3000/health
```

## Sự cố thường gặp

| Hiện tượng | Xử lý |
|---|---|
| Nhiều người không vào được | Kiểm tra Wi-Fi hội trường trước; nhắc thử 4G/5G; kiểm tra `/health`. |
| Lửa của một người tắt hẳn | Không sao: quạt đúng vùng vàng để nhóm lại, hoặc đồng đội truyền lửa cứu. |
| Ván quá dài/ngắn so với chương trình | MC chốt sớm bằng `/admin/finish`, hoặc ván sau chỉnh `GAME_SEC`. |
| Một người rớt mạng | Vào lại cùng điện thoại/trình duyệt: điểm và vị trí phượng hoàng tự khôi phục. |
| Server treo | Chuyển QR dự phòng; điểm trong RAM sẽ mất nên export CSV ngay khi ván xong. |
