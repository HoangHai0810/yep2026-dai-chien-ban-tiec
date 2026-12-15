# Đại Chiến Bàn Tiệc — Spec thiết kế UI v1.0

**YEP 2026 · FPT Retail · Điện thoại 390×844 · Màn LED 1600×900**

Product Design · v1.0 · Dành cho PM, Dev, Art · Luật game giữ nguyên, chỉ thiết kế lại lớp nhìn

## 0. Nguyên tắc

**Người chơi đọc game bằng hình, màu, ánh sáng, chuyển động.** Chữ chỉ còn đúng ba việc: tên nước/bàn, con số, nhãn 1–2 từ.

| Loại chữ | Giới hạn |
| --- | --- |
| Tên (nước, phòng ban, người) | 1 dòng, ≤ 24 ký tự |
| Số | Oswald 700, to nhất trong vùng |
| Nhãn | ≤ 2 từ, ≤ 12 ký tự, in hoa 12–14 px |
| Dòng chiến báo cho nước mình | **1 dòng**, ≤ 28 ký tự, chỉ ở màn chiến báo |
| Đoạn văn, câu hướng dẫn, nhãn lặp | **Cấm.** Hướng dẫn bằng hình: vòng sáng, bàn tay chỉ, mũi tên |

**Trạng thái tự nói:**

| Trạng thái | Tín hiệu hình |
| --- | --- |
| Sắp hết lương | Icon lương đỏ, nhấp nháy 1 Hz, số rung nhẹ |
| Được chọn nhiệm vụ | Nút viền vàng, thở nhẹ (scale 1.00 → 1.03, 2.4s), glow vàng |
| Mục tiêu cả bàn đang bầu | Mũi tên và điểm sáng dồn về ô đó; độ dày mũi tên theo số phiếu |
| Thắng trận | Pháo giấy nổ + lãnh thổ đổi màu lan từ thủ đô |
| Thua trận | Khói + rung nhẹ + giảm bão hòa 25% |
| Hết giờ | Cổng sắt sập xuống, nút mờ đi, khóa |

**Chuyển động:** hiệu ứng chính ≤ **600ms**, có nhịp (một cao trào, một lắng dịu); số thay đổi thì **cuộn** (400ms). Vòng lặp nền (thở, khói) được dài hơn nhưng phải nhẹ. Tôn trọng `prefers-reduced-motion` (mục 5).

## 1. Hệ thiết kế

### 1.1 Màu nền, vàng, đỏ, ngọc

| Token | Hex | Dùng cho |
| --- | --- | --- |
| night-950 / 900 / 800 | `#07060B` / `#0C0A12` / `#15121F` | Nền sâu, nền màn, nền thẻ |
| night-700 / 600 | `#1F1A2E` / `#2B2540` | Bề mặt nổi, viền tối |
| gold-200 / 300 / 400 | `#FFF0B8` / `#FFE08A` / `#FFC83D` | Ánh sáng, highlight, **màu chọn** |
| gold-500 / 700 | `#D99A1E` / `#8A5A10` | Kim loại, bóng vàng |
| war-400 / 500 / glow | `#E5363F` / `#C8202F` / `#FF5A4F` | Đỏ chiến kỳ: nguy hiểm, tấn công |
| ally-400 / 600 | `#22D3C5` / `#0E8F86` | Xanh ngọc: an toàn, liên minh |
| ash-400 / 600 | `#8C8A99` / `#5A5868` | Xám: đất trống, chưa biết |
| ivory / ivory-dim | `#F6EFDD` / `#BFB8A6` | Chữ, số (tương phản ≥ 12:1 trên night-800) |

**Luật màu cứng:** Vàng = đang chọn / đến lượt quyết định · Đỏ = nguy hiểm / tấn công · Xanh ngọc = an toàn / liên minh · Xám = trống / chưa biết. Ba màu ngữ nghĩa **chỉ dùng cho viền, vòng, mũi tên, icon cảnh báo**, không bao giờ là màu tô của một quốc gia.

### 1.2 Danh tính quốc gia: 10 màu × 10 biểu tượng

500–1.000 người ngồi theo bàn nên có khoảng 50–100 quốc gia trên bản đồ 16×11 = 176 ô. Không thể có 100 màu phân biệt được, nên danh tính là **bộ ba (màu, biểu tượng, số bàn)**; cặp (màu, biểu tượng) là duy nhất cho từng bàn.

| Khóa | Tên | Fill | Cạnh tối | Sáng |
| --- | --- | --- | --- | --- |
| h1 | Cam | `#E8772E` | `#9C4210` | `#FFB070` |
| h2 | Chanh | `#BFD93C` | `#7C9115` | `#E6F58A` |
| h3 | Lục non | `#62C23A` | `#3A7F1E` | `#A6EE86` |
| h4 | Lục | `#2BAA5E` | `#12703A` | `#6AE09A` |
| h5 | Lam nhạt | `#22A6E6` | `#0F6FA0` | `#7FD6FF` |
| h6 | Lam | `#3C66E0` | `#1F3C9C` | `#8EA8FF` |
| h7 | Chàm | `#7D5CE0` | `#4B30A0` | `#B6A0FF` |
| h8 | Tím | `#B25AD6` | `#7A2F9A` | `#E0A2FA` |
| h9 | Sen | `#DE40B5` | `#96177A` | `#FF8AE0` |
| h10 | Hồng | `#EB4C88` | `#A8244F` | `#FF9AC0` |

- **Cấm** dùng dải màu vàng (40–55°), đỏ (355–10°), ngọc (170–185°) làm màu nước.
- **Biểu tượng (10):** rồng, hổ, đại bàng, sư tử, sói, tháp, mặt trời, trăng lưỡi liềm, vương miện, ngôi sao. Vẽ nổi 64×64, trắng ngà trên nền màu nước.
- **Gán danh tính một lần trước giờ G:** biểu tượng theo số bàn (`floor((n − 1) / 10)`); màu gán bằng bộ giải ràng buộc: hai nước **giáp nhau cách ≥ 2 bước** trên vòng màu, các nước cùng biểu tượng có màu khác nhau. Nếu vô nghiệm, dùng biến thể **sọc chéo 45°** (vạch rộng 6 px, màu cạnh tối) làm 10 danh tính thêm.

### 1.3 Chữ và cỡ chữ

Font có đủ dấu tiếng Việt. QA kiểm tra: ằ ẵ ặ ề ễ ệ ờ ỡ ợ ừ ữ ự ỷ ỹ.

| Vai trò | Font | Điện thoại | LED |
| --- | --- | --- | --- |
| Logo | Playfair Display 800 | 28 / 32 | 64 / 72 |
| Số cực lớn (số bàn) | Oswald 700 | 96 / 96 | 160 / 160 |
| Số lớn | Oswald 700 | 44 / 44 | 72 / 72 |
| Số vừa | Oswald 700 | 28 / 28 | 44 / 44 (**tối thiểu 40 để đọc từ xa**) |
| Số nhỏ | Oswald 700 | 18 / 20 | 28 / 32 |
| Nhãn | Oswald 500, in hoa, +1 | 12–14 | 28 |
| Văn bản hiếm | Be Vietnam Pro 600 | 16 / 22 | 32 / 40 |

### 1.4 Kích thước, khoảng cách, góc bo

| Token | Giá trị |
| --- | --- |
| Khoảng cách | 4 · 8 · 12 · 16 · 24 |
| Lề màn điện thoại | 12; vùng an toàn trên 44, dưới 34 |
| Vùng chạm tối thiểu | **48 × 48** (mọi nút, ô đất có thể bấm) |
| Bo góc | chip 8 · thẻ 14 · nút lớn 18 |
| Viền | 2 px (thường), 3 px (đang chọn) |

### 1.5 Chất liệu và ánh sáng (không phẳng)

Ánh sáng chung: **key** từ trên-trái 35°, ấm `#FFD9A0`; **rim** lạnh `#6F8CFF` rất nhẹ ở cạnh dưới-phải; bóng đổ lệch (4, 8), blur 12, alpha .50; AO tại chỗ tiếp xúc; vignette 12%; hạt phim 2%.

| Vật liệu | Cách dựng (để Art và Dev cùng hiểu) |
| --- | --- |
| Cờ, quân kỳ | Texture vải dệt (normal map 256²), nếp gấp có bóng, mép răng cưa, túa vàng; sóng gió bằng lưới 6×4 đỉnh |
| Đá thành | Khối gạch xếp hàng, bevel 2 px, noise đá 4%, ố rêu ở chân |
| Vàng kim | Gradient dọc gold-300 → gold-500 → gold-700 + vệt sáng chéo 45° (specular) + viền trong 1 px gold-200 |
| Gỗ | Vân dọc, đầu gỗ bo, đinh tán đồng |
| Ô đất | Khối nổi 12 px (mặt trên + cạnh dưới), highlight trên-trái, bóng tiếp xúc giữa các ô |

## 2. Icon và địa hình

### 2.1 Quy tắc icon

- Lưới vẽ **96×96**, hiển thị 48–96. **Silhouette trước:** tô đen toàn bộ thì vẫn nhận ra ở 24 px.
- Mỗi icon là **một vật chính + một vật phụ**, hai tông màu + một điểm sáng; viền tối 3 px `#1A1424`; ánh sáng trên-trái, đáy tối hơn.
- **Không chữ, không emoji, không icon chung chung.** Khi được chọn: viền vàng + glow `0 0 18px #FFC83D80`.
- Màu icon lấy từ bảng dưới; **vàng chỉ dành cho trạng thái chọn**, nên màu nhiệm vụ dùng tông đất, thép, lục, lam.

### 2.2 Bảy icon nhiệm vụ

| # | Nhiệm vụ | Cảnh vẽ (nhìn là biết) | Màu chủ đạo |
| --- | --- | --- | --- |
| 1 | Sản xuất lương | Bó lúa chín buộc dây cạnh bao tải đầy hạt | Lục lúa `#8DBB3F`, gỗ `#7A5230` |
| 2 | Tuyển quân | Lính mũ sắt nhìn nghiêng giơ cờ hiệu bước ra từ lều | Thép `#6F8FB0`, đồng `#B07A3A` |
| 3 | Ra trận | Hai thanh kiếm bắt chéo trước cơn lửa | Đỏ `#D23A3A`, lửa `#FF8A3D` |
| 4 | Thủ thành | Khiên lớn trước cổng thành có lính cung trên tường | Lam đá `#4F7FB8`, xám đá `#8C93A8` |
| 5 | Xây thành | Tháp đá đang dựng có giàn gỗ, cần trục treo viên đá | Đất nung `#C46A3A`, gỗ |
| 6 | Trinh sát | Ống nhòm đồng, vệt tia nhìn, đại bàng bay phía sau | Chàm đêm `#3E4C86`, đồng |
| 7 | Ngoại giao | Cuộn hiệp ước buộc dải lụa, dấu sáp xanh ngọc | Ngọc `#22D3C5`, giấy `#E9DFC4` |

### 2.3 Bốn địa hình (ô 144×144, hiển thị 52 trên điện thoại, 72 trên LED)

| Địa hình | Hình ảnh |
| --- | --- |
| Đồng bằng | Cỏ xanh nhạt, luống ruộng sọc, vài bụi cây |
| Rừng | Cụm thông lục đậm đổ bóng dài |
| Sông | Lam đậm, sóng vảy, dòng chảy chuyển động chậm |
| Núi | Đá xám nhọn, đỉnh tuyết, bóng lạnh |

Địa hình **giảm bão hòa (S ≤ 40%)** để lớp màu nước (wash alpha .45, viền 3 px cạnh tối) luôn là thứ nổi nhất.

## 3. Điện thoại 390×844 (không scroll)

Mọi màn: `overflow: hidden`, lề 12, an toàn trên 44, dưới 34, vùng chạm ≥ 48. Tọa độ bên dưới tính từ góc trên-trái màn hình.

### 3.1 Màn A: Vào game (cổng thành, quân kỳ)

| Thành phần | x | y | Rộng | Cao | Đặc tả |
| --- | --- | --- | --- | --- | --- |
| Cảnh nền | 0 | 0 | 390 | 844 | Cổng thành đêm, hai cánh mở hé, ánh đuốc vàng rọi từ trên; art cuối |
| Logo | 30 | 76 | 330 | 44 | “ĐẠI CHIẾN BÀN TIỆC” Playfair 800 28, vàng kim nổi khối |
| **Quân kỳ** | 85 | 150 | 220 | 330 | Cờ vải treo trên cột gỗ, túa vàng; nền **màu nước**, biểu tượng 120×120 ở (50, 30) so với cờ; **số bàn** Oswald 700 96 ở (0, 170) căn giữa; nhãn “BÀN” 14 ngay trên số |
| Dải phòng ban | 95 | 450 | 200 | 36 | Ruy-băng trên đáy cờ, tên phòng ban Be Vietnam Pro 600 16 (1 dòng) |
| Avatar | 167 | 508 | 56 | 56 | Tròn, viền vàng 2 px |
| Tên người chơi | 45 | 576 | 300 | 28 | Oswald 600 20, ivory, 1 dòng |
| **Nút vào** (“VÀO TRẬN”) | 45 | 700 | 300 | 64 | Bo 18, vàng kim, **thở nhẹ**; là thứ sáng nhất trên màn |
| Đèn kết nối | 358 | 52 | 16 | 16 | Chấm xanh ngọc = đã kết nối, không chữ |

| Trạng thái | Tín hiệu hình |
| --- | --- |
| Thường | Nút vàng thở (2.4s); cờ bay nhẹ |
| Đang kết nối | Vòng vàng quay quanh nút, cờ tối 70% |
| Chờ chủ trì bắt đầu | Nút khóa mờ + icon đồng hồ cát xoay |
| Lỗi | Chấm đỏ nhấp nháy, nút rung ngang 4 px × 360ms |
| Bấm vào | Hai cánh cổng mở, ánh sáng tràn màn, 600ms, rồi sang Màn B |

### 3.2 Màn B: Bày binh (màn chính)

```
┌─────────────────────────────┐ 390
│ [cờ][🌾 120][⚔ 40][🏰 8] (vẽ icon)  ◯35 │ y48–108 Header
│ [💰 300][❤ 85][🗺 6]                  │
├─────────────────────────────┤
│        BẢN ĐỒ MINI 7×5 ô (52 px)          │ y116–376
│ [locator 64×44]                            │
├─────────────────────────────┤
│ ⚔ 48 ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓ ░░░░░ 🛡 30  │ y384–436 Thanh lực
├─────────────────────────────┤
│ [1 lương][2 quân][3 trận][4 thủ]  87×177 │ y444–621
│ [5 xây]  [6 tr.sát]  [7 ngoại giao] 118×177 │ y633–810
└─────────────────────────────┘
```

| Vùng | x | y | Rộng | Cao |
| --- | --- | --- | --- | --- |
| Header quốc gia | 12 | 48 | 366 | 60 |
| Bản đồ mini | 12 | 116 | 366 | 260 |
| Thanh lực công–thủ | 12 | 384 | 366 | 52 |
| Hàng nhiệm vụ 1 (4 nút) | 12 | 444 | 366 | 177 |
| Hàng nhiệm vụ 2 (3 nút) | 12 | 633 | 366 | 177 |

**Header quốc gia.** Cờ 48×56 tại (12, 48): nền màu nước + biểu tượng + số bàn. **Sáu chỉ số** là lưới 3×2, mỗi ô 78×28, khoảng cách 4, bắt đầu x 68 (hàng y 48 và 80): **icon 20 + số Oswald 700 18**, không nhãn. Thứ tự: lương, quân, thành trì, vàng, tinh thần, lãnh thổ. **Đồng hồ vòng** Ø60 tại (318, 48): vòng vàng cạn dần theo 35 giây, số giây Oswald 700 28 ở giữa.

| Chỉ số | Icon (vẽ riêng) | Cảnh báo |
| --- | --- | --- |
| Lương | Bao gạo | Đỏ + nhấp nháy 1 Hz khi không đủ nuôi quân vòng sau |
| Quân | Mũ sắt | — |
| Thành trì | Tháp đá | Nứt + đỏ khi dưới 30% |
| Vàng | Đồng xu | — |
| Tinh thần | Trái tim cờ | Tím đỏ rồi xanh xám khi thấp |
| Lãnh thổ | Ô đất cắm cờ | — |

**Bản đồ mini (chạm trực tiếp vào ô đất).** 16×11 ô ở 23 px là quá nhỏ để chạm, nên bản đồ hiển thị **khung 7×5 ô, mỗi ô 52 px** (364×260), tâm vào biên giới của nước mình; kéo một ngón để dịch khung (ngưỡng phân biệt chạm và kéo: 8 px). **Locator** 64×44 ở góc trên-trái bản đồ (cách 8): toàn bản đồ 16×11 (ô 4 px) + khung hiện tại, không chạm được.

| Ô trên bản đồ | Hiển thị |
| --- | --- |
| Đất nước mình | Wash màu nước, viền 3 px; thủ đô có tháp và cờ |
| **Ô giáp biên có thể đánh** | Vòng đỏ (war-400) mời gọi, nhấp nhịp 1.2s; vùng chạm mở rộng tối đa 56 px quanh ô |
| Ô không đánh được | Tối 55%, không chạm được |
| Đất trống / chưa biết | Xám (ash-400), sương màn nếu chưa trinh sát |
| **Ô mình đã chọn** | Vòng vàng 3 px + mũi tên cong bay từ thủ đô tới ô (200ms); avatar của mình đậu trên ô |
| **Ô cả bàn đang bầu** | Avatar nhỏ (Ø12, tối đa 5, dư thì số) xếp quanh ô; mũi tên dày lên theo số phiếu (2 → 10 px); ô thắng phiếu có thanh kiếm xoay nhịp |

**Thanh lực công–thủ (12, 384; 366×52).** Bên trái icon kiếm đỏ 40, bên phải icon khiên lam 40; thanh giữa 250×20 gồm hai đoạn đối đầu: **đỏ = lực công của mình**, **lam = lực thủ của mục tiêu**. Độ rộng đoạn đỏ = A / (A + D), kẹp 12%–88%; vạch giữa 50% là mốc; bên nào vượt mốc thì bên đó sáng hơn và có tia lửa (thắng) hoặc tia lạnh (thua). Số ở hai đầu Oswald 700 22, **cuộn 400ms** khi đổi. **Chưa trinh sát:** đoạn lam bị sương màn xám, hiện 1, 2, 3 khiên nhỏ (Yếu, Trung bình, Mạnh) thay cho số; không có chữ.

**Bảy nút nhiệm vụ.** Hàng trên 4 nút **87×177** (khoảng cách 6), hàng dưới 3 nút **118×177**. Mỗi nút: **tranh nhiệm vụ** phần trên cao 112 (“sân khấu” của icon ở mục 2.2, không chữ), dưới là dải **người cùng bàn** cao 65: chuỗi chấm avatar Ø8 (tối đa 12, hai hàng, khoảng cách 3) + số Oswald 700 18 bên phải; avatar của mình có viền vàng. Thứ tự như bảng 2.2.

| Trạng thái | Tín hiệu hình | Thời lượng |
| --- | --- | --- |
| Thường | Nền night-800, viền 2 px night-600, tranh đầy màu | — |
| Bấm | Nút lún scale .96, rung nhẹ điện thoại 15ms | 120ms |
| **Đang chọn** | Viền **vàng** 3 px + glow, thở scale 1.00 → 1.03, tranh sáng lên; các nút khác mờ 20% | vào 200ms, thở 2.4s |
| **Nguy hiểm** | Icon lương đỏ nhấp nháy; thủ đô bị nhắm: mũi tên đỏ hội tụ vào thủ đô trên bản đồ + viền đỏ màn hình (vignette .15); nút Thủ thành rực lên gợi ý (vầng xanh nhấp nhịp) | 1 Hz |
| **Hết giờ** | Cổng sắt sập từ trên xuống phủ bảy nút, nút mờ, khóa, đồng hồ vòng về 0 kèm rung | 300ms |

**Đồng hồ vòng:** 35s vàng; 10s cuối chuyển đỏ; 5s cuối đập nhịp mỗi giây (scale 1.00 → 1.15 → 1.00, 300ms) + rung điện thoại nhẹ.
