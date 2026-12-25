# Bot bán acc tự động — TocChienStore

Bot Discord giúp shop **bán acc game tự động 100%**:

> Nhân viên gõ **`dangacc ...`** kèm ảnh → bot up ảnh lên Cloudinary, thêm acc vào Google Sheet, đăng **card ảnh kèm nút 🛒 Mua** vào kênh theo giá → khách **bấm nút Mua** → bot tạo **luồng riêng (private thread)** + gửi **mã QR VietQR** → **tự động đối soát thanh toán qua SePay** (cùng chuẩn với web wrshop) → khi tiền về, bot gửi **tài khoản + mật khẩu** vào thread và **xóa card**.

**Đặc điểm chính**
- Khách mua chỉ cần **bấm nút**, không cần gõ gì → không spam được kênh.
- **Ai CK trước nhận acc**: nút mua không bị khóa khi có người đang thanh toán; nhiều người có thể tạo QR song song.
- **Khớp giao dịch** theo **mã CK** (`WR` + 8 ký tự, giống web) + số tiền ≥ đơn, qua **SePay API**.
- **Không giao trùng** (lọc theo mã giao dịch đã xử lý).
- **Khôi phục đơn sau khi restart** (lưu `data/orders.json`); tự **hủy đơn quá hạn** (acc vẫn bán bình thường).
- **Chống spam mua**: bấm mua rồi bỏ không thanh toán đủ số lần → **khóa mua** trong vài giờ.
- Không cần webhook công khai (bot poll SePay giống cron đối soát trên wrshop).

---

## 1. Yêu cầu
- **Node.js >= 18** — tải tại <https://nodejs.org>.
- 1 server Discord (bạn là admin).
- 1 tài khoản Google (dùng Google Sheet làm kho acc).
- 1 tài khoản **SePay** đã liên kết ngân hàng nhận tiền (cùng tài khoản với wrshop web nếu dùng chung shop).
- 1 tài khoản **Cloudinary** (miễn phí) để lưu ảnh acc khi đăng.

---

## 2. Cài đặt
```bash
cd ToolDiscord
npm install
```

---

## 3. Tạo bot Discord
1. Vào <https://discord.com/developers/applications> → **New Application**.
2. Tab **Bot** → **Reset Token** → copy token → dán vào `DISCORD_TOKEN` trong `.env`.
3. Vẫn ở tab **Bot**, bật **MESSAGE CONTENT INTENT** (bắt buộc — không bật bot không đọc được lệnh chữ).
4. Tab **OAuth2 → URL Generator** → chọn scope `bot`, rồi tích các quyền:
   - **Send Messages**, **Embed Links**, **Read Message History**
   - **Create Private Threads**, **Send Messages in Threads**, **Manage Threads**
   - **Manage Messages** (để bot xóa tin lệnh và xóa card khi bán xong)
5. Mở URL sinh ra → mời bot vào server.
6. Bật **Developer Mode** (User Settings → Advanced) để copy ID:
   - Chuột phải **kênh bán acc** → Copy Channel ID → `BUY_CHANNEL_ID` (nhiều kênh cách nhau bằng dấu `,`, không có dấu cách).
   - Chuột phải **role nhân viên** → Copy Role ID → `STAFF_ROLE_ID` (có thể để trống).

> ⚠️ Kênh bán acc nên **khóa quyền gửi tin của member** (chỉ cho xem + bấm nút), nhưng **vẫn phải cho role bot quyền Send Messages** để bot đăng card và khóa nút.

---

## 4. Tạo Google Sheet (kho acc)
1. Tạo 1 Google Sheet mới. Lấy `GOOGLE_SHEET_ID` từ URL:
   `docs.google.com/spreadsheets/d/`**`<ID>`**`/edit`.
2. Đặt tên tab (sheet con) là `Acc` (hoặc đổi `SHEET_TAB` trong `.env`).
3. **Hàng 1 là tiêu đề**, đúng thứ tự cột sau (bot đọc/ghi theo đúng cột này):

| A: Mã | B: Username | C: Password | D: Giá | E: Trạng thái | F: Ảnh (URL) | G: Mô tả | H: Ngày bán | I: Khách mua |
|------|-------------|-------------|--------|---------------|--------------|---------|-------------|--------------|
| 1 | user001 | pass001 | 8000000 | con | https://... | Full skin 168 | | |

- **Trạng thái** chỉ dùng đúng một trong: `con` · `dang_giao_dich` · `da_ban`. Acc đang bán để `con`.
- **Giá** ghi số nguyên (vd `8000000`), không cần dấu chấm/phẩy.
- Cột **B Username / C Password** là dữ liệu nhạy cảm → nên **ẩn cột** (chuột phải cột → Hide). Bot vẫn đọc được và **chỉ gửi cho khách sau khi thanh toán**, không bao giờ in ra log.
- Khi dùng lệnh `dangacc`, bot **tự sinh mã** (số lớn nhất hiện có + 1) và **tự thêm dòng mới** — bạn không cần nhập tay.

### Tạo Service Account để bot truy cập Sheet
1. Vào <https://console.cloud.google.com> → tạo project mới.
2. **APIs & Services → Library** → bật **Google Sheets API**.
3. **APIs & Services → Credentials → Create Credentials → Service account** → tạo xong.
4. Mở service account vừa tạo → tab **Keys → Add Key → JSON** → tải file về.
5. Đổi tên file thành `credentials.json`, đặt vào thư mục `ToolDiscord/` (hoặc trỏ `GOOGLE_CREDENTIALS_PATH` tới nơi khác).
6. Mở file đó, copy giá trị `client_email` (dạng `...@...iam.gserviceaccount.com`).
7. Trong Google Sheet → **Share** → dán email đó → cấp quyền **Editor**.

---

## 5. Tạo Cloudinary (lưu ảnh acc)
1. Đăng ký miễn phí tại <https://cloudinary.com>.
2. Vào **Dashboard**, copy 3 giá trị: **Cloud name**, **API Key**, **API Secret**.
3. Điền vào `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` trong `.env`.

> Nếu không cấu hình Cloudinary, lệnh `dangacc` **kèm ảnh** sẽ báo lỗi (vì bot không up được ảnh).

---

## 6. Cấu hình SePay + ngân hàng (giống wrshop web)
1. Đăng ký / đăng nhập <https://my.sepay.vn>, liên kết tài khoản ngân hàng **nhận tiền**.
2. Lấy **API Token** → dán vào `SEPAY_API_TOKEN` (cùng token với backend wrshop nếu dùng chung shop).
3. Điền thông tin ngân hàng (tên biến trùng wrshop BE):
   - `SEPAY_BANK_CODE`: mã ngân hàng VietQR (vd `ACB`, `MB`, `VCB`, `TCB`).
   - `SEPAY_BANK_ACCOUNT`: số tài khoản nhận tiền.
   - `SEPAY_ACCOUNT_NAME`: tên chủ tài khoản (viết HOA không dấu càng tốt).
   - `SEPAY_CODE_PREFIX`: tiền tố mã CK, mặc định `WR` → nội dung CK dạng `WR4F8K2M9A`.

> QR dùng `https://vietqr.app/img?...` như trang thanh toán web. Bot **poll** SePay User API mỗi vài giây (tương đương cron đối soát trên wrshop); không cần webhook vì bot Discord thường không có URL public.

---

## 7. Tạo file `.env`
Copy `.env.example` thành `.env` rồi điền đầy đủ:
```bash
copy .env.example .env    # Windows (PowerShell/CMD)
# hoặc:  cp .env.example .env   (Git Bash / Linux / macOS)
```

Các biến trong `.env`:

| Biến | Bắt buộc | Ý nghĩa |
|------|:---:|---------|
| `DISCORD_TOKEN` | ✅ | Token bot Discord. |
| `BUY_CHANNEL_ID` | ✅ | ID kênh bán acc. Nhiều kênh cách nhau bằng `,`. |
| `STAFF_ROLE_ID` | – | Role nhân viên (được dùng `dangacc`/`xoaacc`, được ping vào thread). |
| `COMMAND_CHANNEL_ID` | – | Kênh riêng (kín) để nhân viên gõ lệnh `dangacc`/`xoaacc`/`buyacc`. |
| `GOOGLE_SHEET_ID` | ✅ | ID của Google Sheet kho acc. |
| `GOOGLE_CREDENTIALS_PATH` | – | Đường dẫn file service account (mặc định `./credentials.json`). |
| `SHEET_TAB` | – | Tên tab chứa acc (mặc định `Acc`). |
| `SEPAY_BANK_CODE` / `SEPAY_BANK_ACCOUNT` / `SEPAY_ACCOUNT_NAME` | ✅ | Ngân hàng nhận tiền + QR (giống wrshop). |
| `SEPAY_API_TOKEN` | ✅ | API Token SePay để đối soát giao dịch. |
| `SEPAY_CODE_PREFIX` | – | Tiền tố mã CK (mặc định `WR`). |
| `CLOUDINARY_CLOUD_NAME` / `CLOUDINARY_API_KEY` / `CLOUDINARY_API_SECRET` | – | Cấu hình up ảnh acc (cần nếu `dangacc` kèm ảnh). |
| `CLOUDINARY_FOLDER` | – | Thư mục lưu ảnh trên Cloudinary. |
| `CHANNEL_ACC_VIP` / `CHANNEL_ACC_NGON` / `CHANNEL_ACC_GIA_RE` | – | Kênh đăng card theo loại giá (xem mục 9). |
| `POLL_INTERVAL_SECONDS` | – | Bao lâu kiểm tra tiền về một lần (mặc định `5`). |
| `ORDER_TIMEOUT_MINUTES` | – | Đơn hết hạn sau bao nhiêu phút nếu chưa thanh toán (mặc định `5`). |
| `BUY_MAX_UNPAID` | – | Số lần bấm mua mà bỏ không thanh toán trước khi bị khóa (mặc định `3`). |
| `BUY_LOCK_HOURS` | – | Số giờ khóa mua sau khi vượt ngưỡng trên (mặc định `24`). |

---

## 8. Chạy bot
```bash
npm start
```
Thấy log:
```
[BOT] Ket noi Google Sheet OK
[BOT] Logged in as <ten-bot>#xxxx
[POLLER] Poller started - SePay doi soat moi 5s
```
là bot đã chạy ngon.

> Bot chạy trên **máy cá nhân** thì **phải để máy bật** thì khách mới mua được.
> Muốn bán **24/7** ổn định, nên thuê VPS rẻ chạy y hệt cách này.

---

## 9. Các lệnh & cách dùng

Lệnh chỉ có tác dụng trong **kênh bán acc** (`BUY_CHANNEL_ID`) hoặc **kênh lệnh riêng** (`COMMAND_CHANNEL_ID`).

### ⚡ Lệnh `/` (cùng tên với bot Telegram)
```
/uploadall      # đăng mọi acc đang bán chưa có tin
/upload <mã>    # đăng 1 acc (có tin cũ thì thay)
/remove <mã>    # xóa tin 1 acc (lưu lại acc trên web thì tự đăng lại)
/check <mã>     # tài khoản, mật khẩu, tình trạng, link web — chỉ admin server / chủ shop
/sold <mã> <tên người mua>                              # đã bán (acc đang góp thì thành tất toán)
/gop <mã> <tiền góp trước> [số ngày] <tên người mua>    # đang góp, mặc định 30 ngày
/reset          # xóa hết tin bán của bot rồi đăng lại
/trangthai      # tình trạng bot
```
Gõ trong `COMMAND_CHANNEL_ID` (kênh phải ẩn với @everyone): kết quả hiện trong kênh rồi tự xóa sau `DISCORD_CLEANUP_SECONDS` giây (mặc định 10 phút). Gõ ở kênh khác: chỉ người gõ thấy.
Các lệnh chữ cũ bên dưới vẫn dùng được.

`/sold`, `/gop` ghi thẳng lên web (đơn hàng, hạn góp, Google Sheet tự cập nhật), chỉ admin dùng được. Cần `BOT_API_KEY` trùng nhau trong `.env` của bot và của web. Ghi nhầm thì sửa trên trang admin web.

### 🟢 `dangacc` — thêm & đăng acc *(chỉ nhân viên / admin)*
```
dangacc <username>|<password>|<giá>|<trạng thái>|<mô tả>
```
- **Đính kèm ảnh** vào tin nhắn (tối đa 10 ảnh) — bot tự up lên Cloudinary.
- `<trạng thái>` là một trong `con` / `dang_giao_dich` / `da_ban`. Bỏ trống = `con`.
- Phần `<mô tả>` có thể chứa dấu `|`, bot gom hết phần còn lại làm mô tả.

Ví dụ:
```
dangacc user01|pass01|50000|con|Acc full skin VIP — 120 tướng
```

Bot sẽ: up ảnh → **tự sinh mã** → ghi acc mới vào Sheet → đăng card ảnh kèm nút **🛒 Mua** vào kênh theo giá:

| Giá | Kênh đăng |
|-----|-----------|
| `>= 5.000.000` | `CHANNEL_ACC_VIP` |
| `1.000.000` – `< 5.000.000` | `CHANNEL_ACC_NGON` |
| `< 1.000.000` | `CHANNEL_ACC_GIA_RE` |

> Nếu chưa cấu hình kênh tương ứng, card sẽ được đăng ngay tại kênh bạn gõ lệnh. Tin nhắn lệnh (chứa username/password) sẽ bị **xóa ngay** để bảo mật.

### 🔵 Nút “🛒 Mua acc” — luồng mua của khách *(luồng chính)*
1. Khách **bấm nút** dưới card → bot tạo **private thread** + **QR** (acc vẫn `con`, nút Mua vẫn bấm được cho người khác).
2. Khách quét QR, chuyển **đúng số tiền + đúng nội dung** (không sửa nội dung).
3. Mỗi `POLL_INTERVAL_SECONDS` giây bot kiểm tra SePay; **ai khớp trước** → `da_ban`, gửi user/pass vào thread người đó, xóa card, báo các đơn còn lại là đã có người mua trước.
4. Quá `ORDER_TIMEOUT_MINUTES` phút chưa trả tiền → bot hủy đơn đó (acc vẫn bán) và cộng 1 lần “bỏ lỡ thanh toán”.

### ⚪ `buyacc <mã>` — mua bằng lệnh chữ *(dự phòng / test)*
Tương đương bấm nút, dùng cho nhân viên hoặc để test:
```
buyacc 1
```

### 🔴 `xoaacc` — gỡ card khỏi Discord *(chỉ nhân viên / admin)*
```
xoaacc <mã>      # xóa card của 1 acc
xoaacc all       # xóa toàn bộ card acc của bot trong các kênh bán
```
> ⚠️ `xoaacc` **chỉ xóa card hiển thị trong Discord**, **KHÔNG** đụng tới dữ liệu trong Google Sheet. Muốn ngừng bán hẳn thì sửa trạng thái acc trên Sheet.

### 🟣 `themnut` — gắn nút Mua / Zalo lên tin cũ *(chỉ nhân viên / admin)*
```
themnut
```
**Có** — gắn nút trực tiếp trên tin bán: tin của bot thì **edit tại chỗ**; tin người khác/webhook thì bot **đăng lại cùng nội dung + nút** rồi xóa tin cũ (Discord không cho gắn nút vào tin không phải của bot).

Bot quét kênh, tách mã từ **`Mã 293`** / **`Mã 293 - ...`**, đối chiếu acc còn trên web, gắn:
- **🛒 Mua** — QR SePay
- **💳 Trả góp Zalo** / **💬 Liên hệ Zalo**

### 🟠 Đồng bộ web → Discord (tự động)
Khi có **acc mới AVAILABLE trên web**, bot tự đăng vào kênh theo giá, nội dung:
```text
Mã <mã> - <mô tả trên web> - <giá>
```
Lần chạy đầu chỉ “seed” (không spam đăng lại cả kho). Đăng tay / backfill:
```
dangweb <mã>     # đăng 1 acc từ web
dangweb all      # đăng các mã web chưa có tin Discord
dangweb dedupe   # xóa tin trùng, mỗi mã chỉ giữ 1 tin
dangweb reset    # xóa hết tin bán của bot, đăng lại mỗi acc đúng 1 tin (theo thời gian web)
```
Acc trên web **đã bán / đang góp / bị ẩn** → bot tự xóa card ở vòng dò kế tiếp. Acc mở bán lại → bot đăng card mới.
Mỗi 10 phút bot còn quét lại các kênh bán để xóa cả card cũ không có trong danh sách theo dõi.
Xem trước card của 1 acc (gửi vào kênh lệnh riêng): `npm run demo-card -- <mã>`.

Ẩn bớt ảnh trên card (chỉ Discord, ảnh web giữ nguyên; bot nhớ cả khi đăng lại card):
```
xoaanh <mã>          # xem ảnh đang hiện, đánh số 1, 2, 3...
xoaanh <mã> 2 3      # ẩn ảnh số 2 và 3
xoaanh <mã> hien     # hiện lại tất cả ảnh
```

### Nút trên card: Mua acc | Liên hệ (đều là link, bot không gửi tin nào)
- **🛒 Mua acc**: mở thẳng `https://furywr.com/acc/<mã>?mua=1` — web tự mở hộp thoại mua và xử lý thanh toán.
- **💬 Liên hệ**: mở thẳng trang Discord của chủ shop (`OWNER_USER_ID`); chưa cấu hình thì mở Zalo.
- Discord bắt nút link màu xám + icon ↗ (không đổi được).
- Card cũ: gõ `themnut` để đổi sang bộ nút mới.

### Chọn ảnh hiện trên Discord
Trong trang admin web (thêm / sửa acc), mỗi ảnh acc có ô **☑ Discord** (mặc định tick).
Bot chỉ đăng các ảnh được tick, đọc **1 lần lúc đăng card** (không đồng bộ lại sau đó).
Acc được đăng **10 giây sau lần bấm "Lưu acc" gần nhất** (web trả về `discordReadyAt`; bot kiểm tra mỗi 5 giây).
- Acc **"thu lại"** từ đơn góp được tạo với `discordReadyAt` trống → bot **không đăng** cho đến khi bạn mở acc, chỉnh sửa và bấm Lưu.
- Acc đã bị xóa khỏi Discord bằng `node scripts/clear-cards.js` chỉ được đăng lại khi bạn bấm Lưu acc đó sau thời điểm xóa.
- Web chưa cập nhật (không có `discordReadyAt`): bot dùng cách cũ, đăng acc mới sau khi tạo ≥ 2 phút.

Đổi tên / avatar bot (ảnh ở `assets/avatar.png`): `npm run set-profile`.

Kho giao acc: Google Sheet tab **`Discord`** (`GOOGLE_SHEET_ID` / `SHEET_TAB=Discord`). Giá trên sheet tính **nghìn đồng**.


### ✈️ Bot Telegram (container `telegram`)
Tự đăng / gỡ acc theo web như Discord, vào topic theo giá: **Acc Premium (5M+)**, **Acc Vip (1 - 5M)**, **Acc Giá Rẻ (<1M)**.
Nút **Mua acc** mở web, nút **Liên hệ** mở Telegram admin (`TG_CONTACT_URL`).

Lệnh (chỉ admin trong `TG_ADMINS`, gõ trong nhóm kín **WRS Admin** (`TG_ADMIN_CHAT_ID`) hoặc chat riêng với bot):
```
/uploadall      # đăng mọi acc đang bán chưa có tin
/upload <mã>    # đăng 1 acc (có tin cũ thì thay)
/remove <mã>    # xóa tin 1 acc
/check <mã>     # tài khoản, mật khẩu, tình trạng, link web
/sold <mã> <tên người mua>                              # đã bán (acc đang góp thì thành tất toán)
/gop <mã> <tiền góp trước> [số ngày] <tên người mua>    # đang góp, mặc định 30 ngày
/reset          # gỡ hết rồi đăng lại toàn bộ
/ghimlienhe     # ghim tin liên hệ ở topic Hỗ trợ & Trả góp
/trangthai      # tình trạng bot
/id             # xem ID nhóm / topic / người dùng
```
Trong nhóm, tin lệnh và kết quả tự xóa sau `TG_CLEANUP_SECONDS` giây (mặc định `600` = 10 phút) kể từ lúc lệnh chạy xong; bot cần quyền **xóa tin** ở nhóm kín.

> 🔒 `/check` hiện kết quả ngay trong nhóm kín, nên **mọi thành viên nhóm đó đều thấy mật khẩu**. Gõ ở topic WRS Admin trong nhóm bán thì kết quả gửi qua chat riêng, vì thành viên đọc được mọi topic.

`/check` đọc tài khoản, mật khẩu từ Google Sheet (tab `SHEET_TAB`), nên Sheet phải được share cho `client_email` trong `credentials.json`.

Cài đặt: bot làm admin nhóm với quyền **xóa tin** + **ghim tin**; gõ `/id` trong từng topic để lấy ID, điền các biến `TG_*` trong `.env`, rồi chạy `docker compose up -d telegram`.

---

## 10. Mua đồng thời nhiều người
- **Acc khác nhau** → mỗi người 1 thread riêng, chạy song song.
- **Cùng 1 acc** → nhiều người đều bấm mua được (mỗi người 1 QR / mã CK riêng). **Ai chuyển khoản thành công trước** sẽ nhận acc; các đơn còn lại được báo “đã bán cho người khác”.
- Nút **Mua** chỉ biến mất / card bị xóa sau khi có người thanh toán xong.

---

## 11. Bảo mật
- **KHÔNG commit** `.env` và `credentials.json` (đã có trong `.gitignore`).
- Hạn chế người được share Google Sheet (sheet chứa mật khẩu acc).
- Bot không bao giờ in token / mật khẩu acc ra log; user/pass chỉ gửi cho khách sau khi thanh toán, dạng spoiler.

---

## 12. Lỗi thường gặp

| Triệu chứng | Nguyên nhân / cách xử lý |
|-------------|--------------------------|
| Bot không phản hồi lệnh | Chưa bật **Message Content Intent**, hoặc gõ sai kênh (`BUY_CHANNEL_ID` / `COMMAND_CHANNEL_ID`). |
| Gõ `dangacc`/`xoaacc` báo “Chỉ nhân viên” | Tài khoản chưa có role `STAFF_ROLE_ID` và không phải admin server. |
| `dangacc` báo chưa cấu hình Cloudinary | Thiếu `CLOUDINARY_CLOUD_NAME` / `API_KEY` / `API_SECRET` (cần khi đăng kèm ảnh). |
| Bot không đăng được card | Kênh khóa cả **bot** — cấp quyền **Send Messages** + **Embed Links** cho role bot trong kênh đó. |
| Bấm nút **Mua** không có gì xảy ra | Bot thiếu quyền **Create Private Threads** trong kênh, hoặc bot offline. |
| Tạo thread lỗi | Bot thiếu quyền **Create Private Threads / Manage Threads**. |
| `[BOT] Loi ket noi Google Sheet` | Chưa share Sheet cho `client_email`, sai `GOOGLE_SHEET_ID`, hoặc thiếu/lỗi `credentials.json`. |
| Chuyển tiền nhưng không giao acc | Sai / thiếu `SEPAY_API_TOKEN`, hoặc khách không chuyển **đúng nội dung CK** (mã dạng `WRxxxxxxxx`). Kiểm tra log `[POLLER] SePay loi...`. |
| Bot tắt giữa chừng | Đơn vẫn lưu trong `data/orders.json`; mở lại bot sẽ tiếp tục đối soát. |

---

## 13. Cấu trúc thư mục
```
ToolDiscord/
├─ src/
│  ├─ index.js      # khởi động bot, lắng nghe lệnh + nút, chạy poller
│  ├─ config.js     # đọc & kiểm tra biến .env
│  ├─ buyacc.js     # luồng mua: khóa → đọc Sheet → tạo thread → gửi QR → tạo đơn
│  ├─ post.js       # lệnh dangacc / xoaacc (đăng & gỡ card)
│  ├─ poller.js     # vòng đối soát: khớp tiền → giao acc → hủy đơn hết hạn
│  ├─ payment.js    # gọi SePay User API & khớp giao dịch (giong wrshop)
│  ├─ sheets.js     # đọc/ghi Google Sheet (kho acc)
│  ├─ vietqr.js     # tạo URL ảnh QR (vietqr.app, giong wrshop)
│  ├─ cloudinary.js # up ảnh acc lên Cloudinary
│  ├─ orders.js     # lưu/khôi phục đơn pending (data/orders.json)
│  ├─ locks.js      # khóa ngắn chống double-click tạo đơn trùng
│  └─ penalties.js  # đếm “bỏ lỡ thanh toán” & khóa mua
├─ data/orders.json # đơn pending (tự tạo khi chạy)
├─ credentials.json # service account Google (bạn tự thêm)
├─ .env             # cấu hình (bạn tự tạo từ .env.example)
└─ package.json
```
