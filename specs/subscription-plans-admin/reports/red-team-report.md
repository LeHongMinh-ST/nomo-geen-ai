# Red Team Review — 2026-12-24

Bốn góc soi độc lập: bảo mật, sự cố vận hành, giả định, phạm vi. 36 góp ý, gộp trùng còn 29.

**Findings:** 29 (26 accepted, 3 rejected)  
**Severity breakdown:** 4 Critical, 12 High, 13 Medium  
**Người dùng quyết định:** "Sửa hết"

Các lỗi Critical 1–4 đã được đối chiếu lại với code hoặc mã nguồn thư viện trước khi sửa. Chưa lỗi nào được tái hiện bằng cách chạy thật.

| #   | Finding                                                                             | Severity | Disposition | Applied To / Lý do                                                                                  |
| --- | ----------------------------------------------------------------------------------- | -------- | ----------- | --------------------------------------------------------------------------------------------------- |
| 1   | Nông hộ đổi yêu cầu ngay trước khi admin duyệt, nhận gói đắt với số tiền cũ         | Critical | Accept      | `design.md` API admin; R6-01; R7-02                                                                 |
| 2   | Gửi lại khi rớt mạng bị trừ hai lượt, hoặc câu "hết lượt" đè lên câu trả lời thật   | Critical | Accept      | `design.md` Canonical Contracts; R2-01; R4-02                                                       |
| 3   | Tín hiệu `quota` mất khi planner gộp câu trả lời và ở lớp chuyển đổi của PWA        | Critical | Accept      | R2-01; R4-02                                                                                        |
| 4   | `manifestTransforms` thay transform mặc định, làm hỏng service worker của nông hộ   | Critical | Accept      | `requirements.md` 7.4; R7-01: bỏ cách này, chỉ dùng `globIgnores` cho font                          |
| 5   | Chạm trần AI bị nuốt trong trợ lý, ghi nhật ký và quét ảnh                          | High     | Accept      | `requirements.md` 3.1; R3-01; R4-02                                                                 |
| 6   | Không phát hiện được refresh token admin dùng lại, phiên không có hạn tối đa        | High     | Accept      | `requirements.md` 5.8; R0-01; R5-01                                                                 |
| 7   | Cookie admin gắn `Domain=.nomo.vn` nên gửi tới ứng dụng khác cùng miền              | High     | Accept      | `design.md` Canonical Contracts; R5-01                                                              |
| 8   | Trần AI không đếm lời gọi đang chạy, không giới hạn âm thanh dài                    | High     | Accept      | `requirements.md` 3.5, 3.6; R3-01                                                                   |
| 9   | Đọc câu trả lời hiện dần rồi vẫn được hoàn; hoàn sai khi nhiều nhánh chạy song song | High     | Accept      | `TurnCharge` và `settle` trong `design.md`; R1-01; R2-01                                            |
| 10  | Hết lượt, mua lại đúng gói mà vẫn không hỏi được                                    | High     | Accept      | `requirements.md` 6.12, 4.7; `design.md` quy tắc bắt đầu; R4-01; R6-01                              |
| 11  | Kỳ đã gia hạn không hiện ra; gỡ kỳ hiện tại để lại khoảng trống                     | High     | Accept      | `requirements.md` 6.13; `paidThrough`; R1-01; R6-01                                                 |
| 12  | `make prod-restart` không nạp lại biến môi trường nên không tắt được công tắc       | High     | Accept      | `requirements.md` 9.5; `design.md` Migration Strategy; R9-01                                        |
| 13  | Ảnh phải chụp lại làm mất lượt quét miễn phí duy nhất                               | High     | Accept      | `requirements.md` 2.7; R2-02                                                                        |
| 14  | Tài khoản `EDITOR`, `ADMIN` vẫn nằm trong `Account`                                 | High     | Accept      | `requirements.md` 5.9–5.11; R0-01; task mới R5-02                                                   |
| 15  | Một lần chạy e2e không thể vừa bật vừa tắt công tắc; câu hỏi trúng bộ nhớ đệm       | High     | Accept      | R9-01                                                                                               |
| 16  | Hoàn lượt quét không cùng transaction với `FAILED`                                  | Medium   | Accept      | R2-02                                                                                               |
| 17  | Ảnh chờ gửi ngoại tuyến gặp 402 thì mất mã lỗi                                      | Medium   | Accept      | R4-02                                                                                               |
| 18  | Gỡ gói ghi đè người đã duyệt                                                        | Medium   | Accept      | `requirements.md` 8.2, 8.6; R0-01; R6-01                                                            |
| 19  | Một lần chuyển khoản có thể xin duyệt nhiều lần                                     | Medium   | Accept      | R6-01, R7-02: hiện lần duyệt gần nhất. Không thêm mã giao dịch bắt buộc, vì làm chậm việc duyệt tay |
| 20  | Mật khẩu admin lộ qua biến môi trường; seed nhận mật khẩu mẫu                       | Medium   | Accept      | `requirements.md` 5.6, 5.7; R5-01                                                                   |
| 21  | Giới hạn đăng nhập bị vượt bằng dải IPv6                                            | Medium   | Accept      | `requirements.md` 5.5; R5-01                                                                        |
| 22  | SĐT, email trong ô tìm kiếm lọt vào log lỗi                                         | Medium   | Accept      | `requirements.md` 8.3; R6-01                                                                        |
| 23  | Focus, bảng, ô nhập và form gói sai so với `DESIGN.md`                              | Medium   | Accept      | `requirements.md` 7.6, 7.7; `design.md` bản đồ hình thức; R7-01; R7-02                              |
| 24  | Thuê bao quá hạn biến mất khỏi mọi danh sách; không xem được hộ theo gói            | Medium   | Accept      | `requirements.md` 6.1; R6-01; R7-02                                                                 |
| 25  | Bị từ chối mà nông hộ không được báo lý do                                          | Medium   | Accept      | `requirements.md` 4.8; R4-01; R4-02                                                                 |
| 26  | Cột `sortOrder`, `updatedById` và phép đo p95 không cần thiết                       | Medium   | Accept      | `design.md` Data Models; `requirements.md` 9.3; R1-01                                               |
| 27  | "1 lượt miễn phí" chưa hỏi lại nghĩa là 1 hỏi và 1 quét                             | High     | Reject      | Người dùng đã duyệt cách hiểu này trước khi lập spec                                                |
| 28  | Service worker trả shell cũ cho `/admin` sau deploy                                 | Medium   | Reject      | Chỉ xảy ra khi bỏ chunk admin khỏi precache; nay chunk vẫn được tải trước cùng shell                |
| 29  | Bỏ TTS tự host khỏi phép đếm, gộp với trần 400 lượt cũ                              | Medium   | Reject      | Đếm chung đơn giản hơn; trần cũ vẫn cần khi công tắc tắt                                            |
