# Vận hành ngày sự kiện — checklist cho MC / điều phối

## Trước giờ G (1 ngày)

- [ ] Load test 1.000 client đạt tiêu chí (docs/ARCHITECTURE.md), chạy từ máy khác với server.
- [ ] Chơi thử thật bằng 2 điện thoại (cả iPhone lẫn Android): nhận cơ bắp, gồng đúng lệnh, bấm nham bị trừ.
- [ ] Danh sách phòng ban đã chốt; cơ cấu giải đã chốt; nhạc nền sôi động sẵn sàng phát qua loa hội trường.
- [ ] QR vào game quét thử bằng cả Wi-Fi lẫn 4G; màn hình LED mở sẵn `/stage.html`, chữ lệnh đọc được từ cuối hội trường.
- [ ] `ADMIN_TOKEN` đã đặt, chỉ điều phối biết; `DEMO_BOTS=0`, `EVENT_LOBBY=1`.
- [ ] Phương án dự phòng: server thứ hai / QR dự phòng / kịch bản MC khi mạng chậm.

## Kịch bản MC (khoảng 10 phút)

1. **Mời nhập vào người khổng lồ (3 phút):** chiếu QR, mọi người nhập tên + phòng ban ngay tại bàn, xem mình là cơ bắp nào. MC hô thử từng nhóm giơ tay tại chỗ để kiểm tra.
2. **Giải thích luật (1 phút):** "Ngồi yên tại bàn nhé! LED ra lệnh, đúng cơ của mình thì giữ nút GỒNG CƠ, tay còn lại múa theo. Không phải lượt mình mà bấm là nó giật và bị trừ điểm. Thấy ĐỨNG YÊN thì thả hết nút!"
3. **Bắt đầu nhảy:** điều phối gọi `POST /admin/start`, DJ phát nhạc. MC bình luận theo Độ Sung và các lệnh combo/bẫy.
4. **Kết thúc:** hết 5 phút game tự chốt; hoặc MC chốt sớm bằng `POST /admin/finish`. Điều phối `GET /admin/export` lấy CSV trao giải.
5. **Màn 2 (nếu có):** export xong mới `POST /admin/reset`.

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
| Người khổng lồ giật liên tục | Bình thường lúc đầu — MC nhắc lại luật "không phải lượt mình đừng chạm". |
| Một nhóm cơ quá ít người | Server tự cân bằng khi gán cơ bắp cho người vào sau; vào muộn vẫn chơi được ngay. |
| Một người rớt mạng | Vào lại cùng điện thoại/trình duyệt: cơ bắp và điểm tự khôi phục. |
| Server treo | Chuyển QR dự phòng; điểm trong RAM sẽ mất nên export CSV ngay khi kết thúc. |
