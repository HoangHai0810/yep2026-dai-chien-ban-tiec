# Vận hành ngày sự kiện — checklist cho MC / điều phối

## Trước giờ G (1 ngày)

- [ ] Load test 1.000 client đạt tiêu chí (docs/ARCHITECTURE.md), chạy từ máy khác với server.
- [ ] Chơi thử đổi đồ thật bằng 2 điện thoại (cả iPhone lẫn Android).
- [ ] Danh sách phòng ban + danh mục hàng hoá/combo đã chốt; cơ cấu giải đã chốt.
- [ ] QR vào game quét thử bằng cả Wi-Fi lẫn 4G; lối đi trong hội trường đủ rộng để di chuyển đổi đồ.
- [ ] Máy chiếu LED mở sẵn `/stage.html` (bảng giá), chữ đọc được từ cuối hội trường.
- [ ] `ADMIN_TOKEN` đã đặt, chỉ điều phối biết; `DEMO_BOTS=0`, `EVENT_LOBBY=1`.
- [ ] Phương án dự phòng: server thứ hai / QR dự phòng / kịch bản MC khi mạng chậm.

## Kịch bản MC (khoảng 15 phút)

1. **Mời mở gian hàng (3 phút):** chiếu QR, mọi người nhập tên + phòng ban, nhận mã gian hàng và combo bí mật.
2. **Giải thích luật (1 phút):** "Đứng dậy đi tìm người có món trong combo của mình, mặc cả và đổi 1 lấy 1 bằng mã gian hàng. Đủ combo thì chốt đơn. Giá thị trường nhảy liên tục, và có một khách vàng bí ẩn — đổi đồ với họ là cả hai được thưởng!"
3. **Mở chợ:** điều phối gọi `POST /admin/start`. MC bình luận theo bảng giá LED: ngành nào đang nóng, thương vụ nào vừa chốt, khách vàng đang ở phòng nào.
4. **Tan chợ:** hết 10 phút game tự chốt; hoặc MC chốt sớm bằng `POST /admin/finish`. Điều phối `GET /admin/export` lấy CSV trao giải.
5. **Phiên 2 (nếu có):** export xong mới `POST /admin/reset`.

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
| Không tìm được người có món mình cần | MC hô hào theo bảng giá; combo mới sau mỗi lần chốt đơn nên luôn có đường đi tiếp. |
| Hội trường quá chật để di chuyển | Đổi đồ với người xung quanh ghế vẫn chơi được; MC nhắc chuyền mã gian hàng qua hàng ghế. |
| Một người rớt mạng | Vào lại cùng điện thoại/trình duyệt: gian hàng, combo và điểm tự khôi phục. |
| Server treo | Chuyển QR dự phòng; điểm trong RAM sẽ mất nên export CSV ngay khi tan chợ. |
