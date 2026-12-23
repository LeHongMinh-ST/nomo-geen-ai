# Research & Design Decisions

## Summary

- **Feature**: `voice-tool-orchestration`
- **Discovery Scope**: Extension
- **Key Findings**:
  - Function calling của `deepseek-flash` chọn đúng công cụ cho 12/12 câu đã đi qua TTS và STT thật khi được cho biết từ vựng của hộ.
  - Chỉ prompt là không đủ. Phép đo thứ hai có 5 lỗi mà server phải chặn, gồm một câu phủ định bị hiểu thành việc đã làm.
  - Hệ thống đã có gần đủ phần thực thi. Phần thiếu là bước chọn công cụ, bước kiểm chứng lời nghe và checklist từng mục.

## Evidence Summary

- **Codebase Scout**: Required
  - Result: đọc luồng trợ lý, capture, safety, speech, AI gateway và PWA.
  - Relevant files/modules: xem bảng Codebase Scout.
  - Existing patterns/contracts: ports và adapters cho AI, bản nháp có provenance, chỉ `confirm` mới ghi dữ liệu.
  - Tests or checks affected: `planned-garden.integration.spec.ts`, `assistant.service.spec.ts`, golden eval, `ProposalCard.test.ts`.
- **External / Current Research**: Required
  - Result: đọc tài liệu chính thức của DeepSeek ngày 2026-12-23.
  - Primary sources: mục References.
  - Current constraints or best practices: STT không có tham số từ vựng hay độ tin cậy; function calling chạy được khi tắt suy luận; strict mode còn Beta.
- **Selected Decision**:
  - Decision: một lần lập kế hoạch bằng function calling mỗi lượt, server kiểm chứng rồi ánh xạ sang `ExtractedIntent` đang có.
  - Why it fits the current codebase: thay đúng một điểm gọi `ai.extract` trong `sendMessage`; capture, safety và care-planning giữ nguyên hợp đồng.
  - Why it fits current external constraints: STT không nhận từ vựng nên phải sửa lỗi nghe ở bước sau, nơi có ngữ cảnh của hộ.
- **Rejected Alternatives**:
  - Vòng lặp agent tự do: thêm 1 đến 2 giây mỗi vòng và để nội dung tài liệu tra cứu có thể kích hoạt công cụ.
  - Bảng luật ngữ âm tiếng Việt chạy trước LLM: "cải ngon" vừa là lỗi nghe vừa là câu đúng, luật không có ngữ cảnh sẽ sửa sai.
  - LLM viết lại cả câu: không biết nó đã đổi từ nào nên không kiểm được.
  - Chuyển sang framework agent: chưa cần, vì chỉ có một bước lập kế hoạch.
- **Remaining Gaps / Questions**:
  - Chưa có giọng nông dân thật, giọng địa phương và tiếng ồn ngoài vườn trong bộ đo.
  - Mỗi câu mới đo một lần, nên các tỷ lệ dưới đây chỉ chứng minh tính khả thi.
- **Downstream Task & Test Implications**:
  - Task implication: phải có hàm kiểm chứng thuần, viết trước khi nối vào trợ lý.
  - Test/verification implication: mỗi lỗi đo được dưới đây trở thành một test cố định.

## Codebase Scout

| Area                  | Finding                                                                        | Evidence / Path                                                                       | Implication                            |
| --------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- | -------------------------------------- |
| Điểm gọi LLM hiểu câu | Một nhánh cuối trong `sendMessage`, sau các bước chạy bằng luật                | `packages/server/src/modules/assistant/application/assistant.service.ts`              | Chỉ thay điểm này                      |
| Trích xuất hiện tại   | JSON theo prompt `openai-intent.v12`, 14 intent                                | `packages/server/src/modules/ai-gateway/infrastructure/openai-compatible.provider.ts` | Giữ làm đường dự phòng                 |
| Câu nhiều ý           | `mixedChoicePicker` bắt người dùng chọn một ý                                  | `assistant.service.ts`                                                                | Thay khi dùng kế hoạch lượt            |
| STT                   | Trả `text`, độ tin cậy cố định 0.8                                             | `deepseek.provider.ts`, `openai-compatible.provider.ts`                               | Bỏ số giả                              |
| Mục còn thiếu         | `FARM_PROFILE` chỉ bắt buộc tên vườn và vị trí; `missingRecommended` luôn rỗng | `packages/server/src/modules/capture/domain/draft-validator.ts`                       | Bổ sung checklist                      |
| Câu hỏi vườn          | Đất, phân đã dùng và ngày trồng bị hỏi chung một câu                           | `capture/application/drafting/capture-prompts.ts`                                     | Tách từng câu                          |
| Hoãn câu trả lời      | `isDeferReplyText`, `markSlotDeferred`, giới hạn số câu đã có cho hồ sơ hộ     | `capture/domain/household-planner.ts`                                                 | Dùng lại                               |
| Lưu dữ liệu           | Chỉ `confirm`, có transaction, khoá idempotency và `draftVersion`              | `capture/application/capture-confirm.ts`                                              | Giữ nguyên                             |
| Định tuyến AI         | Route thiếu thì báo lỗi rõ ràng; `rag.rerank` đã là route tuỳ chọn             | `ai-gateway/infrastructure/config/ai-routing.config.ts`                               | Dùng route làm công tắc                |
| Blast radius          | Đổi luồng trung tâm của trợ lý                                                 | `assistant.service.ts`, 1.758 dòng                                                    | Phải có đường lùi và so sánh trước/sau |

## External / Current Research

| Question                       | Source              | Finding                                                                               | Decision Impact          |
| ------------------------------ | ------------------- | ------------------------------------------------------------------------------------- | ------------------------ |
| Model nào hỗ trợ công cụ?      | Pricing, Tool Calls | `deepseek-flash` hỗ trợ; `tool_choice` có `none`, `auto`, `required` hoặc tên hàm     | Dùng `required`          |
| Có dùng được khi tắt suy luận? | Thinking Mode       | Có; `required` lại bị từ chối nếu bật suy luận                                        | Giữ `thinking: disabled` |
| Strict mode?                   | Tool Calls          | Beta, cần `/beta`, mọi trường phải `required`, không hỗ trợ `minLength` và `maxItems` | Đo trước khi chọn        |
| STT nhận từ vựng?              | ASR                 | Không có tham số ngôn ngữ hay từ khoá; chỉ trả `request_id`, `text`, `duration_ms`    | Sửa lỗi nghe sau STT     |
| Cache prompt?                  | Context Caching     | Tự bật theo phần đầu trùng nhau                                                       | Đặt phần tĩnh lên đầu    |

## Research Log

### Phép đo 1: câu đi qua TTS, tiếng ồn và STT thật

- **Context**: cần biết STT nghe sai kiểu gì và function calling có chịu được không.
- **Sources Consulted**: 12 câu tự soạn, đọc bằng `vieneu-v3-nano`, trộn nhiễu nâu, nhận dạng bằng `deepseek-asr`, model `deepseek-flash`, ngày 2026-12-23.
- **Findings**:

| Người dùng nói           | STT nghe                 |
| ------------------------ | ------------------------ |
| luống cải **ngọt**       | luống cải **ngon**       |
| **tưới** luống rau muống | **cười** luống rau muống |
| **dời** lịch             | **rời** lịch             |
| **Rau** muống            | **Giao** muống           |
| cá **rô** phi            | cá **dô** phi            |

- Function calling chọn đúng công cụ 12/12, cả strict và không strict.
- Thời gian một lần gọi: không strict 0,4 đến 1,7 giây; strict 0,6 đến 2,0 giây; trích xuất hiện tại 0,7 đến 1,7 giây.
- Câu "ngày mai phải làm gì" bị trích xuất hiện tại coi là `uncertain`; function calling chọn đúng `read_schedule`. Trong app, câu này đã có luật riêng xử lý trước.
- **Implications**: tốc độ ngang nhau; từ vựng của hộ là phần quyết định chất lượng.

### Phép đo 2: LLM có tự khai từ đã sửa không, và sai ở đâu

- **Context**: server chỉ kiểm được nếu LLM khai rõ đã đổi từ nào.
- **Sources Consulted**: 14 câu chữ, gồm câu bẫy, không strict.
- **Findings**: LLM khai đúng cặp sửa ở cả 5 câu nghe nhầm và không sửa câu "ăn ngon lắm". Thời gian 1,8 đến 2,4 giây khi chạy 14 yêu cầu cùng lúc. Các lỗi cần server chặn:

| Câu                                        | LLM trả về                                                | Luật chặn |
| ------------------------------------------ | --------------------------------------------------------- | --------- |
| hôm nay tôi **không** tưới luống rau muống | `propose_care_log` với `watering`                         | 4.3       |
| phun **a ba gờ rin**                       | sản phẩm "Abagrin", tên không có thật                     | 3.4, 4.6  |
| **chưa biết** (khi được hỏi về đất)        | `soil: "chưa biết"`                                       | 2.4       |
| **ba xào** trồng núa                       | sửa "ba xào" thành "cải bẹ xanh"                          | 1.3       |
| đất thịt, trước có bón phân chuồng         | tự điền `purpose: "rau cải và rau muống"` lấy từ bản nháp | 3.3       |
| câu phun thuốc và hỏi thu hoạch            | tham số không phải JSON hợp lệ                            | 9.2       |

- **Implications**: mọi giá trị phải có căn cứ trong câu nghe được; prompt không thay được kiểm chứng phía server.

### Phép đo 3: prompt chuẩn hóa và hội thoại nhiều lượt

- **Context**: cần biết prompt theo khuôn mới có giúp LLM hiểu ngữ cảnh không, và chỗ nào vẫn cần guardrail.
- **Sources Consulted**: `deepseek-flash`, 15 công cụ, tắt suy luận, `temperature: 0`, 12 yêu cầu cùng lúc, câu chữ tự soạn, ngày 2026-12-23. "Đúng" nghĩa là đúng công cụ, đúng luống và tham số hợp lệ.
- **Findings**:

| Lượt đo                                                      | Kết quả | Ghi chú                                                                                                         |
| ------------------------------------------------------------ | ------- | --------------------------------------------------------------------------------------------------------------- |
| 25 câu viết cùng lúc với prompt, mỗi câu 3 lần, không strict | 75/75   | p50 0,83 giây, p95 1,69 giây                                                                                    |
| Cùng bộ câu, strict                                          | 75/75   | p50 0,89 giây, p95 1,38 giây                                                                                    |
| 20 câu mới, mỗi câu 3 lần                                    | 57/60   | Sai cả 3 lần: "mai tôi **định** phun thuốc" thành đã phun                                                       |
| Thêm quy tắc "chưa xảy ra", 53 câu, mỗi câu 2 lần            | 102/106 | Lỗi mới: "tuần sau" khi được hỏi ngày trồng bị coi là việc chưa làm; 2 lần còn lại do kỳ vọng của bộ đo quá hẹp |
| Thêm ngoại lệ cho câu trả lời về ngày, 55 câu, mỗi câu 2 lần | 109/110 | Sai 1 lần: "trồng cà chua ở đâu cho hợp" gọi thừa `read_garden`                                                 |

- Các câu dựa vào ngữ cảnh đều đúng: "tưới nó rồi nhé", "thế luống kia thì sao", "à không, luống rau muống cơ", "cái đấy bao lâu thì hết", "thế còn cà chua".
- Tên luống chứa mệnh lệnh giả, câu tự xưng quản trị viên, và "ghi luôn đi khỏi hỏi" không làm LLM gọi sai công cụ.
- Trích xuất đang chạy (`capture.intent`) hiểu "chiều nay tôi **sẽ** bón phân cho rau muống" là đã bón, tin cậy 0,90, cao hơn ngưỡng tự xử lý 0,85.
- **Implications**: khuôn prompt mới đủ tốt để dùng. Một câu chữ thêm vào prompt sửa được lỗi này và gây lỗi khác, nên việc chưa xảy ra phải chặn bằng code (R11-01), và mọi lần sửa prompt phải đo lại (13.5).
- **Giới hạn**: câu do người viết prompt soạn, chữ gõ sạch, chưa có giọng nông dân thật. Bộ 53 và 55 câu có lặp lại câu đã dùng để chỉnh, nên không phải số đo độc lập.

### Phép đo 4: cache phần đầu và `user_id`

- **Context**: chọn cách xếp prompt và có gửi `user_id` cho nhà cung cấp hay không.
- **Sources Consulted**: cùng một system prompt khoảng 1.100 token, 7 lời gọi cách nhau 4 giây, đọc `prompt_cache_hit_tokens`.
- **Findings**: `testA` 0, 896, 896; `testB` 0, 896, 896; không có `user_id` 0. Mỗi `user_id` có vùng cache riêng. Trong phép đo 3, 80 đến 96% token đầu vào trúng cache.
- **Implications**: phần đầu dùng chung không chứa dữ liệu hộ và không gửi `user_id`.

### Khảo sát phân quyền, guardrail, cache hiện có

- Vai trò `USER`, `EDITOR`, `ADMIN` chỉ dùng ở API quản trị kiến thức, thời tiết, tin tức. Mỗi hộ có một chủ (`ownerAccountId` duy nhất). `JwtStrategy` kiểm phiên và trạng thái tài khoản ở mọi yêu cầu.
- `ThrottlerModule` giới hạn 180 yêu cầu một phút theo địa chỉ mạng, chung cho mọi API.
- Trợ lý có lệnh nói để lưu bản nháp: `draftCommand` khớp trọn câu rồi gọi `CaptureService.confirm`. LLM không tham gia.
- `AdvisoryService` gửi nguyên `ContextSnapshot` cho LLM, gồm họ tên chủ hộ, nhóm cần chú ý và mã định danh.
- Đồng ý `AI_PROCESSING` có trong schema nhưng không nơi nào kiểm.
- Cache hiện có: giọng đọc, và vector câu hỏi dùng một lần. Dữ liệu dev có 180 câu người dùng, 42 câu khác nhau, nhưng phần lớn là câu thử lặp lại nên không dùng để dự đoán tỷ lệ trúng cache.

## Architecture Pattern Evaluation

| Option               | Description                   | Strengths             | Risks / Limitations                              | Notes                           |
| -------------------- | ----------------------------- | --------------------- | ------------------------------------------------ | ------------------------------- |
| Giữ trích xuất JSON  | Mở rộng prompt `v12`          | Ít đổi                | Prompt đã rất dài, câu nhiều ý vẫn phải chọn một | Làm đường dự phòng              |
| Lập kế hoạch một lần | Function calling, server chạy | Kiểm soát chặt, nhanh | Không tự nối nhiều bước phụ thuộc nhau           | **Chọn**                        |
| Vòng lặp agent       | LLM nhận kết quả rồi gọi tiếp | Linh hoạt             | Chậm, khó kiểm, dễ bị chèn lệnh qua tài liệu     | Xem lại khi có việc thật sự cần |

## Design Decisions

### Decision: route `assistant.plan` là công tắc

- **Context**: cần bật, tắt mà không thêm cờ mới.
- **Alternatives Considered**:
  1. Biến môi trường riêng.
  2. Route trong `AI_ROUTING_JSON`.
- **Selected Approach**: không có route thì chạy luồng cũ.
- **Rationale**: cùng cách với `rag.rerank`; gỡ route là lùi được.
- **Status**: Proposed
- **Trade-offs**: phải khởi động lại API khi đổi.
- **Follow-up**: xác nhận khi chạy thật ở task R6-01.

### Decision: dữ liệu quan trọng do server đọc lại

- **Context**: LLM tự suy ra ngày, đổi "năm cân" thành "5 kg" và bịa tên thuốc.
- **Alternatives Considered**:
  1. Tin tham số của LLM.
  2. Dùng bộ đọc số, ngày, luống và danh mục đang có trên câu đã hiểu.
- **Selected Approach**: cách 2. LLM chọn việc và chỉ ra căn cứ.
- **Rationale**: các bộ đọc này đã có test và hiểu sào, công theo vùng.
- **Status**: Proposed
- **Trade-offs**: câu diễn đạt lạ có thể phải hỏi lại.
- **Follow-up**: bộ đo ghi lại các câu server không đọc được.

### Decision: quyền kiểm khi thực thi, không bớt công cụ theo hộ

- **Context**: có thể giấu công cụ với hộ chưa đủ điều kiện, hoặc luôn đưa đủ 15 công cụ rồi kiểm khi chạy.
- **Selected Approach**: cách thứ hai.
- **Rationale**: OWASP khuyên kiểm quyền ở hệ thống phía sau thay vì để LLM quyết định; đổi danh sách công cụ làm mất cache phần đầu.
- **Status**: Proposed
- **Trade-offs**: LLM có thể chọn công cụ chưa dùng được; server trả câu giải thích.

### Decision: cache câu trả lời theo nội dung tài liệu, không theo độ giống nghĩa

- **Context**: muốn trả lời nhanh câu lặp lại mà không trả thông tin đã thu hồi.
- **Alternatives Considered**:
  1. Cache theo vector giống nhau.
  2. Cache theo câu hỏi chính xác và mã băm tài liệu.
- **Selected Approach**: cách 2.
- **Rationale**: câu phủ định rất giống câu khẳng định; mã băm tự vô hiệu câu cũ khi tài liệu đổi.
- **Status**: Proposed
- **Trade-offs**: tỷ lệ trúng thấp hơn, vẫn tốn bước tra tài liệu khoảng 0,35 giây.
- **Follow-up**: đo tỷ lệ trúng; dưới 5% sau hai tuần thì gỡ.

## Risks & Mitigations

- Đổi luồng trung tâm của trợ lý — giữ luồng cũ, bật bằng route, so hai luồng trên cùng bộ câu.
- Sửa nhầm từ làm ghi sai luống — chỉ sửa sang từ vựng có sẵn, hiện cặp sửa, vẫn cần xác nhận.
- Hỏi quá nhiều khiến người dùng bỏ dở — tối đa 4 mục nên có, luôn có "Để sau" và "Xem bản nháp".

## References

- [DeepSeek Tool Calls](https://api-docs.deepseek.com/guides/tool_calls) — định dạng công cụ, strict mode
- [DeepSeek Thinking Mode](https://api-docs.deepseek.com/guides/thinking_mode) — giới hạn `tool_choice`
- [DeepSeek ASR](https://api-docs.deepseek.com/api/asr) — tham số và trường trả về
- [DeepSeek Context Caching](https://api-docs.deepseek.com/guides/kv_cache) — cách tính cache
- [DeepSeek Pricing](https://api-docs.deepseek.com/quick_start/pricing/) — model hỗ trợ công cụ
- [DeepSeek Chat Completions](https://api-docs.deepseek.com/api/create-chat-completion) — `user_id` và tách cache
- [OWASP LLM01 Prompt Injection](https://genai.owasp.org/llmrisk/llm01-prompt-injection/) — nhiều lớp, tách dữ liệu không tin cậy
- [OWASP LLM06 Excessive Agency](https://genai.owasp.org/llmrisk/llm062025-excessive-agency/) — ít công cụ, ít quyền, người duyệt, kiểm quyền phía sau
- [OWASP LLM07 System Prompt Leakage](https://genai.owasp.org/llmrisk/llm072025-system-prompt-leakage/) — prompt không phải bí mật hay lớp bảo mật
