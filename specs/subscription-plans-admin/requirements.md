# Requirements Document

## Introduction

Thêm gói thuê bao cho nông hộ, giới hạn số câu hỏi AI và số lần quét ảnh theo gói, và trang `/admin` để vận hành gói. Tiền được chuyển khoản, admin đối chiếu rồi kích hoạt tay. Mọi tài khoản quản trị và biên tập nằm ở bảng riêng, không dùng chung với nông hộ.

**Thuật ngữ**

| Từ                           | Nghĩa                                                      |
| ---------------------------- | ---------------------------------------------------------- |
| Lượt hỏi                     | Một lượt trợ lý có gọi model để viết câu trả lời           |
| Lượt quét                    | Một ca chẩn đoán ảnh được đưa vào phân tích                |
| Kỳ                           | Một tháng tính từ ngày bắt đầu thuê bao, theo giờ Việt Nam |
| Quản trị viên, biên tập viên | `AdminUser` với vai trò `ADMIN` hoặc `EDITOR`              |
| Hộ                           | `Household`; mỗi tài khoản có đúng một hộ                  |

## Requirements

### Requirement 1: Gói và hạn mức

**Objective:** As a chủ sản phẩm, I want gói và hạn mức nằm trong dữ liệu, so that đổi giá hay hạn mức không cần phát hành lại

#### Acceptance Criteria

1. The Billing Service shall có sẵn ba gói sau migration: `FREE` (0đ, 1 câu hỏi, 1 lần quét), `CO-BAN` (29.000đ/tháng, 20 câu hỏi, 30 lần quét), `NANG-CAO` (49.000đ/tháng, 60 câu hỏi, 100 lần quét)
2. The Billing Service shall coi hạn mức `null` là không giới hạn và hạn mức `0` là tắt tính năng
3. While hộ không có thuê bao còn hạn, the Billing Service shall áp gói `FREE`
4. While hộ dùng gói `FREE`, the Billing Service shall đếm lượt trọn đời, không cấp lại theo ngày hay tháng
5. While hộ có thuê bao trả phí còn hạn, the Billing Service shall đếm lượt trong kỳ hiện tại của thuê bao đó
6. When admin sửa hạn mức của gói, the Billing Service shall áp hạn mức mới từ lần trừ lượt kế tiếp cho mọi hộ đang dùng gói

### Requirement 2: Trừ lượt

**Objective:** As a chủ sản phẩm, I want mỗi lượt AI được trừ đúng một lần, so that chi phí nằm trong tiền gói và người dùng không bị trừ oan

#### Acceptance Criteria

1. When trợ lý sắp gọi model để viết câu trả lời, the Billing Service shall trừ một lượt hỏi trước khi gọi
2. The Billing Service shall trừ tối đa một lượt hỏi cho mỗi lượt trợ lý, kể cả khi lượt đó gọi tư vấn nhiều lần hoặc cùng một tin nhắn được gửi lại
3. When câu trả lời đến từ luật an toàn, chào hỏi, nhật ký, lịch chăm sóc hoặc bộ nhớ đệm, the Billing Service shall không trừ lượt
4. If cả lượt kết thúc mà người dùng chưa nhận được nội dung nào do model viết, kể cả phần hiện dần, the Billing Service shall hoàn lượt hỏi đã trừ
5. When một ca quét mới được đưa vào phân tích, the Billing Service shall trừ một lượt quét trong cùng transaction tạo ca
6. When yêu cầu quét được gửi lại với cùng `idempotencyKey`, the Billing Service shall không trừ thêm lượt
7. If ảnh bị từ chối ngay khi gửi, hoặc phân tích kết thúc ở trạng thái `FAILED` hay `NEEDS_RETAKE`, the Billing Service shall không tính lượt quét đó
8. If hộ hết lượt hỏi, the Assistant Service shall trả câu trả lời cố định kèm tín hiệu hết lượt và không gọi model viết câu trả lời
9. If hộ hết lượt quét, the Diagnosis API shall trả HTTP 402 với mã `QUOTA_EXCEEDED` và không tạo ca
10. While hộ hết lượt, the hệ thống shall vẫn cho ghi nhật ký, xem hồ sơ, xem nhắc việc và kiểm tra an toàn

### Requirement 3: Trần chống spam AI

**Objective:** As a người vận hành, I want một trần chung cho mọi lời gọi AI, so that một tài khoản không đốt chi phí qua những đường không trừ lượt

#### Acceptance Criteria

1. If một hộ đã có 200 lời gọi AI trong 24 giờ gần nhất, the AI Gateway shall từ chối lời gọi tiếp theo; API gọi trực tiếp trả HTTP 429 mã `AI_DAILY_LIMIT`, còn trong trò chuyện trợ lý trả câu cố định
2. The AI Gateway shall áp trần cho hỏi đáp, hiểu ý định, lập kế hoạch, xem ảnh, nghe và đọc, và không đếm lời gọi `rag.*`
3. The AI Gateway shall áp cùng một trần cho mọi gói
4. While chạm trần, the hệ thống shall vẫn cho người dùng bấm lưu bản nháp đang mở
5. The AI Gateway shall tính cả lời gọi đang chạy của hộ vào trần
6. If một hộ đã có 60 lời gọi nghe (`speech.asr`) trong 24 giờ, hoặc tệp âm thanh lớn hơn 2 MB, the API shall từ chối trước khi gọi nhà cung cấp

### Requirement 4: Mua gói

**Objective:** As a nông hộ, I want thấy mình còn bao nhiêu lượt và mua thêm bằng chuyển khoản, so that tôi hỏi tiếp được khi cần

#### Acceptance Criteria

1. When người dùng mở "Gói của tôi", the PWA shall hiện gói hiện tại, ngày hết hạn, số lượt đã dùng trên hạn mức và ngày làm mới
2. When người dùng chọn gói và số tháng, the PWA shall hiện số tiền, ngân hàng, số tài khoản, chủ tài khoản và nội dung chuyển khoản
3. When người dùng bấm "Tôi đã chuyển khoản", the Billing API shall tạo một yêu cầu `PENDING`
4. If hộ đã có yêu cầu `PENDING`, the Billing API shall cập nhật yêu cầu đó thay vì tạo thêm
5. If gói không ở trạng thái đang bán, là `FREE`, hoặc số tháng ngoài khoảng 1 đến 12, the Billing API shall trả lỗi 4xx và không ghi dữ liệu
6. When người dùng hết lượt hỏi hoặc lượt quét, the PWA shall hiện nút "Xem gói" dẫn tới "Gói của tôi"
7. When người dùng chọn gói, the PWA shall hiện ngày bắt đầu dự kiến trước thông tin chuyển khoản, và cảnh báo khi đổi gói làm mất phần còn lại
8. When yêu cầu gần nhất bị từ chối hoặc gói bị gỡ, the PWA shall hiện lý do và cách liên hệ hỗ trợ
9. If chưa cấu hình tài khoản ngân hàng, the PWA shall ẩn bước chuyển khoản và hiện cách liên hệ hỗ trợ

### Requirement 5: Tài khoản admin riêng

**Objective:** As a chủ hệ thống, I want tài khoản admin tách hẳn khỏi tài khoản nông hộ, so that chiếm được một tài khoản người dùng không có quyền quản trị hay biên tập nào

#### Acceptance Criteria

1. The Admin Access Service shall lưu admin và phiên admin ở bảng `AdminUser` và `AdminSession`, không tham chiếu `Account`; vai trò là `ADMIN` hoặc `EDITOR`
2. If token của nông hộ, kể cả `Account.role = ADMIN`, được gửi tới `/admin/*`, the Admin API shall trả HTTP 401
3. If token của admin được gửi tới API của nông hộ, the API shall trả HTTP 401
4. When admin đăng nhập, the Admin Access Service shall phát access token và cookie refresh `HttpOnly` có tên và đường dẫn khác cookie của nông hộ, không gắn `Domain`
5. If có hơn 10 lần gọi đăng nhập admin trong một phút từ một địa chỉ (IPv6 tính theo dải /64), hoặc hơn 60 lần từ mọi địa chỉ, the Admin API shall trả HTTP 429
6. The hệ thống shall chỉ tạo admin đầu tiên bằng lệnh trên server, với mật khẩu do người chạy gõ vào mà không hiện chữ, dài ít nhất 12 ký tự
7. If seed chạy ở `NODE_ENV=production` mà biến mật khẩu seed bị thiếu, ngắn hơn 12 ký tự hoặc bằng mật khẩu mẫu, the lệnh seed shall dừng với mã thoát khác 0 trước khi ghi dữ liệu
8. If refresh token admin đã xoay được dùng lại, the Admin Access Service shall thu hồi phiên đó; mọi phiên hết hạn sau 7 ngày kể từ lúc đăng nhập
9. The migration shall chép tài khoản `EDITOR` và `ADMIN` cũ từ `Account` sang `AdminUser` với cùng `id`, ở trạng thái khoá cho tới khi đặt mật khẩu mới bằng lệnh trên server
10. The API tạo, sửa, duyệt kiến thức, quản lý tin tức, nạp thời tiết và xem bản nháp kiến thức shall chỉ nhận `AdminUser`; token của `Account` với mọi vai trò nhận HTTP 401
11. If `AdminUser` vai trò `EDITOR` gọi API gói, thuê bao hoặc hộ, the Admin API shall trả HTTP 403

### Requirement 6: Vận hành trong admin

**Objective:** As a admin, I want duyệt thuê bao, sửa gói và tra cứu hộ, so that tôi vận hành việc thu phí mà không đụng tới DB

#### Acceptance Criteria

1. When admin mở trang Thuê bao, the Admin API shall trả yêu cầu chờ duyệt, thuê bao đang dùng, thuê bao cần xử lý (hết hạn trong 14 ngày tới hoặc đã quá hạn không quá 14 ngày), có phân trang và lọc theo gói
2. When admin duyệt yêu cầu và nhập số tiền đã nhận, the Billing Service shall kích hoạt thuê bao trong một transaction
3. If yêu cầu không còn ở trạng thái `PENDING`, hoặc gói, số tháng, giá khác với nội dung admin đã thấy, the Billing Service shall trả HTTP 409 và không đổi dữ liệu
4. When hộ mua lại đúng gói đang dùng và còn cả hai loại lượt, the Billing Service shall nối kỳ mới sau ngày hết hạn hiện tại
5. When hộ chuyển sang gói khác, the Billing Service shall bắt đầu gói mới ngay hôm đó và kết thúc mọi thuê bao cũ, không hoàn phần còn lại
6. When admin từ chối yêu cầu hoặc gỡ thuê bao, the Billing Service shall bắt buộc ghi lý do
7. When admin tạo hoặc sửa gói, the Admin API shall kiểm tra mã, tên, giá, hạn mức và trạng thái, và không cho đổi mã sau khi tạo
8. If admin ngưng bán gói, the Billing Service shall giữ nguyên thuê bao đang dùng gói đó
9. If admin ngưng bán hoặc đặt giá cho gói `FREE`, the Admin API shall trả HTTP 409
10. When admin tìm hộ theo tên, SĐT, email hoặc mã chuyển khoản, the Admin API shall trả hộ khớp kèm gói, hạn dùng và số lượt đã dùng
11. When admin gán gói trực tiếp cho hộ, the Billing Service shall áp cùng quy tắc bắt đầu như khi duyệt yêu cầu; nếu hộ đang có yêu cầu `PENDING` thì trả HTTP 409
12. When hộ mua lại đúng gói đang dùng và đã hết lượt hỏi hoặc lượt quét của kỳ, the Billing Service shall bắt đầu kỳ mới ngay hôm đó, chỉ bỏ những ngày còn lại của kỳ hiện tại và giữ nguyên các tháng đã trả nhưng chưa tới
13. When admin gỡ thuê bao đang dùng, the Billing Service shall gỡ luôn các thuê bao nối sau nó

### Requirement 7: Giao diện admin theo `nomo-green`

**Objective:** As a admin, I want trang quản trị cùng hình thức với `nomo-green`, so that tôi không phải học lại

#### Acceptance Criteria

1. The Admin UI shall dùng bảng màu, cỡ chữ, bo góc và chiều cao điều khiển ở `DESIGN.md` của `nomo-green`, chỉ trong phạm vi `/admin`
2. The Admin UI shall có thanh trên cao 56px nền `#104F9D`, menu trái rộng 232px và vùng nội dung nền `#F3F4F6`
3. While màn hình hẹp hơn 900px, the Admin UI shall ẩn menu trái và mở bằng nút menu
4. The PWA của nông hộ shall không đổi hình thức và không import mã hay kiểu của admin; font của admin không nằm trong danh sách tải trước của service worker
5. The Admin UI shall có trạng thái đang tải, trống, lỗi kèm nút thử lại cho mỗi danh sách
6. The Admin UI shall dùng được bằng bàn phím và hiện viền focus 2px `#104F9D`, đổi sang trắng trên nền xanh dương
7. While màn hình hẹp hơn 1024px, the Admin UI shall hiện bảng thành danh sách thẻ, ô nhập cao 44px với chữ 16px

## Non-Functional Requirements

### Requirement 8: Security & Privacy

**Objective:** As a chủ hệ thống, I want dữ liệu tiền và quyền được bảo vệ, so that không ai tự kích hoạt gói hay xem dữ liệu hộ khác

#### Acceptance Criteria

1. The Billing API shall lấy hộ từ token, không nhận `householdId` từ phía nông hộ
2. The Billing Service shall lưu admin xử lý, thời điểm, số tiền và ghi chú cho mỗi lần duyệt, từ chối, gán và gỡ; lần gỡ không ghi đè thông tin lần duyệt
3. The hệ thống shall không ghi mật khẩu, token, SĐT hay email vào log, kể cả qua query string của URL
4. The Admin API shall kiểm CSRF cho refresh và logout như luồng của nông hộ
5. The Admin API shall kiểm quyền trên mọi route `/admin/*` và mọi route biên tập nội dung, trừ `login`, `refresh`, `logout` và `csrf`
6. When admin sửa gói, the Billing Service shall ghi log có cấu trúc gồm mã admin, giá trị cũ và giá trị mới

### Requirement 9: Reliability & Performance

**Objective:** As a người vận hành, I want bật tính năng an toàn và lùi lại được, so that lỗi tính cước không làm dừng ứng dụng

#### Acceptance Criteria

1. While `QUOTA_ENFORCED=false`, the Billing Service shall không chặn và không ghi lượt; giá trị mặc định là `false`
2. When nhiều yêu cầu cùng tranh lượt cuối, the Billing Service shall chỉ cho đúng số lượt còn lại đi qua
3. The truy vấn đếm lượt shall dùng chỉ mục, không quét toàn bảng `UsageCharge`
4. The migration shall chỉ thêm bảng, enum và bản ghi mới, không sửa hay xoá dữ liệu và cột sẵn có
5. The hệ thống shall có lệnh đổi công tắc trên production mà không build lại, và `GET /billing/me` cho biết công tắc đang bật hay tắt
