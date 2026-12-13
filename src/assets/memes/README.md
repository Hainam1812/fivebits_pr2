# Thư mục ảnh Meme tùy chỉnh

Đặt các file ảnh meme của bạn (`.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`) vào đúng thư mục của từng pose bên dưới:

- `pose1/` — **Pose 1**: Ngạc nhiên (chỉ mặt: nhướn mày, mở to mắt, há miệng)
- `pose2/` — **Pose 2**: Im lặng + 1 ngón tay trỏ đưa lên môi
- `pose3/` — **Pose 3**: Cười thấy răng + tay alo
- `pose4/` — **Pose 4**: Chắp hai tay trước ngực + nhắm chặt 2 mắt
- `pose5/` — **Pose 5**: Nhíu mày + nắm đấm giơ lên

Bạn có thể đặt **nhiều ảnh** vào mỗi thư mục `pose1/`..`pose5/`. Khi chạy hoặc build ra 1 file HTML duy nhất (`npm run build`), toàn bộ ảnh trong các thư mục này sẽ tự động được nhúng và dùng chung cho cả **Mimic Challenge**, **Meme Bird**, và **Meme Beat**.

Nếu thư mục pose nào chưa có ảnh, game sẽ tự động dùng ảnh pixel mặc định có sẵn.
Mẹo dung lượng: nên thu nhỏ ảnh meme tĩnh khoảng 400–600px (`.webp` hoặc `.jpg`) để file HTML build ra mở nhanh hơn.
