# Nhật ký cập nhật

Mỗi bản cập nhật / sửa lỗi thêm 1 mục "## 19/12 · Sửa lỗi sau đợt review code
- payOS: nếu bot sập ngay sau khi ghi nhận khách đã trả tiền, lượt quét sau tự giao acc (trước đây ticket bị bỏ sót, phải chờ staff bấm Confirm).
- Đổi tên acc: nếu bot sập giữa chừng, lúc khởi động bot tự dọn acc kẹt `RENAMING` (trả về trạng thái cũ, hoặc xóa bản cũ nếu bản mới đã tạo xong).
- `scripts/auto-update.sh`: dùng `npm ci`, kiểm tra cú pháp trước khi restart, sau restart kiểm tra service còn chạy, nếu hỏng tự quay về bản cũ và bỏ qua commit hỏng cho đến khi có commit mới.
- Cập nhật thư viện `ws` và `follow-redirects` (lỗ hổng bảo mật). Nâng `mongodb` lên 7.10.1 (hết cảnh báo `npm audit`), nên bot yêu cầu Node >= 20.19.

## 29/12 · /removecategory chọn được danh mục
- Thêm ô `danhmuc`: chọn danh mục cần dọn, bỏ trống thì dọn danh mục Sold đang đặt. Không cho dọn danh mục ticket.

## 29/12 · Đổi cách dọn danh mục Sold
- Chỉ dùng 1 danh mục Sold. Khi đầy 50 kênh hoặc gõ `/removecategory`: xóa các kênh trong đó, ghi tên vào kênh `sold-N` (N = tổng số kênh đã dọn, bot tự tạo trong danh mục Sold).

## 29/12 · Lệnh /removecategory và tự dọn danh mục Sold
- `/removecategory` (chỉ Owner): đổi danh mục Sold thành `Sold 1`, `Sold 2`, ... và tạo danh mục `Sold` mới cùng quyền làm danh mục Sold.
- Danh mục Sold đầy 50 kênh cũng tự dọn theo đúng cách này.

## 28/12 · Sửa đọc giá
- Giá `1tr2`, `1m5` trước đây bị hiểu thành 12đ, 15đ; nay đúng 1.200.000 và 1.500.000. Giá mơ hồ như `1tr200k` trả về 0.

## 19/12 · Lệnh /kiemtra: kiểm tra bot đã cài đủ chưa
- `/kiemtra` (chỉ Owner, dùng trong server cần kiểm tra) báo ✅ / ⚠️ / ❌ cho: biến môi trường (OWNER_ID, DATA_ENCRYPTION_KEY, MongoDB, ALLOWED_GUILD_IDS...), quyền của bot, các kênh / danh mục đã đặt bằng `/config` (có tồn tại, đúng loại, bot đủ quyền), role Staff / Owner / Seller, kho acc (acc thiếu thông tin đăng nhập, người bán chưa có payOS / VietQR) và emoji bot không thấy. Có cảnh báo khi server bật yêu cầu 2FA.

## 18/12 · 2 Owner ghi cứng trong code
- ID `1473293264613277798` và `846332174734983219` có toàn quyền như Owner gốc, dùng được bot ở mọi server, không cần cấu hình trên VPS.

## 18/12 · Thêm Owner gốc bằng OWNER_IDS
- Biến mới `OWNER_IDS=id1,id2`: những người này có toàn quyền như Owner gốc (`OWNER_ID`) ở mọi server, gồm cả `/owner add`, `/config`, `/staff`.

## 18/12 · Owner gốc dùng được ở mọi server
- Owner gốc (`OWNER_ID`) dùng được bot ở mọi server (lệnh, nút, tin nhắn), kể cả server không nằm trong `ALLOWED_GUILD_IDS`. Người khác ở server đó vẫn bị từ chối như cũ.

## 18/12 · Bot không còn im lặng
- Server không nằm trong `ALLOWED_GUILD_IDS`: bấm nút / gõ lệnh nhận thông báo "Bot này chưa được bật ở server này" thay vì "Ứng dụng không phản hồi".
- Mọi thao tác chưa được xử lý (nút cũ, lệnh không còn...) đều nhận thông báo báo lại, không để im lặng.

## 17/12 · Giảm lỗi "Ứng dụng không phản hồi"
- Nút BUY, Confirm, Gửi lại, Làm mới bảng xếp hạng, `/done`, `/editaccount`, `/add_acc`: báo Discord "đang xử lý" trước rồi mới đọc / ghi dữ liệu.
- Vẽ ảnh GIF stock nhường CPU giữa các bước, bot không còn đơ dài khi đang vẽ.
- Log thêm cảnh báo `[INTERACTION]` (trả lời quá hạn / bị trả lời trùng) và `[LAG]` (bot bị đơ từ 1 giây trở lên).

## 16/12 · Server chỉ Owner dùng được (OWNER_ONLY_GUILD_IDS)
- Thêm biến `OWNER_ONLY_GUILD_IDS`: ở các server này chỉ Owner gốc (`OWNER_ID`) dùng được bot; mọi người khác bấm nút / gõ lệnh nhận thông báo từ chối, nhắn tin thì bị bỏ qua.

## 16/12 · Nút card và dòng Username
- Nút card còn hàng: `Mua Account` (emoji fr_cardpepe1) và `Sẵn sàng giao dịch` (emoji xanh động). Đang giao dịch: cả 2 nút emoji loading. Đã bán: cả 2 nút emoji chiuboal. Emoji cố định trong code, bot không thấy thì dùng emoji thường (🛒 / 🟢 / ⏳ / 🔒).
- Embed stock: Username bọc dấu ` để bấm vào là sao chép được.

## 16/12 · Dòng MFA LISTING to hơn
- Tiêu đề `MFA LISTING` của embed stock (và `/editaccount` vẽ lại card) thành chữ cỡ tiêu đề lớn (`##`).

## 15/12 · Tin "Acc đã được bán" có 2 cánh
- Tin báo bán gồm 2 dòng chữ to: `# <cánh trái> **Acc đã được bán**<cánh phải>` và `## **<emoji> Check legit tại <kênh vouch>**`. Bot không thấy emoji thì dùng 🔴 / 🟢.

## 15/12 · Thay emoji thường bằng emoji custom
- Embed thông tin tài khoản (bot gửi cho khách): tiêu đề 2 cánh xanh, Username, Rank, Capes, Primary Email, Recovery Code, Security Email, Password, Secret Key, dòng legit và ô Đơn giá dùng emoji custom.
- Bill (Đơn giá / Rank / Capes), thông tin thanh toán (Số tiền), embed `/done` và `/dang_anh` (💰) dùng emoji Moneyh.
- Embed stock: 2 cánh xanh tiêu đề MFA LISTING đổi sang bộ mới, emoji Rank đổi sang King mới, dòng Điều khoản (Note, /restock) dùng emoji alarm.
- Bot không thấy emoji custom (khác server) thì tự dùng lại emoji thường như cũ.

## 15/12 · Đổi emoji dòng Capes trên embed stock
- Dòng Capes dùng emoji `capes` mới; nhiều cape hiện cạnh nhau cách nhau 1 khoảng trắng: `Capes:<cape1> <cape2>`.

## 15/12 · Embed bảng xếp hạng có GIF banner
- Embed BXH (`.bxh`, `/leaderboard`) hiện GIF `assets/bxh-banner.gif` ở cuối embed. Bảng đăng mới tự đính kèm GIF; bảng cũ chưa có thì được thêm GIF ở lần tự cập nhật kế tiếp hoặc khi bấm Làm mới. Các lần sau không tải lại GIF.

## 15/12 · Sửa embed stock MFA LISTING theo mẫu mới
- Tiêu đề có 2 emoji khác nhau hai bên (cánh xanh trái / phải), thêm vị trí emoji `listing_r` cho bên phải.
- Dòng Username / Price / Capes / Seller dùng emoji mới (Name, fr_cardpepe1, capes, cart), bỏ in đậm; giá hiện dạng `140k` thay vì `140,000 VND`.
- Khối Note đổi sang emoji mới: Note, setting (Cách đổi thông tin), 44503lockkey (Nếu có 2fa), warn_noti (Lưu ý).

## 10/12 · Nhân vật trong mọi ảnh GIF chuyển động theo mẫu mới
- Nhân vật trong ảnh stock (Zin Yeah Store và mẫu Drew) và ảnh QR payOS giờ chuyển động giống nhau: quay sang trái gần ngang rồi từ từ về, hơi nghiêng sang phải, lặp lại mỗi ~2 giây; nhấp nhô nhẹ 4 nhịp mỗi vòng, 2 tay hơi mở ra ngoài.
- Dưới chân là bệ tròn mờ viền xanh nhạt (thay vòng sáng nhấp nháy và đốm sáng bay).

## 10/12 · Tên kênh stock gọn: ✅・160k・name, /editaccount chỉ hiện acc còn stock
- Kênh stock tạo mới có dạng `✅・160k・username` (bỏ số cape). Kênh tên kiểu cũ đổi theo khi sửa giá / cape / username bằng `/editaccount`.
- Ô `username` của `/editaccount` chỉ gợi ý acc còn stock: bỏ acc đã bán, kể cả acc bán tay mà kênh đã đổi ❌, đã nằm trong danh mục Sold hoặc đã bị xóa.

## 10/12 · Ảnh thanh toán payOS 3 khung
- Ảnh QR trong ticket payOS làm lại thành 3 khung: **Nhân vật 3D** (quay qua lại, nhấp nhô, tên acc bên dưới) · **Thông tin tài khoản & đơn hàng** (mặt nhân vật, username, Minecraft Java Edition (MFA), capes sở hữu với ô cape to, giá bán, "Tự động giao acc") · **Mã QR** bên phải.
- Thanh tiêu đề trên cùng: tên shop · Cổng thanh toán tự động · mã đơn (nội dung chuyển khoản).

## 10/12 · QR payOS có nhân vật động
- Ảnh QR trong ticket payOS giờ là GIF: nhân vật Minecraft của acc quay qua quay lại và nhấp nhô lên xuống nhẹ, vòng sáng dưới chân và đốm sáng bay. Mã QR đứng yên, quét bình thường.

## 10/12 · Nhân vật MC cạnh QR payOS, tên kênh gọn hơn, gợi ý /editaccount
- Ticket thanh toán bằng payOS: ảnh QR giờ có nhân vật Minecraft của acc đứng bên trái (kèm tên acc). Không tải được skin thì hiện QR như cũ.
- Tên kênh stock bỏ chữ "account mc": `✅・160k・4-username`. Kênh cũ đổi theo khi sửa giá / cape / username.
- Ô `username` của `/editaccount` chỉ gợi ý acc đang có card trong kênh stock.

## 10/12 · Dòng Bảo hành • Hỗ trợ • Uy tín ở cuối /restock
- Thông báo `/restock` có thêm dòng cuối: Bảo hành đầy đủ • Hỗ trợ 24/7 • Uy tín hàng đầu (emoji động; bot không thấy emoji thì dùng ✅ ⏰ 💸).

## 10/12 · Emoji mũi tên ở danh sách kênh /restock
- Mỗi dòng kênh stock trong thông báo `/restock` bắt đầu bằng emoji mũi tên động mới. Đổi được bằng `/emoji set vitri:restock_kenh`; bot không thấy emoji thì dùng ➡️.

## 10/12 · /editaccount mới: bảng chọn + form điền sẵn
- `/editaccount username:<acc>` giờ chỉ cần chọn acc. Bot hiện bảng **CHỈNH SỬA TÀI KHOẢN** (chỉ bạn thấy) với 2 nút:
  - 🔐 **Tài khoản**: form Primary Email, Recovery Code, Security Email, Password, Secret Key.
  - ✨ **Minecraft**: form Username, Giá bán, Capes, Rank, Seller (ID).
- Form điền sẵn thông tin hiện tại, sửa ô nào lưu ô đó; xóa trống hoặc ghi NON để xóa. Card, tên kênh vẫn tự cập nhật như cũ.

## 10/12 · /restock theo mẫu THÔNG BÁO RESTOCK
- `/restock` gửi thông báo mới: tiêu đề RESTOCK kèm emoji khối Minecraft, logo server ở góc, lời nhắn, danh sách kênh stock, các dòng Note (Điều khoản / Cách đổi thông tin / 2fa / Lưu ý) và GIF to bên dưới.
- Thêm ô `noidung` (đổi lời nhắn dưới tiêu đề) và `everyone` (ping @everyone, mặc định không).
- GIF hoa anh đào có sẵn trong bot, không lo link hết hạn. Muốn đổi GIF khác: đặt link vào biến `RESTOCK_GIF`. Emoji khối đổi được bằng `/emoji set vitri:restock`.

## 10/12 · Embed stock theo mẫu MFA LISTING
- Embed card ở kênh stock giờ có dạng: tiêu đề **MFA LISTING**, rồi Username, Price (vd `160,000 VND`), Capes, Seller, khối **Rank** (trống ghi NON) và khối **Note** như cũ.
- Dùng bộ emoji custom mới (set, nametags, money, cape, Star, Note, Settings, Key, warning). Đổi được bằng `/emoji set` (vị trí `listing`, `username`, `price`, `cape`, `rank`, `note`, `settings`, `key`, `warning`); emoji bot không thấy thì dùng emoji thường.
- Áp dụng cho card đăng mới bằng `/stock acc` và card được sửa bằng `/editaccount`.

## ..." Ở TRÊN CÙNG (mới nhất ở trên). Khi bot khởi động bản mới (version tự tăng), bot gửi embed các mục chưa thông báo vào kênh thông báo.

## 09/12 · Ảnh stock mới cho bot Drew
- Bot Drew: ảnh stock acc đổi sang mẫu "Listed Account": header logo + Drew Store - MFA, khung nhân vật xoay + tên acc, ô cape, 6 ô LEVEL / ACHIEVEMENTS / RANK / PLAYTIME / MONEY / SHARDS và thanh giá (165K · 165.000 VND) có đồng xu.
- Vẫn là GIF động trên nền cũ. Bot Zin Yeah Store giữ mẫu cũ.

## 09/12 · Bot Drew ping role khi tạo ticket
- Bot Drew: mỗi ticket mới (ticket mua acc từ card và ticket panel) đều ping role <@&1492165813053034546>.
- Role này được xem và nhắn trong ticket (kể cả ticket mua acc riêng tư). Bot Zin Yeah Store giữ nguyên.

## 10/12 · Tên kênh stock mới + /editaccount đổi được username
- Kênh stock tạo mới có dạng `✅・160k・4-<username> account mc` (acc không username ghi `NON`).
- `/editaccount` có thêm ô `username`: đổi tên acc, bot vẽ lại card, đổi nút BUY theo tên mới và đổi tên kênh. Khi sửa giá / cape / username, tên kênh cũ (`…・4-cape`) cũng được đổi sang kiểu mới.

## 09/12 · Gợi ý acc khi gõ /editaccount, /khoacc
- Ô `acc` của `/editaccount` và `/khoacc` giờ hiện danh sách acc đang đăng bán (kèm giá, rank; acc đang khóa có 🔐) để chọn, gõ vài chữ để lọc.

## 09/12 · Lệnh /listacc
- `/listacc [trangthai]`: xem danh sách acc trong kho: username, giá, rank, trạng thái (đang bán / khóa / đang có đơn / đã bán) và người bán, kèm số lượng từng trạng thái. Mặc định hiện acc chưa bán; không hiện thông tin đăng nhập (Staff/Owner).

## 09/12 · Lệnh /khoacc
- `/khoacc acc:<username>` khóa acc đang bán: nút BUY trên card đổi thành "Đã khóa", không ai mua được. `/khoacc acc:<username> mokhoa:true` để mở khóa. Chỉ khóa được acc đang bán (không đang có đơn, chưa bán); `/add_acc` nạp thêm thông tin không làm mất khóa (Staff/Owner).

## 09/12 · Lệnh /editaccount
- `/editaccount acc:<username>` + ô cần sửa (`sotien`, `seller`, `rank`, `capes`, `password`, `primaryemail`, `recoverycode`, `securityemail`, `secretkey`): sửa acc đang bán, bot vẽ lại ảnh card, sửa tin nhắn card và đổi tên kênh theo giá / số cape mới (Staff/Owner). Ô trống = giữ nguyên, `NON` = xóa. Acc đang có đơn hoặc đã bán thì không sửa được.

## 05/12 · Bảng .bxh tự cập nhật mỗi giờ
- Bảng gửi bằng `.bxh` giờ được nhớ và tự cập nhật mỗi 1 giờ, khi có đơn mới và khi bot khởi động. Nút Làm mới để cập nhật tay.
- Mỗi server chỉ tự cập nhật bảng đăng gần nhất (`.bxh` hoặc `/leaderboard`).

## 03/12 · Ticket mua acc riêng tư, giữ người bán
- Ticket mở từ card `/stock acc` và `/dang_anh`: chỉ người mua, người bán và Owner xem và nhắn được. Staff và role Seller không còn thấy.
- `/add_acc` giữ nguyên người bán đã chọn của acc đang bán.
- Ticket panel giữ như cũ. Ticket đã tạo trước đó không đổi quyền.

## 29/11 · Bảng xếp hạng tự cập nhật mỗi giờ
- Bảng đăng bằng `/leaderboard` giờ tự cập nhật mỗi 1 giờ (vẫn cập nhật ngay khi có đơn mới).

## 26/11 · Bỏ qua emoji legit bot không thấy
- Emoji legit nào bot không dùng được thì bỏ qua vị trí đó, không thay bằng emoji thường. Emoji custom dự phòng (bot Drew, vị trí 3) vẫn dùng.

## 26/11 · Đổi bộ emoji legit của bot Zin Yeah Store
- Bot Zin Yeah Store react tin legit bằng bộ 5 emoji mới, theo đúng thứ tự. Bot Drew giữ nguyên.

## 26/11 · Phản hồi lệnh slash hiện công khai
- Mọi phản hồi của lệnh slash (kể cả báo lỗi, từ chối quyền) giờ ai trong kênh cũng thấy. Phản hồi khi bấm nút vẫn chỉ người bấm thấy.

## 26/11 · Bot Zin Yeah Store thả 5 emoji legit
- Bot Zin Yeah Store react tin legit bằng 5 emoji theo đúng thứ tự mới (thêm vị trí `legit4`, `legit5` trong `/emoji`). Bot Drew giữ nguyên 3 emoji.

## 26/11 · Nhân vật xoay trong GIF stock
- Nhân vật Minecraft trong GIF stock giờ xoay đủ 1 vòng (vẽ 3D từ file skin), bỏ vệt sáng. Không tải được skin thì dùng ảnh tĩnh như cũ.

## 26/11 · Lệnh /test_stock
- Thêm `/test_stock [username] [price] [rank] [capes]`: tạo thử ảnh stock GIF để xem trước (Staff/Owner, không đăng acc, kết quả chỉ mình bạn thấy).

## 26/11 · Embed giao acc theo mẫu, GIF có vệt sáng chạy
- Embed DM giao acc viết lại theo mẫu: Username / Rank / Capes, rồi Primary Email / Recovery Code / Security Email / Password / Secret Key (ô trống = NON), dòng `+1 legit @seller giá username`, kèm nút TOS / Secure / Sec 2FA / Tránh Lock (link tới kênh đã đặt).
- GIF stock thêm vệt sáng chạy ngang card để chuyển động luôn thấy rõ.

## 26/11 · Lệnh .tien cộng/trừ tiền
- `.tien @user số` (không dấu) để ĐẶT thẳng số tiền của khách.
- Thêm `.tien @user +số` để cộng và `.tien @user -số` để trừ tiền trong tổng chi tiêu (BXH) của khách (Staff/Owner, không xuống dưới 0, tự cập nhật BXH + role mốc).

## 26/11 · Sửa nền card stock GIF chuyển động
- Sửa lỗi nền GIF bị đứng hình: giờ dùng đúng 2 GIF nền gốc (không làm mờ), có animation như GIF mẫu.

## 26/11 · Ảnh stock GIF, DM giao acc đầy đủ, tự đóng ticket
- Card stock giờ là **GIF động**: nền random 1 trong 2 GIF, ghi tên bot đang chạy và `made by rubynek209`.
- DM giao acc cho buyer có ảnh stock + đủ thông tin đăng nhập + Seller / Buyer / Đơn giá. Bill dùng cùng ảnh nhưng **ẩn** thông tin đăng nhập.
- Ticket đã xác nhận đơn tự đóng sau **1 giờ** nếu không ai gõ `.close`.
- `/stock acc`: bắt buộc `sotien` + `seller`, thêm các ô nhập thông tin tài khoản (trống = NON).
- Bot tự nhận **Owner / Staff / Seller theo role** (`/staff role`). Chỉ 1 ID được bấm Confirm đơn.
