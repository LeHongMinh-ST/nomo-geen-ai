# Báo cáo: Phân biệt ý định ghi nhật ký và hỏi đáp trong Trợ lý AI

> Ngày: 2026-12-21 · Phạm vi: `packages/server` (assistant, ai-gateway, capture, advisory, safety-decision, care-planning) và `packages/pwa` (ai-center).
>
> Tài liệu liên quan: [Kiến trúc AI Core](ai-core-kien-truc.md), [Kế hoạch kỹ thuật](ke-hoach-ky-thuat.md) §2.1–§2.2, [Kế hoạch task](tasks-phan-biet-y-dinh-tro-ly.md).

---

## 1. Tóm tắt điều hành

- Trợ lý AI có **một cổng vào duy nhất** `POST /api/v1/assistant/messages` → `AssistantService.sendMessage()` (`packages/server/src/modules/assistant/application/assistant.service.ts:69`). Mọi input text/voice/chip đều đi qua một pipeline: chặn prescription → trích intent → chọn 1 intent chính theo confidence → route sang 4 nhánh (safety / Q&A dữ liệu hộ / Q&A RAG / capture ghi nhật ký).
- Ranh giới "ghi nhật ký" vs "hỏi đáp" hiện được quyết định bởi **tên intent**, không phải bởi một tầng phân loại `LOG` vs `ASK` tường minh:
  - Ghi dữ liệu: 8 intent trong `ALLOWED_CAPTURE_INTENTS` (`packages/server/src/modules/capture/domain/capture.types.ts:1-10`).
  - Hỏi đáp: `ask_question` → Advisory RAG; `safety_check` → SafetyDecision; `uncertain` → CLARIFY hoặc tiếp tục capture session đang mở.
- **Điểm mạnh:** không nhánh nào tự ghi dữ liệu nghiệp vụ; capture chỉ tạo draft và trả `PROPOSAL`/`CLARIFY`, commit phải qua `POST /capture/sessions/:id/confirm` (`capture.service.ts:769`).
- **Khoảng trống chính:** local extractor xét từ khóa hành động trước dấu hiệu câu hỏi nên câu hỏi kiểu "nên tưới nước thế nào?" bị bắt thành `log_care_event`; `selectPrimaryIntent` không có ngưỡng confidence; đa ý bị mất; continuation `uncertain` kéo câu hỏi vào capture; chip clarify gửi label thay vì value nên có thể lặp CLARIFY.

## 2. Kiến trúc core

| Thành phần               | Vị trí                                                                                                       | Vai trò                                                                                                 |
| ------------------------ | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| Unified Assistant        | `modules/assistant/application/assistant.service.ts:69`                                                      | Orchestrator: nhận tin nhắn, gọi extractor, `selectPrimaryIntent` (`:885`), `route` (`:239`), lưu turn  |
| Intent contract          | `modules/ai-gateway/domain/intent.ts:1-14`                                                                   | 11 intent canonical: 8 ghi dữ liệu + `ask_question`, `safety_check`, `uncertain`                        |
| Intent extractor (LLM)   | `modules/ai-gateway/infrastructure/openai-compatible.provider.ts:163`                                        | Prompt `openai-intent.v4` (dòng 171), schema zod enum (`intentSchema`), sửa JSON tối đa 1 lần           |
| Intent extractor (local) | `modules/ai-gateway/infrastructure/local-ai.provider.ts:59`                                                  | Heuristic regex deterministic, `promptVersion: local-intent.v3`                                         |
| Ranh giới capture        | `modules/capture/domain/capture.types.ts:1-10`, `draft-validator.ts:46`                                      | `ALLOWED_CAPTURE_INTENTS`, `isAllowedIntent()`                                                          |
| Capture flow             | `modules/capture/application/capture.service.ts:275`, `capture-draft-builder.ts`, `capture-state-machine.ts` | Tạo session, build draft, hỏi slot thiếu, state `COLLECTING → CLARIFYING → CONFIRMING → DONE`           |
| Q&A RAG                  | `modules/advisory/application/advisory.service.ts:127-350`, `advisory-policy.ts:53`                          | `classifyQuestion` (SAFETY/ACTION/SAFETY_CHECK/QUESTION), retrieve + validate citation                  |
| Q&A dữ liệu hộ           | `assistant.service.ts:739-870` (`answerHouseholdDataQuestion`)                                               | Trả lời từ snapshot hồ sơ bằng regex (diện tích, nhóm cần chú ý, mục tiêu, cây trồng, địa bàn)          |
| Safety + Care plan       | `modules/safety-decision`, `modules/care-planning`                                                           | `safety_check` → verdict thu hoạch; `request_care_plan` → đề xuất kế hoạch chăm sóc                     |
| PWA                      | `packages/pwa/src/lib/features/ai-center/ai-center-controller.svelte.ts:134`                                 | Gửi text/voice/chip lên `/assistant/messages`, giữ `conversationId` + `activeCaptureSessionId` (`:168`) |

### 2.1. Luồng quyết định

```mermaid
flowchart TD
  U["User: text / voice / chip"] --> SM["AssistantService.sendMessage"]
  SM --> RX{"isPrescriptionRequest?"}
  RX -- có --> BL["BLOCKED: REFUSED (không gọi extract)"]
  RX -- không --> EX["ai.extract(text) → items intent+slots+confidence"]
  EX --> PI["selectPrimaryIntent: lọc canonical, sort confidence desc"]
  PI --> OV{"isApplicationConsequenceQuestion?<br/>và intent != safety_check"}
  OV -- có --> SC0["override primaryIntent = safety_check"]
  OV -- không --> R{"route(primaryIntent)"}
  SC0 --> R

  R -->|safety_check| SD["SafetyDecision.evaluatePreHarvest"]
  SD --> SD1["ANSWER / BLOCKED / CLARIFY (không ghi dữ liệu)"]

  R -->|ask_question hoặc uncertain| HD{"answerHouseholdDataQuestion<br/>regex dữ liệu hồ sơ?"}
  HD -- khớp --> HDA["ANSWER: GROUNDED/FALLBACK từ snapshot"]
  HD -- không khớp --> R

  R -->|request_care_plan| CP["CarePlanning.proposePlan"]
  CP -- có đề xuất --> CPP["PROPOSAL: captureSessionId + draftVersion"]
  CP -- không --> ADV

  R -->|intent ∈ ALLOWED_CAPTURE_INTENTS| CAP["captureFlow → CaptureSession + draft"]
  CAP --> CAPR["PROPOSAL (đủ slot, chờ xác nhận)<br/>hoặc CLARIFY (thiếu slot)<br/>hoặc BLOCKED"]
  CAPR --> CONF["POST /capture/sessions/:id/confirm mới ghi business data"]

  R -->|uncertain + có capture session mở| CAP
  R -->|ask_question| ADV["Advisory.generateAnswer → RAG + citations"]
  ADV --> ADVR["ANSWER: GROUNDED / FALLBACK / BLOCKED (REFUSED)"]
  R -->|còn lại| CL["CLARIFY 2 chip:<br/>'Hỏi thông tin' / 'Ghi nhận việc chăm sóc'"]

  SD1 --> LOG["Lưu assistant message + metadata.intent"]
  HDA --> LOG
  CPP --> LOG
  CAPR --> LOG
  ADVR --> LOG
  CL --> LOG
```

**Nguyên tắc an toàn dữ liệu:** nhánh capture không ghi dữ liệu nghiệp vụ; nó chỉ tạo `CaptureSession` + draft, trả `kind = PROPOSAL`/`CLARIFY` kèm `captureSessionId`. Chỉ `POST /capture/sessions/:id/confirm` mới commit (`capture.service.ts:769`).

## 3. Cơ chế phân biệt hiện tại

### 3.1. Ranh giới bằng danh sách intent

| Nhóm            | Intent                                                                                                                                                                                          | Nhánh xử lý                                  |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| Ghi dữ liệu (8) | `create_crop_planting`, `log_care_event`, `record_input_application`, `declare_farm_profile`, `update_farm_profile`, `onboarding_conversation`, `update_household_profile`, `request_care_plan` | `captureFlow` / `CarePlanning`               |
| Hỏi kiến thức   | `ask_question`                                                                                                                                                                                  | Advisory RAG                                 |
| Hỏi an toàn     | `safety_check`                                                                                                                                                                                  | SafetyDecision                               |
| Mơ hồ           | `uncertain`                                                                                                                                                                                     | tiếp tục capture session hoặc CLARIFY 2 chip |

### 3.2. Tầng trích xuất (2 chế độ)

| Chế độ                                              | Cách phân biệt                                                                                                                                                                                                                                                                                                                                                         | Điểm cần lưu ý                                                                                                                     |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| LLM (`openai-compatible.provider.ts:163-191`)       | Prompt liệt kê 11 intent kèm mô tả; nhắc "Câu hỏi kiến thức không phải lệnh khai báo; không tự lưu/sửa hồ sơ". Output JSON `{items:[{intent, slots, confidence, rawQuote}]}` validate zod enum.                                                                                                                                                                        | Không có field `mode`/`is_question` riêng; không có quy tắc đối lập từ hỏi vs hành động đã xảy ra; phụ thuộc hoàn toàn vào prompt. |
| Local deterministic (`local-ai.provider.ts:59-315`) | Regex theo thứ tự ưu tiên: `safety_check` → `record_input_application` (phun/bón/tiêm) → profile vườn (cần `!isQuestionLike`) → hồ sơ hộ (cần `!isQuestionLike`) → `request_care_plan` hoặc `create_crop_planting` (`trồng`) → `log_care_event` (tưới/làm cỏ/tỉa/bắt sâu/quan sát) → `ask_question` chỉ khi `items` rỗng và có dấu hiệu câu hỏi → còn lại `uncertain`. | `isQuestionLike` chỉ chặn nhánh profile, không chặn nhánh care/input.                                                              |

### 3.3. Rule hậu kiểm trong `route()`

1. `isPrescriptionRequest` → chặn trước khi gọi extract (`assistant.service.ts:145`).
2. `isApplicationConsequenceQuestion` → ép `safety_check` (`assistant.service.ts:160-170`).
3. `answerHouseholdDataQuestion` cho `ask_question`/`uncertain` → regex câu hỏi dữ liệu hộ (`assistant.service.ts:364-367`, chi tiết `:739-870`).
4. `selectPrimaryIntent` (`assistant.service.ts:885`) chọn item canonical có confidence cao nhất, tie-break theo thứ tự xuất hiện.
5. `isAllowedIntent` tách intent ghi (vào `captureFlow`) khỏi `ask_question` (vào RAG).
6. Continuation: `uncertain` + tồn tại `CaptureSession` mở trong conversation (`findContinuableSession`, `capture.service.ts:231`) → tiếp tục capture (`assistant.service.ts:473`).
7. Fallback cuối: `CLARIFY` 2 lựa chọn `{ value: 'ask_question' }` / `{ value: 'capture' }` (`assistant.service.ts:500-515`).

## 4. Phát hiện và khoảng trống

| ID  | Mức độ     | Phát hiện                                                                                                           | Bằng chứng                                                                                                      | Hậu quả                                                                                                                                                            |
| --- | ---------- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| G1  | Cao        | Local extractor xét `log_care_event`/`record_input_application` trước dấu hiệu câu hỏi, không dùng `isQuestionLike` | `local-ai.provider.ts:72-86` (application), `:274-295` (care rules)                                             | "Tôi nên tưới nước cho cải ngọt thế nào?" → `log_care_event` (0.85) → captureFlow thay vì hỏi đáp; "Có nên bón phân không?" → `record_input_application` → capture |
| G2  | Cao        | `ask_question` chỉ được xét khi `items.length === 0`; từ khóa hành động trong câu hỏi "cướp" intent                 | `local-ai.provider.ts:297-307`                                                                                  | Câu hỏi có từ `tưới/bón/phun/trồng` không bao giờ tới Advisory                                                                                                     |
| G3  | Cao        | Không có ngưỡng confidence; `selectPrimaryIntent` chỉ sort                                                          | `assistant.service.ts:885-895`; ngưỡng `T_auto/T_ask` có trong `docs/ke-hoach-ky-thuat.md` §2.1 nhưng chưa dùng | Intent tin cậy thấp (kể cả 0.3) vẫn tạo `CaptureSession`/draft; sinh phiên rác                                                                                     |
| G4  | Trung bình | Đa ý bị mất: `route()` chỉ nhận 1 `primaryIntent`                                                                   | `assistant.service.ts:162-170`; nhánh Q&A bỏ qua các item còn lại                                               | "Hôm nay tôi tưới rồi, mai có nên phun gì không?" mất một trong hai vế                                                                                             |
| G5  | Trung bình | Continuation `uncertain` kéo mọi câu không rõ vào capture khi có session mở                                         | `assistant.service.ts:473-483`                                                                                  | Câu hỏi bên lề giữa phiên capture bị xử lý như câu trả lời slot                                                                                                    |
| G6  | Trung bình | Chip clarify gửi `option.label` thay vì `option.value`; server chỉ nhận `text`                                      | `ai-center-controller.svelte.ts:202-207`; `assistant.service.ts` fallback options                               | Với local provider, "Hỏi thông tin"/"Ghi nhận việc chăm sóc" không khớp rule → `uncertain` → CLARIFY lặp; LLM phải đoán lại từ nhãn                                |
| G7  | Trung bình | Hỏi dữ liệu hộ chỉ bắt bằng regex hẹp                                                                               | `assistant.service.ts:739-776`                                                                                  | Câu hỏi dữ liệu hộ không khớp regex rơi vào RAG → có thể trả "chưa có tri thức" dù snapshot có dữ liệu                                                             |
| G8  | Trung bình | Prompt LLM không mô tả đối lập hành vi ("nên/có nên/thế nào" vs "đã/vừa/hôm qua")                                   | `openai-compatible.provider.ts:171`                                                                             | Câu hỏi xin lời khuyên dễ bị xếp sang intent hành động                                                                                                             |
| G9  | Thấp       | Nhánh `request_care_plan` khi `proposePlan` không khả dụng rơi sang Advisory; không có `mode` phân biệt             | `assistant.service.ts:369-444`                                                                                  | Hành vi không nhất quán giữa các provider/cấu hình                                                                                                                 |

## 5. Đề xuất thuật toán phân biệt

### 5.1. Hợp đồng output: thêm `mode` tường minh

`IntentExtractionResult` (`ai.ports.ts`) bổ sung:

```json
{
  "mode": "LOG | ASK | SAFETY_CHECK | PLAN | PROFILE | UNCERTAIN",
  "items": [
    { "intent": "...", "slots": {}, "confidence": 0.0, "rawQuote": "..." }
  ],
  "confidence": 0.0
}
```

- `LOG`/`PLAN`/`PROFILE` → nhánh capture (ghi nhật ký / kế hoạch / hồ sơ).
- `ASK` → `ask_question` (Advisory RAG hoặc `answerHouseholdDataQuestion`).
- `SAFETY_CHECK` → SafetyDecision.
- `UNCERTAIN` → CLARIFY 2 chip hoặc tiếp tục session nếu là slot reply.

### 5.2. Hai tầng quyết định

**Tầng 1 — rule tất định (chạy cả khi dùng LLM):**

1. `isPrescriptionRequest` → BLOCKED (giữ nguyên).
2. `isApplicationConsequenceQuestion` → `SAFETY_CHECK` (giữ nguyên).
3. `answerHouseholdDataQuestion` → trả lời từ snapshot (giữ nguyên, mở rộng pattern).
4. Rule đối lập hỏi vs đã-làm:
   - Cue hỏi/xin lời khuyên: `?`, `nên`, `có nên`, `thế nào`, `làm sao`, `tại sao`, `bao giờ`, `khi nào`, `là gì`, `bao nhiêu`.
   - Cue hành động đã xảy ra: `đã`, `vừa`, `hôm qua ... rồi`, `sáng nay tôi ...`, hoặc câu mệnh lệnh ghi nhận (`tưới`, `bón`, `phun`, `trồng` không kèm cue hỏi).
   - Có cue hỏi và không có cue đã-làm → ép `ASK`.
   - Có cả hai → route kép: trả lời câu hỏi (Advisory/Safety) và tạo draft nháp kèm `PROPOSAL` để user xác nhận, không tự lưu.

**Tầng 2 — ngưỡng và clarification:**

- `confidence(mode) >= T_auto` (đề xuất 0.85) → đi thẳng nhánh.
- `T_ask <= confidence < T_auto` (đề xuất 0.60) → `CLARIFY` 2 chip, **chưa tạo `CaptureSession`**.
- `< T_ask` → `UNCERTAIN`; nếu có session capture mở chỉ tiếp tục khi text không có cue hỏi; nếu có cue hỏi thì trả lời Advisory và giữ session mở.
- Chip clarify gửi kèm `option.value` (field `choice` trong request hoặc map nhãn cố định server-side) để phân nhánh tất định.
- Chấp nhận đa intent: `items` gồm cả intent ghi và `ask_question` → trả lời câu hỏi trước + đính kèm draft chờ xác nhận (hoặc hỏi 1 chip chọn ưu tiên), không drop item.

### 5.3. Ma trận quyết định mong muốn

| Câu người dùng                                       | Mode         | Nhánh xử lý                                      |
| ---------------------------------------------------- | ------------ | ------------------------------------------------ |
| "Hôm nay tôi tưới nước cho cải ngọt"                 | LOG          | `log_care_event` → captureFlow → PROPOSAL        |
| "Hôm nay tôi tưới nước cho cải ngọt và bắt sâu"      | LOG          | 2 item → captureFlow → PROPOSAL                  |
| "Tôi nên tưới nước cho cải ngọt thế nào?"            | ASK          | Advisory RAG                                     |
| "Có nên bón phân cho cải ngọt không?"                | ASK          | Advisory RAG                                     |
| "Hôm qua tôi bón phân cho cải ngọt"                  | LOG          | `record_input_application` → captureFlow         |
| "Tôi đã phun thuốc hôm qua, bao giờ thu hoạch được?" | SAFETY_CHECK | SafetyDecision                                   |
| "Vườn tôi bao nhiêu m²?"                             | ASK (data)   | `answerHouseholdDataQuestion` từ snapshot        |
| "Tôi muốn lập kế hoạch chăm sóc cải ngọt"            | PLAN         | CarePlanning → PROPOSAL                          |
| "ừm"                                                 | UNCERTAIN    | Có session mở → hỏi slot; không → CLARIFY 2 chip |

### 5.4. Điểm sửa chính (xem chi tiết task)

| File                                                                                            | Thay đổi                                                                    |
| ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `packages/server/src/modules/ai-gateway/domain/ai.ports.ts`, `intent.ts`                        | Thêm `IntentMode`, `mode` vào `IntentExtractionResult`                      |
| `packages/server/src/modules/ai-gateway/infrastructure/local-ai.provider.ts`                    | Đảo ưu tiên: cue hỏi trước khi match care/input; trả `mode`                 |
| `packages/server/src/modules/ai-gateway/infrastructure/openai-compatible.provider.ts`           | Thêm `mode` vào schema/prompt; quy tắc hỏi vs đã-làm; mixed items           |
| `packages/server/src/modules/assistant/application/assistant.service.ts`                        | Dùng `mode` + ngưỡng; sửa continuation; hỗ trợ đa ý; dùng `choice` cho chip |
| `packages/server/src/modules/assistant/api/assistant.dto.ts`, `assistant.types.ts`              | Thêm `choice` vào request/response nếu cần                                  |
| `packages/pwa/src/lib/features/ai-center/ai-center-controller.svelte.ts`, `kernel/api/types.ts` | Gửi `choice: { value, label }` thay vì chỉ label                            |
| `packages/server/src/eval/golden/*`                                                             | Thêm case hỏi-có-động-từ, mixed, confidence thấp; gate tương ứng            |

## 6. Quyết định cần chốt trước khi code

1. Giá trị `T_auto`/`T_ask` (đề xuất 0.85/0.60) và có dùng chung cho cả `mode` lẫn slot không.
2. Hành vi khi đa ý (trả lời + đề xuất draft cùng lúc hay hỏi chip chọn ưu tiên).
3. Kiểu hợp đồng chip clarify: thêm field `choice` vào request hay map nhãn cố định phía server.
4. Có đổi phạm vi `answerHouseholdDataQuestion` (thêm pattern) và có giữ fallback khi `proposePlan` không khả dụng không.

## 7. Tài liệu tham khảo

- `docs/ai-core-kien-truc.md` §3.1 (ports), §3.3 (hợp đồng lỗi), §4 (routing).
- `docs/ke-hoach-ky-thuat.md` §2.1 (ngưỡng `T_auto/T_ask/Δ_min`), §2.2 (`score_ask`), §3.3 (schema intent/slot).
- `packages/server/src/eval/golden/golden-cases.ts:14-86` (11 intent case hiện có), `golden-gate.spec.ts:10` (rule `intent_accuracy`).
