# Thư mục chứa file GIF cho Meme Beat

Đặt các file `.gif` (hoặc `.png` / `.webp`) vào trực tiếp thư mục này (`src/assets/beat/`).
Ứng dụng sẽ tự động nhận diện theo tên file và **nhúng thẳng vào 1 file HTML duy nhất** khi build (`npm run build`).

## Quy ước đặt tên file (không phân biệt hoa/thường)
- `background.gif` (hoặc `bg.gif`, `stage.gif`) — Ảnh nền sân khấu Meme Beat
- `player-idle.gif` — Nhân vật người chơi ở trạng thái đứng nhịp (idle)
- `player-pose1.gif` … `player-pose5.gif` — Hoạt ảnh người chơi khi trúng từng Pose 1–5 (thiếu sẽ tự dùng `player-idle.gif`)
- `player-miss.gif` — Hoạt ảnh khi người chơi hụt / sai pose
- `opponent-idle.gif` (hoặc `bot-idle.gif`) — Nhân vật đối thủ ở trạng thái thường
- `opponent-bounce.gif` — Hoạt ảnh đối thủ nhún theo phách (tùy chọn)
- `opponent-sad.gif` — Hoạt ảnh đối thủ khi người chơi hụt (tùy chọn)
- `player-icon.png` / `opponent-icon.png` — Icon nhỏ trên thanh máu (tùy chọn)

**Lưu ý dung lượng:** Vì Vite mã hóa Base64 để gộp vào 1 file HTML duy nhất, nên tối ưu tổng dung lượng các file GIF (khuyến nghị dưới 3–5 MB) để mở file HTML nhanh mượt.
