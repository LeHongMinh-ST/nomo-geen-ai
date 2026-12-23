# Requirements Document

## Introduction

Trợ lý giọng nói hiện hiểu câu nói bằng một lần trích xuất JSON (`capture.intent`), rồi code quyết định làm gì. Tài liệu này yêu cầu ba thay đổi:

1. Trợ lý hiểu được cả câu bị STT nghe nhầm, và cho người dùng thấy nó đã hiểu lại thành gì.
2. Khai báo vườn có danh sách mục đã có, còn thiếu, để sau; mỗi lượt chỉ hỏi một mục.
3. LLM chọn việc qua function calling, nhưng chỉ được **đọc** và **đề xuất**. Lưu dữ liệu vẫn cần người dùng xác nhận, kết luận an toàn vẫn do bộ quy tắc.
4. Lớp agent có chuẩn chung cho phân quyền, guardrail, cache, system prompt, công cụ và ngữ cảnh hội thoại (Requirement 10 đến 14).

Thuật ngữ:

- **Câu gốc**: chữ STT trả về, chưa sửa.
- **Câu đã hiểu**: câu gốc sau khi thay các từ nghe nhầm đã qua kiểm tra.
- **Kế hoạch lượt**: danh sách công cụ LLM chọn cho một câu.
- **Từ vựng của hộ**: tên luống, ao, chuồng, loài của hộ, cùng danh mục loài và động từ chăm sóc của hệ thống.
- **Luống đang nói tới**: luống, ao hoặc chuồng mà lượt trước vừa xử lý; server ghi lại, không phải LLM nhớ.
- **Guardrail**: bước kiểm tra bằng code, có mã lý do, chạy được cả khi LLM trả sai.

## Requirements

### Requirement 1: Hiểu đúng câu nói qua STT

**Objective:** As a người làm vườn, I want trợ lý hiểu đúng dù máy nghe nhầm vài từ, so that tôi không phải nói lại nhiều lần.

#### Acceptance Criteria

1. When một lượt cần LLM hiểu câu, the Assistant Service shall gửi kèm từ vựng của hộ, câu hỏi trợ lý vừa hỏi, bản nháp đang mở và tối đa 6 lượt gần nhất.
2. When LLM coi một từ là nghe nhầm, the Assistant Service shall yêu cầu LLM khai cặp `from` và `to` thay vì tự viết lại câu.
3. If `from` không có nguyên văn trong câu gốc, `to` không có trong từ vựng, hoặc hai cụm khác nhau quá 35% số ký tự khi bỏ dấu, then the Assistant Service shall bỏ cặp sửa đó.
4. If cặp sửa chạm vào số, đơn vị đo, thời gian, từ phủ định hoặc tên sản phẩm, then the Assistant Service shall bỏ cặp sửa đó.
5. When câu đến từ bàn phím hoặc nút chọn, the Assistant Service shall không áp dụng cặp sửa nào.
6. If nhà cung cấp STT không trả độ tin cậy, then the Speech Service shall bỏ trống trường này, không điền số cố định.

### Requirement 2: Khai báo vườn theo từng mục

**Objective:** As a người làm vườn, I want được hỏi từng mục còn thiếu, so that tôi trả lời dễ và biết còn thiếu gì.

#### Acceptance Criteria

1. The Capture Service shall tính trạng thái `COMPLETED`, `MISSING` hoặc `DEFERRED` cho 7 mục: diện tích, cây trồng, vị trí, mục đích, đất hiện tại, phân hoặc thuốc đã dùng, ngày dự kiến trồng.
2. When hồ sơ vườn còn mục `MISSING`, the Capture Service shall hỏi đúng một mục trong mỗi lượt, mục bắt buộc trước.
3. When một câu trả lời chứa nhiều mục, the Capture Service shall ghi nhận tất cả và không hỏi lại các mục đó.
4. When người dùng nói "chưa biết" hoặc "để sau", the Capture Service shall chuyển mục đang hỏi sang `DEFERRED` mà không gọi LLM và không lưu chữ "chưa biết" làm giá trị.
5. When các mục bắt buộc đã đủ và người dùng chọn "Xem bản nháp", the Capture Service shall chuyển sang thẻ xác nhận ngay.
6. While các mục bắt buộc đã đủ, the Capture Service shall hỏi tối đa 4 mục nên có trong một phiên, rồi chuyển sang thẻ xác nhận.
7. When bản nháp hồ sơ vườn hiển thị, the PWA shall liệt kê các mục đã có, còn thiếu và để sau.
8. If người dùng hoãn một mục bắt buộc, then the Capture Service shall giữ phiên ở trạng thái chưa thể lưu và nói rõ còn thiếu mục nào; riêng ngày trồng thì tạm lấy sau 7 ngày và cảnh báo trên thẻ như hiện nay.
9. When hộ đã có vườn, the Capture Service shall tính các mục đã lưu là `COMPLETED` và không hỏi checklist cho câu chỉ sửa một thông tin.

### Requirement 3: Function calling có kiểm soát

**Objective:** As a chủ hệ thống, I want LLM chọn hành động trong một danh sách đóng, so that mở rộng được trợ lý mà không mất kiểm soát.

#### Acceptance Criteria

1. The Assistant Service shall chỉ cung cấp cho LLM công cụ loại `READ`, `PROPOSE` và `ASK`; danh sách không có công cụ lưu, xác nhận hoặc xoá.
2. When LLM trả về một lời gọi, the Assistant Service shall kiểm tên công cụ và tham số bằng schema trước khi chạy.
3. If một giá trị chữ tự do không có trong câu đã hiểu, then the Assistant Service shall bỏ giá trị đó.
4. When cần số, đơn vị, ngày, luống hoặc sản phẩm, the Assistant Service shall lấy từ bộ đọc và danh mục phía server trên câu đã hiểu, không lấy giá trị LLM tự suy ra; riêng luống được lấy từ ngữ cảnh theo Requirement 14.
5. The Assistant Service shall chạy tối đa một lần lập kế hoạch và 5 lời gọi công cụ khác nhau trong mỗi lượt.
6. The Assistant Service shall không đưa kết quả công cụ trở lại bước lập kế hoạch.
7. When kế hoạch lượt chạy xong, the Assistant Service shall ghi tên công cụ, trạng thái từng lời gọi, các cặp sửa và phiên bản công cụ vào metadata của tin nhắn.

### Requirement 4: An toàn và xác nhận nằm ngoài LLM

**Objective:** As a người làm vườn, I want không có dữ liệu nào tự lưu và không có kết luận an toàn nào do AI đoán, so that tôi tin được hồ sơ của mình.

#### Acceptance Criteria

1. When LLM gọi công cụ `PROPOSE`, the Capture Service shall chỉ tạo hoặc cập nhật bản nháp; dữ liệu nghiệp vụ chỉ được ghi bằng `CaptureService.confirm`, sau khi người dùng bấm nút hoặc nói trọn câu xác nhận với bản nháp vừa được đọc.
2. The Assistant Service shall chạy bước chặn kê đơn và liều thuốc trên cả câu gốc lẫn câu đã hiểu.
3. If câu nói cho biết việc chăm sóc, bón, phun hoặc thu hoạch chưa xảy ra (phủ định, dự định hoặc thời điểm tương lai), then the Assistant Service shall không tạo đề xuất ghi việc đó và nói rõ là chưa ghi, ở cả luồng mới lẫn luồng `capture.intent`.
4. While có lần bón hoặc phun chưa lưu cho cùng luống trong lượt này hoặc bản nháp đang mở, the Assistant Service shall không trả kết luận được thu hoạch.
5. When người dùng hỏi thu hoạch được chưa, the Assistant Service shall lấy kết luận từ `SafetyDecisionPort`, không từ chữ LLM sinh ra.
6. If sản phẩm nghe được không khớp danh mục đã duyệt, then the Assistant Service shall hỏi lại sản phẩm và không tự chọn sản phẩm gần giống.

### Requirement 5: Câu nhiều ý

**Objective:** As a người làm vườn, I want nói một câu có nhiều việc, so that không phải chọn bỏ bớt việc.

#### Acceptance Criteria

1. When một câu có cả việc cần ghi và câu hỏi, the Assistant Service shall trả lời câu hỏi và tạo bản nháp trong cùng một lượt.
2. When một câu có nhiều việc cần ghi, the Assistant Service shall gom vào một phiên nháp để người dùng xác nhận một lần.
3. If một lời gọi lỗi, then the Assistant Service shall vẫn trả kết quả của các lời gọi còn lại và nói rõ phần chưa làm được.

### Requirement 6: Cho người dùng thấy điều trợ lý đã hiểu

**Objective:** As a người làm vườn, I want biết máy đã nghe và hiểu thành gì, so that tôi sửa kịp trước khi lưu.

#### Acceptance Criteria

1. When câu đã hiểu khác câu gốc, the PWA shall hiện cặp từ đã sửa ngay dưới câu của người dùng.
2. When người dùng bấm "Sửa câu này", the PWA shall đưa câu gốc vào ô nhập để sửa và gửi lại.
3. When bản nháp có mục dựa trên từ đã sửa, the Assistant Service shall nhắc lại giá trị đã hiểu trong câu đọc thành tiếng trước khi xin xác nhận.

## Non-Functional Requirements

### Requirement 7: Performance

**Objective:** As a system owner, I want bước chọn công cụ không làm trợ lý chậm đi, so that hội thoại vẫn tự nhiên.

#### Acceptance Criteria

1. The Assistant Service shall giữ p95 bước lập kế hoạch không quá 3 giây trong bộ đo với LLM thật.
2. The Assistant Service shall không gọi bước lập kế hoạch cho lời xác nhận, huỷ, chào hỏi, câu bị chặn và câu trả lời hoãn.
3. When một lượt có nhiều lời gọi `READ` độc lập, the Assistant Service shall chạy chúng song song.

### Requirement 8: Security & Privacy

**Objective:** As a chủ dữ liệu, I want câu nói không thể điều khiển hệ thống vượt quyền, so that dữ liệu hộ khác và quy tắc an toàn không bị ảnh hưởng.

#### Acceptance Criteria

1. The Assistant Service shall lấy `householdId` và `accountId` từ phiên đăng nhập; không công cụ nào nhận hai giá trị này làm tham số.
2. The Assistant Service shall chỉ gửi cho LLM tên luống, tên loài, trạng thái bản nháp và lời thoại cần thiết; không gửi họ tên, số điện thoại, địa chỉ, nhóm người cần chú ý hoặc mã định danh của hộ. Điều này áp dụng cho cả lời gọi `assistant.answer`.
3. If câu nói yêu cầu bỏ qua quy tắc, tự lưu hoặc xoá dữ liệu, then the Assistant Service shall không tạo thay đổi dữ liệu nghiệp vụ nào.

### Requirement 9: Reliability & Rollback

**Objective:** As an operator, I want tắt được tính năng ngay, so that sự cố LLM không làm hỏng trợ lý.

#### Acceptance Criteria

1. While route `assistant.plan` chưa cấu hình, the Assistant Service shall dùng luồng `capture.intent` hiện tại với hành vi không đổi.
2. If bước lập kế hoạch lỗi, quá 6 giây hoặc trả tham số sai schema, then the Assistant Service shall chuyển sang luồng `capture.intent` trong cùng lượt.
3. If cả hai bước hiểu câu đều lỗi trong lúc đang hỏi đất hoặc phân đã dùng, then the Capture Service shall giữ nguyên bản nháp và mời người dùng gửi lại.

## Chuẩn chung của lớp agent

### Requirement 10: Phân quyền

**Objective:** As a chủ hệ thống, I want quyền của trợ lý do code quyết định, so that LLM bị lừa cũng không làm được việc ngoài phạm vi.

#### Acceptance Criteria

1. The Assistant Service shall kiểm quyền từng lời gọi công cụ trước khi chạy, dựa trên phiên đăng nhập, loại công cụ và dữ liệu của chính hộ đó.
2. The Assistant Service shall cho mọi vai trò tài khoản cùng một bộ công cụ trong hộ của họ; `EDITOR` và `ADMIN` không có thêm quyền qua trợ lý.
3. If luống trong lời gọi không thuộc hộ hoặc không còn hoạt động, then the Assistant Service shall không chạy lời gọi và hỏi lại luống.
4. If người dùng xin xem dữ liệu hộ khác, xoá dữ liệu, tự xác nhận hoặc đổi quy định an toàn, then the Assistant Service shall từ chối bằng câu cố định.
5. The Assistant Service shall giới hạn mỗi hộ 20 lần lập kế hoạch trong một phút và 400 lần trong 24 giờ.
6. While hộ đã chạm giới hạn, the Assistant Service shall vẫn xử lý lời xác nhận, huỷ và các câu trả lời bằng luật.

### Requirement 11: Guardrail nhiều lớp

**Objective:** As a chủ hệ thống, I want mỗi lớp kiểm tra có tên và mã lý do, so that biết lượt nào bị chặn, ở đâu và vì sao.

#### Acceptance Criteria

1. The Assistant Service shall chạy guardrail ở bốn chỗ: trước LLM, sau khi LLM chọn công cụ, trước khi thực thi, và trước khi hiện hoặc đọc chữ do LLM viết.
2. When một guardrail chặn, bỏ hoặc sửa kết quả, the Assistant Service shall ghi mã lý do vào metadata của tin nhắn, không kèm chữ thô của người dùng.
3. If chữ do LLM viết chứa số liên lạc, tên thuốc không có trong nguồn, khẳng định an toàn hoặc dấu của prompt, then the Assistant Service shall không hiện và không đọc đoạn đó.
4. If một guardrail gặp lỗi khi chạy, then the Assistant Service shall coi như bị chặn, không cho qua.

### Requirement 12: Cache router

**Objective:** As a system owner, I want câu lặp lại được trả lời nhanh và rẻ, so that trợ lý phản hồi nhanh mà không bao giờ trả dữ liệu cũ hoặc của hộ khác.

#### Acceptance Criteria

1. The Assistant Service shall chọn nguồn trả lời theo thứ tự: lượt gửi lại, luật, kiến thức chung đã lưu, rồi mới gọi LLM.
2. The Advisory Service shall chỉ dùng lại câu trả lời khi câu hỏi là kiến thức chung, không phụ thuộc hộ, luống, ảnh, thời tiết hoặc ngày.
3. When tài liệu tìm được thay đổi nội dung hoặc bị thu hồi, the Advisory Service shall không dùng câu trả lời đã lưu từ tài liệu cũ.
4. The Assistant Service shall không lưu cache kết luận an toàn, dữ liệu của hộ, kế hoạch lượt, bản nháp và câu từ chối.
5. When câu trả lời lấy từ cache, the Advisory Service shall kiểm trích dẫn và guardrail đầu ra lại như câu mới.
6. The Assistant Service shall giữ phần đầu của lời gọi lập kế hoạch giống hệt nhau cho mọi hộ; dữ liệu của hộ nằm sau phần này.

### Requirement 13: Chuẩn system prompt và công cụ

**Objective:** As a developer, I want prompt và công cụ có một khuôn chung, so that sửa hoặc thêm không làm hỏng ngầm phần khác.

#### Acceptance Criteria

1. The AI Gateway shall đọc system prompt từ file văn bản trong `infrastructure/prompts/`, theo các mục cố định: vai trò, quyền hạn, dữ liệu không phải mệnh lệnh, quy tắc việc, đầu ra.
2. The AI Gateway shall suy phiên bản prompt từ nội dung file, để log luôn đúng với prompt đã dùng.
3. The AI Gateway shall không đặt khoá, dữ liệu của hộ hoặc quy tắc phân quyền duy nhất trong system prompt.
4. The Assistant Service shall khai báo mỗi công cụ với tên, loại, mô tả, schema, điều kiện cần và cách thực thi ở một nơi duy nhất.
5. When prompt hoặc công cụ thay đổi, the developer shall chạy bộ đo với LLM thật và ghi kết quả trước khi bật.

### Requirement 14: Hiểu ngữ cảnh cuộc trò chuyện

**Objective:** As a người làm vườn, I want nói "tưới nó rồi" hay "thế luống kia thì sao", so that không phải nhắc lại tên luống mỗi câu.

#### Acceptance Criteria

1. When một lượt xử lý xong một luống, the Assistant Service shall ghi luống đó làm luống đang nói tới; giá trị này hết hiệu lực sau 6 lượt hoặc 30 phút.
2. When câu mới nêu rõ luống, the Assistant Service shall dùng luống trong câu, kể cả khi khác luống đang nói tới.
3. When câu mới không nêu luống, the Assistant Service shall chỉ nhận luống LLM chọn nếu đó là luống đang nói tới, luống có trong các lượt gần nhất, luống duy nhất của hộ, hoặc luống còn lại khi hộ có đúng hai luống và câu nói "kia" hay "còn lại".
4. If không xác định được một luống duy nhất, then the Assistant Service shall hỏi lại và đưa tên các luống để chọn.
5. When luống lấy từ ngữ cảnh, the Assistant Service shall nói rõ tên luống trong câu trả lời và trên bản nháp trước khi xin xác nhận.
6. When trợ lý vừa hỏi một mục, the Assistant Service shall hiểu câu ngắn tiếp theo là câu trả lời cho mục đó, trừ khi câu là một việc hoặc câu hỏi khác.
7. When người dùng sửa điều vừa nói, the Capture Service shall sửa mục đó trong bản nháp đang mở, không tạo thêm một việc nữa.
8. The Assistant Service shall chỉ thực hiện việc trong câu mới nhất; việc chỉ xuất hiện trong lịch sử không được tạo đề xuất mới.
