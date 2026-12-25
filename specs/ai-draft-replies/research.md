# Research & Design Decisions

## Summary

- **Feature**: `ai-draft-replies`
- **Discovery Scope**: Extension
- **Key Findings**:
  - LLM chỉ đúng ô và đúng đoạn chữ ở gần như mọi lượt đo, kể cả bản nháp nhiều việc và câu vừa sửa vừa kể việc khác.
  - Hàm điền hiện có không dùng lại được cho câu sửa: nó cần từ báo sửa, ô còn trống hoặc ô đang hỏi. Phải đặt giá trị thẳng bằng các bộ đọc nhỏ.
  - Có sáu lỗi đang chạy trên `main` mà phần mới sẽ dựa vào. Phải vá trước.

## Evidence Summary

- **Codebase Scout**: Required
  - Result: đọc luồng gửi tin của trợ lý, bước lập kế hoạch, phiên capture và hàm điền bản nháp trên commit `d732de1`.
  - Relevant files/modules: xem bảng Codebase Scout.
  - Existing patterns/contracts: LLM chỉ chọn công cụ và trích lời; server kiểm lời trích bằng `checkHeard` và `supportedBy`; chỉ `confirm` mới ghi dữ liệu.
  - Tests or checks affected: `assistant-tools.spec.ts` và `plan-turn.spec.ts` đang chốt 16 công cụ; `assistant.service.spec.ts`; `capture-draft-builder.spec.ts`; `capture-support.spec.ts`; các test CSDL của capture.
- **External / Current Research**: Skipped
  - Skip rationale: không đổi nhà cung cấp, model hay cách gọi. Hành vi được đo trực tiếp bằng model đang cấu hình ngày 2026-12-25.
- **Selected Decision**:
  - Decision: thêm một công cụ `update_draft` vào bước lập kế hoạch đang có; server đặt từng ô bằng bộ đọc nhỏ có sẵn trên đúng đoạn chữ LLM trích.
  - Why it fits the current codebase: không thêm lời gọi LLM, không thêm bảng, dùng lại các hàm đọc số, ngày, luống và danh mục.
- **Rejected Alternatives**:
  - Xoá ô rồi gọi lại `applyClarificationReply`: chạy thử thấy hỏng ở ngày tưới, ngày thu hoạch, loại việc, số cây, loại đất và mục đích.
  - Một lời gọi LLM riêng cho câu trả lời: câu vừa trả lời vừa hỏi sẽ cần hai lời gọi và một bước phân loại đứng trước.
  - LLM trả thẳng số và ngày đã chuẩn hoá: ngày phun sai sẽ làm sai thời gian cách ly, mà không có gì để đối chiếu.
  - Lưu thay đổi đang chờ sau câu "Bạn muốn sửa việc nào?": cần thêm trạng thái, phiên bản và nút bấm. Ghép câu trước với câu trả lời cho cùng kết quả ở 8/8 lượt đo.
- **Remaining Gaps / Questions**:
  - Phép đo dùng bản thử của các quy tắc server, chưa đi hết luồng thật; R7-01 đo lại từ `sendMessage`.
  - Chưa đo ô hồ sơ hộ, việc trong lịch, đơn vị vùng miền và giọng nói thật.
  - Các câu do người viết spec soạn, chưa phải câu nông dân nói thật.
  - "Dùng thuốc trừ sâu Regent năm lít" là câu trả lời bình thường nhưng bị bước chặn kê đơn từ chối. Chặn thừa thì an toàn, nên spec này không nới; R7-01 ghi lại tần suất.
- **Downstream Task & Test Implications**:
  - Task implication: R4-01 vá lỗi có sẵn, làm trước và đưa lên được độc lập.
  - Test/verification implication: bộ câu ở `reports/measured-cases.md` là bộ dev; thêm ít nhất 20 câu giữ lại.

## Codebase Scout

| Area                            | Finding                                                                                                                                        | Evidence / Path                                                                                         | Implication                                         |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Điểm vào                        | `sendMessage` có ba lối bỏ qua LLM khi có bản nháp: `fixing`, `directCapture`, `tellsScale`; lối `fixing` đổi bản nháp trước bước chặn an toàn | `packages/server/src/modules/assistant/application/assistant.service.ts:384-464`                        | Ba lối này thành đường dự phòng, đứng sau bước chặn |
| Lối nhanh                       | `isSoftDeferReplyText` và `isReviewReplyText` tìm cụm từ ở bất kỳ đâu: "không biết mai có mưa không nhỉ" bị coi là để sau                      | `packages/server/src/modules/capture/domain/household-planner.ts:20-75`                                 | Lối nhanh phải khớp trọn câu                        |
| Bản nháp đang hiện              | `draftOnScreen` chỉ nhận khi tin cuối là thẻ hoặc câu hỏi                                                                                      | `packages/server/src/modules/assistant/application/draft-command.ts:18`                                 | Trả lời và sửa phải tìm theo phiên còn mở           |
| Thêm việc                       | `submitTurn` bỏ việc mới khi cùng `intent` với việc đang mở, và đọc cả câu vào bản nháp cũ trước                                               | `packages/server/src/modules/capture/application/capture.service.ts:1309-1360`                          | Cần nhánh riêng cho kết quả từ LLM                  |
| Ghép câu trả lời                | Khi vừa trả lời vừa có bản nháp, `answer` lấy chữ của câu trả lời nên bản nháp không được đọc                                                  | `packages/server/src/modules/assistant/application/assistant-plan-runner.ts:946`                        | Đổi thứ tự ghép                                     |
| Chốt thu hoạch                  | Chỉ nhìn việc phun trong `extraction.items` và luống cũ của bản nháp                                                                           | `assistant-plan-runner.ts:655-690`                                                                      | Phải tính cả `update_draft`                         |
| Thoát sớm                       | `ask` và `needsUnitChoice` trả lời ngay, bỏ mọi phần khác                                                                                      | `assistant-plan-runner.ts:613-655`                                                                      | Áp dụng thay đổi trước                              |
| "ừ" sau "Bạn muốn sửa chỗ nào?" | Được đọc là lệnh lưu, vì trạng thái chờ sửa được coi như thẻ xác nhận                                                                          | `assistant.service.ts:388`                                                                              | Vá ở R4-01                                          |
| Ngày đã làm                     | "ngày 30/12" nói ngày 25/12/2026 thành 30/12/2025; "thứ hai tuần trước" thành hai tuần trước; "mùng 3 tháng trước" thành ba tháng trước        | `packages/server/src/modules/capture/application/drafting/capture-support.ts:809`, `:924`               | Vá ở R4-01                                          |
| Câu xác nhận                    | Bản nháp phun 5 kg và 50 kg đọc giống hệt nhau; tiêm bị đọc là "phun thuốc"                                                                    | `capture-support.ts:357`                                                                                | Vá ở R4-01                                          |
| Loại nông sản                   | Đổi luống nhưng giữ `outputType` cũ                                                                                                            | `packages/server/src/modules/capture/application/drafting/capture-draft-builder.ts:480-525`, `:655-695` | Vá ở R4-01                                          |
| Giới hạn AI                     | 200 lời gọi mỗi hộ trong 24 giờ, chỉ khi bật `QUOTA_ENFORCED`                                                                                  | `packages/server/src/platform/ai-gateway/application/model-router.service.ts:43`                        | Có bản nháp thì rẽ sang đường dự phòng              |

## Research Log

### Phép đo 1 ngày 2026-12-25: LLM có đọc được không

- **Cách đo**: 34 câu, 6 lượt mỗi câu, model và system prompt đang chạy, thêm một công cụ. Script thử nhãn lựa chọn trước, đoạn chữ sau, và thêm chữ "không phải" khi không đọc được ngày.
- **Kết quả**: luật hiện nay 21/34 câu; LLM 196/204 lượt. 8 lượt hỏng do bộ đọc diện tích.
- **Giới hạn**: hai mẹo trên không được ghi trong bản spec đầu, nên con số này không chứng minh cho thiết kế đầu. Phép đo 2 thay cho nó.

### Phép đo 2 ngày 2026-12-25: thiết kế hiện tại

- **Cách đo**: 40 câu, 4 lượt mỗi câu, chọn từ các tình huống khó mà ba người soi nêu ra. Chấm cả ô, giá trị sau bộ đọc, số thứ tự việc và công cụ đi kèm. Tám câu lần đầu dùng ở lượt đo này.
- **Kết quả**: 159/160 lượt đúng. Lượt sai là bỏ sót ngày trong "phân đạm, bón từ hôm kia lận"; không có giá trị sai nào được điền. Trung vị 1,2 giây, p95 2,4 giây.
- **Điều rút ra**:
  - Bước chặn phủ định và cắt số phải so chữ có dấu. So không dấu thì "bón năm cân" bị hiểu là "bốn năm cân".
  - LLM bỏ việc cũ và lập việc đúng cho "tôi phun thuốc AbaGreen chứ có tưới đâu" ở 4/4 lượt.
  - Câu không rõ việc nào ("nhầm, hôm qua") LLM để trống số thứ tự ở 4/4 lượt.

## Design Decisions

### Decision: Đặt từng ô bằng bộ đọc nhỏ

- **Context**: Hàm điền hiện có gộp nhiều nhánh theo ô còn thiếu, nên cùng một đoạn chữ có lúc đọc được, có lúc không.
- **Selected Approach**: Mỗi cặp loại bản nháp và ô có một bộ đọc và danh sách khoá được ghi. Làm trên bản sao, hỏng thì bỏ bản sao.
- **Rationale**: Điền và sửa đi cùng một đường, dễ test từng dòng.
- **Status**: Proposed
- **Trade-offs**: Hàm điền cũ còn nguyên cho đường dự phòng, nên có hai nơi đặt giá trị cho tới bước 3 của lộ trình.

### Decision: Không dùng giá trị LLM tự chuẩn hoá

- **Selected Approach**: Bộ đọc không hiểu thì hỏi lại đúng ô.
- **Status**: Proposed
- **Follow-up**: Nếu bộ đo cho thấy trên 5% câu có đoạn trích đúng mà bộ đọc không hiểu, xem lại quyết định này.

### Decision: Vá lỗi có sẵn ở hàm dùng chung

- **Selected Approach**: Sửa ngày, loại nông sản và câu xác nhận ngay trong hàm gốc, để cả đường dự phòng cũng đúng.
- **Status**: Proposed

## Risks & Mitigations

- Thêm công cụ làm giảm độ chính xác chọn công cụ cũ: chạy lại bộ 160 lượt, chặn khi dưới 95%.
- Câu trả lời ngắn chậm thêm 1 đến 2 giây ở phần khai báo vườn: giữ lối nhanh cho nút bấm và câu trùng nguyên nhãn.
- Thêm việc cùng loại làm ghi trùng: so loại việc và nơi trước khi thêm, và người dùng vẫn phải xác nhận.

## References

- `reports/red-team-report.md`: 30 góp ý của ba người soi và cách xử lý.
- `reports/measured-cases.md`: toàn bộ câu đã đo.
