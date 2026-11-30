# Pastel Survivors

Game sinh tồn 2D chạy trên trình duyệt, vẽ bằng `<canvas>`, **hoàn toàn offline**.
Không cần cài đặt, không cần server, không dùng thư viện, font hay ảnh bên ngoài.

**Play online / Chơi ngay:** https://phomaitrungmuoi.github.io/pastel-survivors/

![Pastel Survivors](promo/pastel-survivors-post.png)

## Cách chạy

1. Mở link trên, hoặc tải repo về rồi bấm đúp `index.html`.
2. Bấm **Play / Chơi**. Ngôn ngữ (English / Tiếng Việt) đổi trong ⚙ Settings.

Trình duyệt khuyến nghị: Chrome, Edge hoặc Firefox bản mới.

## Điều khiển

| Hành động | Phím / chuột |
|---|---|
| Di chuyển | `W A S D` hoặc phím mũi tên |
| Nhắm | Di chuột |
| Bắn | Giữ chuột trái (bắn liên tục) |
| Bật/tắt tự động nhắm | `Q` |
| Tạm dừng | `Esc` |
| Chọn nâng cấp | Bấm thẻ, hoặc phím `1` `2` `3` |

**Tự động nhắm (Q):** tiện cho laptop/touchpad khó giữ chuột. Khi bật, nhân vật tự nhắm và bắn zombie gần nhất trong tầm.

## Mục tiêu

Sống càng lâu càng tốt. Mỗi 30 giây là một wave mới, zombie ngày càng đông và mạnh hơn.
Cứ 5 wave có một **boss**. Giết zombie để nhận XP, lên cấp để chọn nâng cấp.
Điểm cao nhất được lưu trên trình duyệt của bạn.

| Zombie | Màu | Đặc điểm | Xuất hiện |
|---|---|---|---|
| Thường | Hồng đào | Vừa, tốc độ trung bình | Wave 1 |
| Nhanh | Vàng bơ | Nhỏ, nhanh, máu ít | Wave 2 |
| To | Tím lilac | To, chậm, nhiều máu | Wave 3 |
| Boss | Đỏ san hô | Rất to, nhiều máu | Mỗi 5 wave |

## Lưu dữ liệu

- Điểm cao và cài đặt tắt tiếng được lưu trong `localStorage` của trình duyệt, khoá `pastelSurvivors.best` và `pastelSurvivors.settings`.
- Nếu trình duyệt chặn bộ nhớ cục bộ (chế độ riêng tư, chặn site data), game vẫn chạy. Điểm và cài đặt chỉ giữ đến khi tải lại trang.
- Xoá dữ liệu trang trong cài đặt trình duyệt để đặt lại điểm cao.

## Âm thanh

Toàn bộ âm thanh được tổng hợp bằng WebAudio, không dùng file. Âm thanh bắt đầu sau lần bấm đầu tiên (trình duyệt yêu cầu). Nút bật/tắt tiếng nằm trong giao diện và lựa chọn được nhớ lại lần sau.

## Chỉnh cân bằng (`js/config.js`)

Mọi con số cân bằng nằm trong một object duy nhất: `Game.CONFIG` (file `js/config.js`). Sửa rồi tải lại trang để xem kết quả.

Một vài chỗ thường chỉnh:

- `player.speed`, `player.maxHp`: tốc độ chạy, máu tối đa.
- `weapon.fireRate`, `weapon.damage`: tốc độ bắn, sát thương.
- `zombies.normal.hp`, `zombies.fast.speed`, `zombies.tank.damage`: chỉ số từng loại zombie.
- `waves.duration`: độ dài một wave (giây). `waves.bossEvery`: boss xuất hiện mỗi bao nhiêu wave.
- `waves.spawnInterval`, `waves.spawnIntervalMin`: tốc độ sinh zombie.
- `waves.maxAlive`: số zombie tối đa cùng lúc (mặc định 400).
- `xp.base`, `xp.exp`: lượng XP cần để lên cấp.
- `upgrades`: danh sách nâng cấp (tên, mô tả, giới hạn, hệ số).
- `colors`: bảng màu pastel.

Không đổi tên hoặc xoá khoá có sẵn, vì các module khác đang dùng chúng. Thêm khoá mới thì an toàn.

## Cấu trúc thư mục

```
index.html        Giao diện, thứ tự nạp script
css/style.css     Kiểu dáng HUD, overlay, nút
js/config.js      Game.CONFIG (mọi con số cân bằng)
js/events.js      Hệ thống sự kiện nội bộ
js/storage.js     Điểm cao và cài đặt (localStorage)
js/audio.js       Âm thanh WebAudio
js/input.js       Bàn phím và chuột
js/core.js        Logic: zombie, va chạm, wave, nâng cấp
js/render.js      Vẽ canvas, co giãn, DPR
js/ui.js          Overlay DOM và HUD
js/main.js        Vòng lặp, máy trạng thái
SPEC.md           Hợp đồng giữa các module
TESTS.md          Checklist test thủ công
```

Các script được nạp bằng thẻ `<script>` thường (không `import`), nên chạy được qua `file://`.

## Bảng xếp hạng chung (Firebase)

`js/online-rank.js` gửi điểm lên Firebase Realtime Database qua REST. Để bật: đặt `DB_URL` trong file đó
bằng URL database, và dán luật sau vào **Realtime Database → Rules**:

```json
{
  "rules": {
    "scores": {
      ".read": true,
      ".indexOn": ["wave"],
      "$id": {
        ".write": "!data.exists()",
        ".validate": "newData.hasChildren(['name','wave','kills','time','ts']) && newData.child('name').isString() && newData.child('name').val().length <= 16 && newData.child('wave').isNumber() && newData.child('wave').val() >= 0 && newData.child('wave').val() <= 999 && newData.child('kills').isNumber() && newData.child('time').isNumber() && newData.child('ts').val() == now"
      }
    }
  }
}
```

Ai cũng đọc được bảng; chỉ thêm được dòng mới (không sửa/xoá dòng cũ). Điểm gửi từ trình duyệt nên vẫn có thể bị gian lận.
