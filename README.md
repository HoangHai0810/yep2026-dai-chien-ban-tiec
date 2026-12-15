# Đại Chiến Bàn Tiệc ⚔️ — game YEP 2026 cho 500–1.000 người ngồi tại bàn

Mỗi **bàn tiệc là một quốc gia** trên bản đồ chiến tranh chiếu trên màn hình LED.
Cả bàn ngồi yên tại chỗ, bàn bạc và phân công nhiệm vụ mỗi vòng: sản xuất lương,
tuyển quân, ra trận, thủ thành, xây thành, trinh sát, ngoại giao. Các quốc gia
đánh chiếm lãnh thổ của nhau theo **chiến thuật thật — không có xúc xắc**:
công thức sức công/sức thủ minh bạch, thắng thua do địa hình, lương thực,
tinh thần, thành tri, liên minh và thông tin trinh sát quyết định.
Thủ đô thất thủ thì quốc gia bị xóa sổ. **Bàn trụ lại cuối cùng thắng**;
hết số vòng quy định thì xếp hạng theo lãnh thổ và sức mạnh còn lại,
kèm giải Tướng giỏi nhất (điểm cống hiến cá nhân).

## Cách chơi

1. Quét QR tại bàn, nhập tên + **số bàn** (cả bàn cùng số = cùng quốc gia).
2. Mỗi vòng (mặc định 35 giây bày binh): mỗi người chọn **một nhiệm vụ**.
   - 🌾 **Sản xuất**: thêm lương. Hết lương thì quân đào ngũ, tinh thần sụt.
   - 🎖 **Tuyển quân**: tốn vàng + lương, thêm quân.
   - ⚔️ **Ra trận**: dồn quân đánh mục tiêu giáp biên được cả bàn bầu nhiều nhất.
     Càng nhiều người ra trận sức công càng lớn — nhưng thủ đô càng trống.
   - 🛡 **Thủ thành**: tăng sức thủ thủ đô vòng này.
   - 🏰 **Xây thành**: tốn vàng, tăng sức thủ lâu dài.
   - 🔭 **Trinh sát**: xem số quân/thành/lương thật của nước địch (không trinh sát
     chỉ thấy ước lượng Yếu/Trung bình/Mạnh).
   - 🤝 **Ngoại giao**: bầu liên minh; hai nước cùng bầu nhau thì ký ước 3 vòng,
     không đánh nhau được, mỗi vòng được thêm lương/vàng giao thương.
3. Hết giờ bày binh, mọi cuộc tấn công diễn ra **đồng thời** và hiện trên LED
   kèm chiến báo ghi rõ sức công vs sức thủ của từng trận.
4. Chiếm được đất thì lãnh thổ + sản lượng tăng; hạ thủ đô địch thì nước đó
   bị xóa sổ và thu chiến lợi phẩm. Ba vòng cuối là "bão cuối trận":
   sức công tăng mạnh, thành hao mòn, lương tiêu gấp đôi để phân thắng bại.

### Công thức (không ngẫu nhiên)

- Sức công = quân xuất trận × 1,25 × tinh thần × hệ số lương × hệ số địa hình
  (đồng bằng 1 · rừng 0,92 · sông 0,88 · núi 0,82).
- Sức thủ = quân ở nhà × (1 + thành/140) × tinh thần + thủ địa hình
  (đồng bằng 0 · rừng 14 · sông 20 · núi 32) + người thủ thành × 13.
  Đất tỉnh lẻ chỉ có 45% quân đồn trú, thủ đô 85% và cần công vượt thủ × 1,08.
- Thương vong tỉ lệ với sức mạnh hai bên; đánh thắng vẫn mất quân.
- Bàn đông/ít người được chuẩn hoá sản lượng nhiệm vụ để không lệch quá nhiều.

## Chạy thử

```bash
npm install
npm run demo        # 36 quốc gia bot tự đánh nhau, mở http://localhost:3000 và /stage.html
npm start           # chạy thật (đặt biến môi trường theo .env.example)
```

## Chạy sự kiện thật

Xem `docs/EVENT-OPS.md`: đặt `ADMIN_TOKEN`, `EVENT_LOBBY=1`, MC khai chiến bằng
`POST /admin/start`, xuất CSV kết quả bằng `GET /admin/export` khi kết thúc.
Điểm và bản đồ nằm trong RAM — export ngay khi trao giải.

## Kiểm chứng đã chạy

- Smoke test: vào bàn → nhận quốc gia → ra lệnh đánh → nhận chiến báo + điểm.
- Mô phỏng 36 quốc gia bot × 12 vòng: chiến tranh leo thang, 28/36 quốc gia bị
  xóa sổ, còn 8 nước vào chung kết xếp hạng (bot đánh liều hơn người thật).
- Load test 1.000 client / 100 bàn: 1000/1000 vào được, 0 lỗi,
  ~0,97 KB/giây/client, ping p95 15 ms (cùng máy — chưa thay được diễn tập
  mạng hội trường thật).

## Cấu trúc

- `server.js` — server Node.js + WebSocket authoritative, dependency duy nhất `ws`.
- `public/index.html` — điện thoại người chơi (hội đồng quân sự của bàn).
- `public/stage.html` — bản đồ chiến tranh cho màn hình LED.
- `tools/smoke.mjs`, `tools/loadtest.mjs` — kiểm chứng.
