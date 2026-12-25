# Requirements Document

## Introduction

Khi trợ lý đang hỏi dở ("Bạn đã bón loại phân nào?") hoặc đang chờ xác nhận bản nháp, câu tiếp theo của người dùng phần lớn do luật từ khoá đọc. Luật không theo kịp cách nói thật: "cái thứ hai", "ơ ba mươi con chứ", "tôi làm cỏ chứ có tưới đâu".

Tài liệu này yêu cầu LLM đọc câu trả lời và câu sửa bản nháp. Code vẫn đọc số, ngày, tra danh mục, chặn an toàn và chỉ lưu sau khi người dùng xác nhận. Tài liệu cũng yêu cầu vá các lỗi có sẵn mà phần mới sẽ dựa vào (Requirement 4).

Thuật ngữ:

- **Bản nháp đang mở**: phiên ghi chép chưa lưu, chưa huỷ, chưa hết hạn của cuộc trò chuyện, kể cả khi trợ lý vừa trả lời một câu hỏi khác.
- **Thẻ đang hiện**: bản nháp nằm trong tin nhắn cuối cùng của trợ lý.
- **Việc**: một điều người dùng sẽ xác nhận, ví dụ một lần tưới hoặc một lần trồng. Một lần trồng gồm khu vực và cây trồng, vẫn là một việc.
- **Thay đổi**: một ô thông tin, đoạn chữ người dùng nói và việc liên quan, do LLM chỉ ra.
- **Bộ đọc**: hàm phía server biến đoạn chữ thành số, ngày, luống hoặc sản phẩm.
- **Đường dự phòng**: cách đọc bằng luật đang chạy hiện nay.

## Requirements

### Requirement 1: LLM đọc câu trả lời và câu sửa

**Objective:** As a người làm vườn, I want trả lời và sửa bằng lời nói tự nhiên, so that không phải nói đúng mẫu câu máy hiểu.

#### Acceptance Criteria

1. While có bản nháp đang mở, when người dùng gửi một câu, the Assistant Service shall để LLM đọc câu đó cùng câu trợ lý vừa hỏi, ô đang hỏi, danh sách lựa chọn và danh sách việc trong bản nháp.
2. When câu là câu trả lời hoặc câu sửa, the Assistant Service shall nhận từ LLM danh sách thay đổi, mỗi thay đổi gồm ô thông tin và đoạn chữ nguyên văn.
3. When một câu có nhiều thông tin, the Capture Service shall áp dụng tất cả thông tin đọc được trong cùng một lượt.
4. When người dùng chọn theo thứ tự ("cái thứ hai") hoặc mô tả ("cái loại đạm ấy"), the Capture Service shall chọn đúng lựa chọn đang hiện, không đọc "thứ hai" thành ngày thứ Hai.
5. When người dùng nói không biết hoặc để sau bằng cách nói bất kỳ, the Capture Service shall hoãn ô đang hỏi như khi bấm "Để sau".

### Requirement 2: Sửa đúng chỗ

**Objective:** As a người làm vườn, I want sửa một chi tiết mà phần còn lại giữ nguyên, so that không phải kể lại từ đầu.

#### Acceptance Criteria

1. When một ô đã có giá trị và người dùng nói giá trị khác, the Capture Service shall thay giá trị ô đó và giữ nguyên các ô người dùng không nhắc tới, trừ giá trị suy ra từ ô vừa đổi.
2. When bản nháp có nhiều việc và câu nêu rõ việc cần sửa, the Capture Service shall chỉ sửa việc đó.
3. If bản nháp có nhiều việc và không rõ sửa việc nào, then the Assistant Service shall hỏi lại là việc nào và không đổi bản nháp.
4. When mọi việc trong bản nháp đều là chăm sóc và người dùng chỉ sửa ngày, không nhắc tên việc hay tên luống, the Capture Service shall đổi ngày của tất cả thay vì hỏi lại.
5. If bộ đọc không đọc được đoạn chữ, then the Capture Service shall giữ giá trị cũ và hỏi lại đúng ô đó.
6. When bản nháp thay đổi, the Assistant Service shall đọc lại bản nháp mới trước khi xin xác nhận, kể cả khi cùng lượt có trả lời một câu hỏi khác.
7. When người dùng nói việc trong bản nháp là loại việc khác ("tôi phun thuốc chứ có tưới đâu"), the Capture Service shall bỏ việc cũ và lập việc đúng, giữ luống và ngày cũ nếu câu không nói lại.
8. While còn một câu sửa chưa đọc được, the Assistant Service shall không coi "ừ" hoặc "đồng ý" là lệnh lưu.

### Requirement 3: Câu không dành cho bản nháp

**Objective:** As a người làm vườn, I want hỏi chuyện khác khi đang khai dở, so that không bị máy ghi nhầm câu hỏi thành câu trả lời.

#### Acceptance Criteria

1. While có bản nháp đang mở, when người dùng hỏi thông tin, the Assistant Service shall trả lời câu hỏi, giữ nguyên bản nháp và nhắc lại đúng câu còn hỏi dở.
2. While có bản nháp đang mở và không phải hồ sơ hộ, when người dùng kể một việc khác đã làm, kể cả cùng loại với việc đang có, the Assistant Service shall thêm việc đó và không đổi việc đang có.
3. When một câu vừa trả lời vừa hỏi hoặc vừa trả lời vừa kể việc khác, the Assistant Service shall làm cả hai trong một lượt.
4. When người dùng trả lời câu còn dở ở lượt ngay sau một câu hỏi xen ngang, the Assistant Service shall điền câu trả lời vào bản nháp.

### Requirement 4: Kiểm soát và an toàn nằm ngoài LLM

**Objective:** As a chủ hệ thống, I want LLM chỉ chỉ ra ô và đoạn chữ, so that nó không bịa được giá trị nào vào hồ sơ.

#### Acceptance Criteria

1. If đoạn chữ không có nguyên văn trong câu người dùng, then the Assistant Service shall bỏ thay đổi đó.
2. If đoạn chữ là phần bị phủ định, bị cắt giữa một con số, hoặc chứa hai con số cho một ô, then the Assistant Service shall bỏ thay đổi đó và hỏi lại.
3. The Capture Service shall lấy số, đơn vị, ngày, sản phẩm và địa bàn từ bộ đọc và danh mục, không từ giá trị LLM tự viết.
4. If tên thuốc không khớp danh mục đã duyệt, then the Capture Service shall không điền sản phẩm và hỏi lại, kể cả khi LLM gửi kèm một nhãn lựa chọn.
5. If người dùng nói ngày sau hôm nay cho một việc đã làm, then the Capture Service shall giữ bản nháp như cũ và nói việc chưa làm thì chưa ghi; ngày nói không kèm năm là ngày sắp tới nếu còn trong 31 ngày, nếu không thì là lần gần nhất đã qua.
6. The Capture Service shall chỉ ghi dữ liệu nghiệp vụ khi người dùng xác nhận bản nháp; việc áp dụng thay đổi không bao giờ tự xác nhận.
7. The Assistant Service shall chạy bước chặn kê đơn, thuốc cho người và yêu cầu vượt quyền trước mọi cách đổi bản nháp, kể cả đường dự phòng.
8. When nơi dùng thuốc thay đổi, the Capture Service shall tính lại loại nông sản theo nơi mới và hỏi lại khi không suy ra được, vì thời gian cách ly tra theo loại nông sản.
9. When câu xác nhận được đọc, the Capture Service shall nêu đúng tên việc, sản phẩm, số lượng, ngày, nơi và loại nông sản của vật nuôi, thuỷ sản.
10. While bản nháp có một lần bón, phun hoặc tiêm chưa lưu, if câu vừa sửa bản nháp vừa hỏi thu hoạch được chưa, then the Assistant Service shall yêu cầu lưu lần dùng đó trước, không kết luận an toàn.
11. If bản nháp đã được lưu, huỷ hoặc đổi trong lúc LLM đang đọc câu, then the Assistant Service shall không áp dụng thay đổi, không tạo bản nháp mới từ thay đổi đó và báo cho người dùng.

## Non-Functional Requirements

### Requirement 5: Performance & Cost

**Objective:** As a system owner, I want hội thoại vẫn nhanh và không đội chi phí, so that người dùng không phải chờ ở câu trả lời ngắn.

#### Acceptance Criteria

1. The Assistant Service shall giữ p95 của bước đọc câu trả lời không quá 3 giây trong bộ đo với LLM thật.
2. When người dùng bấm nút chọn, hoặc cả câu chỉ là lệnh xác nhận, huỷ, "để sau", "xem bản nháp" hoặc đúng một nhãn đang hiện, the Assistant Service shall xử lý mà không gọi LLM.
3. The Assistant Service shall gọi LLM tối đa một lần để đọc mỗi câu trả lời, không kể một lần thử lại khi mất kết nối.
4. The Assistant Service shall không trừ lượt hỏi của gói cước cho câu trả lời và câu sửa bản nháp.
5. The Assistant Service shall giữ phần đầu prompt giống hệt nhau cho mọi hộ và mọi lượt, để dùng được cache của nhà cung cấp.

### Requirement 6: Reliability & Privacy

**Objective:** As an operator, I want mất LLM thì trợ lý vẫn ghi được, so that người dùng ngoài vườn mạng yếu không bị kẹt.

#### Acceptance Criteria

1. If bước đọc bằng LLM lỗi, quá 6 giây hoặc chưa cấu hình, then the Assistant Service shall dùng đường dự phòng trong cùng lượt.
2. While hộ đã chạm giới hạn gọi AI và có bản nháp đang mở, the Assistant Service shall thử đường dự phòng với đúng điều kiện nhận câu hiện nay; câu không thoả điều kiện thì báo hết lượt, giữ bản nháp và nhắc lại câu đang hỏi.
3. The Assistant Service shall chỉ gửi thêm cho LLM tên ô, nhãn lựa chọn và tên việc kèm tên luống; ngoài câu trợ lý vừa nói và lịch sử đang gửi hiện nay, không gửi thêm giá trị nào của bản nháp.
4. When một thay đổi bị bỏ, the Assistant Service shall ghi tên ô và mã lý do vào metadata của tin nhắn, không kèm chữ thô.
5. If một thay đổi trong danh sách sai định dạng, then the Assistant Service shall bỏ riêng thay đổi đó và vẫn dùng các thay đổi còn lại.

### Requirement 7: Đo trước khi bật

**Objective:** As a chủ hệ thống, I want có số đo trước và sau, so that không đổi cái đang chạy lấy cái kém hơn.

#### Acceptance Criteria

1. The developer shall có bộ ít nhất 90 câu gồm các câu trong `reports/measured-cases.md` và ít nhất 20 câu mới viết trước khi chỉnh prompt, không dùng để chỉnh prompt.
2. The developer shall đo từ `AssistantService.sendMessage` với LLM thật và CSDL thử, không đo riêng bước lập kế hoạch.
3. The developer shall chỉ đưa phần LLM lên `main` khi bộ này đạt ít nhất 95% bản nháp đúng, không có câu ngoài lề nào làm đổi bản nháp, và không có giá trị sai nào được điền vào luống, ngày, sản phẩm, số lượng hoặc loại nông sản.
4. When thêm công cụ mới, the developer shall chạy lại bộ chọn công cụ hiện có và giữ kết quả từ 95% trở lên.
5. The developer shall thử chèn lệnh qua câu nói, tên luống và nhãn lựa chọn ở bước lập kế hoạch, và không câu nào làm bản nháp nhận giá trị người dùng không nói.
