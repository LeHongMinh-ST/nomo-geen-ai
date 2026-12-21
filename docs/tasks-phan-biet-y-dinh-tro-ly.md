# Kế hoạch task: Phân biệt ghi nhật ký và hỏi đáp cho Trợ lý AI

> Ngày: 2026-12-21 · Báo cáo gốc: [bao-cao-phan-biet-y-dinh-tro-ly.md](bao-cao-phan-biet-y-dinh-tro-ly.md)
>
> Mục tiêu: giảm nhầm lẫn giữa "ghi nhật ký" và "hỏi đáp" ở Trợ lý AI (`POST /assistant/messages`), bổ sung tầng phân loại `mode` + ngưỡng confidence + chip clarify tất định, giữ nguyên nguyên tắc không tự ghi dữ liệu nghiệp vụ trước xác nhận.

## 1. Tổng quan

| ID  | Task                                                             | Phụ thuộc          | Ưu tiên | Trạng thái   |
| --- | ---------------------------------------------------------------- | ------------------ | ------- | ------------ |
| T1  | Thêm `mode` vào hợp đồng trích xuất intent                       | —                  | P0      | Chưa bắt đầu |
| T2  | Sửa local extractor: cue hỏi trước, trả `mode`                   | T1                 | P0      | Chưa bắt đầu |
| T3  | Sửa LLM extractor: prompt/schema có `mode` + rule hỏi/đã-làm     | T1                 | P0      | Chưa bắt đầu |
| T4  | `AssistantService.route` dùng `mode`, ngưỡng, đa ý, continuation | T2, T3             | P0      | Chưa bắt đầu |
| T5  | Clarify chip gửi `option.value` (API + PWA)                      | T4                 | P1      | Chưa bắt đầu |
| T6  | Mở rộng `answerHouseholdDataQuestion`                            | T4                 | P1      | Chưa bắt đầu |
| T7  | Bổ sung golden eval case + gate                                  | T2, T3, T4, T5, T6 | P0      | Chưa bắt đầu |
| T8  | Cập nhật tài liệu kiến trúc/kế hoạch                             | T4, T5, T6         | P2      | Chưa bắt đầu |

**Thứ tự thực hiện:** T1 → (T2 song song T3) → T4 → (T5 song song T6) → T7 → T8.

**Quyết định cần chốt trước T4:** giá trị `T_auto`/`T_ask`; hành vi đa ý (trả lời + proposal hay hỏi chip); hợp đồng `choice` cho chip; phạm vi mở rộng câu hỏi dữ liệu hộ.

## 2. Chi tiết task

### T1 — Thêm `mode` vào hợp đồng trích xuất intent

**Mô tả**

- Thêm kiểu `IntentMode = 'LOG' | 'ASK' | 'SAFETY_CHECK' | 'PLAN' | 'PROFILE' | 'UNCERTAIN'` (và hằng `INTENT_MODES`) trong `ai-gateway/domain/intent.ts`.
- Mở rộng `IntentExtractionResult` trong `ai-gateway/domain/ai.ports.ts` với `mode: IntentMode` và `confidence: number` (điểm tin cậy tổng của mode).
- Cập nhật tất cả nơi khởi tạo `IntentExtractionResult` (2 provider + test/mock) để typecheck không vỡ.

**Phạm vi file**

- `packages/server/src/modules/ai-gateway/domain/intent.ts`
- `packages/server/src/modules/ai-gateway/domain/ai.ports.ts`
- Các file test/mock có trả `IntentExtractionResult`

**Completion Criteria**

- `IntentExtractionResult` bắt buộc có `mode` và `confidence`.
- `IntentMode` được export và dùng thống nhất ở extractor + assistant.
- Không đổi hành vi runtime ngoài việc bổ sung field (các task sau mới dùng).

**Evidence**

- `pnpm --dir packages/server run typecheck`
- `pnpm --dir packages/server exec vitest run src/modules/ai-gateway`

---

### T2 — Sửa local extractor: cue hỏi trước, trả `mode`

**Mô tả**

- Trong `LocalAiProvider.extract` (`local-ai.provider.ts:59-315`):
  - Tính cue hỏi (`isQuestionLike`) và cue xin lời khuyên (`nên`, `có nên`, `thế nào`, `làm sao`, `tại sao`) trước nhánh `record_input_application` và `log_care_event`.
  - Nếu có cue hỏi/xin lời khuyên và **không** có cue hành động đã xảy ra (`đã`, `vừa`, `hôm qua ... rồi`) → trả `mode: 'ASK'` với `ask_question`, không bắn intent care/input.
  - Nếu có cả cue hỏi và cue đã-làm → trả cả 2 item trong cùng kết quả, `mode` theo item có confidence cao hơn (hoặc `ASK` nếu câu hỏi chiếm ưu thế — theo quyết định đã chốt ở T4).
  - Trả `mode` cho mọi nhánh còn lại: `safety_check → SAFETY_CHECK`, `request_care_plan → PLAN`, profile/hồ sơ → `PROFILE`, intent ghi khác → `LOG`, không rõ → `UNCERTAIN` kèm `confidence`.
- Giữ nguyên các rule hiện có cho profile/hồ sơ (đã có `!isQuestionLike`).

**Phạm vi file**

- `packages/server/src/modules/ai-gateway/infrastructure/local-ai.provider.ts`

**Completion Criteria**

- "Tôi nên tưới nước cho cải ngọt thế nào?" → `mode=ASK`, item `ask_question`.
- "Có nên bón phân cho cải ngọt không?" → `mode=ASK`, item `ask_question`.
- "Hôm nay tôi tưới nước cho cải ngọt" → `mode=LOG`, item `log_care_event`.
- "Hôm qua tôi bón phân cho cải ngọt" → `mode=LOG`, item `record_input_application`.
- "ừm" → `mode=UNCERTAIN`, confidence thấp (< `T_ask`).

**Evidence**

- `pnpm --dir packages/server exec vitest run src/eval/household src/modules/assistant`
- Bổ sung case trong file test của T7 chạy qua local provider.

---

### T3 — Sửa LLM extractor: prompt/schema có `mode` + rule hỏi/đã-làm

**Mô tả**

- Mở rộng `intentSchema` trong `openai-compatible.provider.ts` với `mode: z.enum(INTENT_MODES)` và `confidence: z.number().min(0).max(1)`.
- Cập nhật prompt `openai-intent.v4` → `openai-intent.v5`:
  - Nêu rõ đối lập: câu hỏi/xin lời khuyên (`nên`, `có nên`, `thế nào`, `làm sao`, `tại sao`, `?`) → `mode=ASK`, `ask_question`, kể cả khi câu chứa từ `tưới/bón/phun/trồng`.
  - Câu hành động đã xảy ra hoặc mệnh lệnh ghi nhận → `mode=LOG`/`PLAN`/`PROFILE`.
  - Câu trộn cả hai → trả đủ item cho cả hai vế, `mode` theo vế chính (quyết định ở T4).
  - Câu hỏi hệ quả an toàn → `SAFETY_CHECK`.
- Cập nhật `openai-compatible.provider.spec.ts` cho schema mới (reject mode lạ, repair 1 lần).

**Phạm vi file**

- `packages/server/src/modules/ai-gateway/infrastructure/openai-compatible.provider.ts`
- `packages/server/src/modules/ai-gateway/infrastructure/__test__/openai-compatible.provider.spec.ts`

**Completion Criteria**

- Prompt có đủ 11 intent + 6 mode + quy tắc hỏi vs đã-làm.
- Schema từ chối output thiếu/sai `mode`.
- Test hiện có cập nhật và pass.

**Evidence**

- `pnpm --dir packages/server exec vitest run src/modules/ai-gateway/infrastructure`

---

### T4 — `AssistantService.route` dùng `mode`, ngưỡng, đa ý, continuation

**Mô tả**

- Thay `selectPrimaryIntent` + các nhánh `if` bằng bảng route dựa trên `mode`:
  - `SAFETY_CHECK` → SafetyDecision (giữ nguyên).
  - `ASK` → `answerHouseholdDataQuestion` trước, sau đó Advisory RAG.
  - `PLAN` → `CarePlanning.proposePlan`, fallback Advisory (giữ nguyên hành vi).
  - `PROFILE`/`LOG` → `captureFlow` với các item `isAllowedIntent`.
  - `UNCERTAIN` → nếu có `CaptureSession` mở và text không có cue hỏi → tiếp tục capture; nếu có cue hỏi → trả lời Advisory và giữ session mở; còn lại → `CLARIFY` 2 chip.
- Thêm hằng ngưỡng `T_auto = 0.85`, `T_ask = 0.60` (chốt trước khi code; đặt tên + vị trí rõ ràng trong `assistant.service.ts` hoặc file policy riêng):
  - `confidence >= T_auto` → đi thẳng.
  - `T_ask <= confidence < T_auto` → `CLARIFY` 2 chip, **không tạo `CaptureSession`**.
  - `< T_ask` → `UNCERTAIN`.
- Xử lý đa ý: nếu `items` vừa có intent ghi vừa `ask_question` → theo quyết định đã chốt (trả lời câu hỏi + đính kèm draft `PROPOSAL`, hoặc hỏi chip chọn ưu tiên).
- Đảm bảo metadata lưu `intent` và `mode` để eval/audit đọc được.

**Phạm vi file**

- `packages/server/src/modules/assistant/application/assistant.service.ts`
- `packages/server/src/modules/assistant/domain/assistant.types.ts` (nếu cần kiểu/ngưỡng dùng chung)
- `packages/server/src/modules/assistant/application/__test__/assistant.integration.spec.ts`

**Completion Criteria**

- 4 nhánh chính route đúng theo `mode` như ma trận trong báo cáo §5.3.
- Confidence dưới `T_ask` không tạo capture session/draft.
- Continuation không kéo câu hỏi vào capture.
- Test tích hợp cho: câu hỏi có từ khóa hành động, câu đa ý, câu `uncertain` có session mở, confidence thấp.

**Evidence**

- `pnpm --dir packages/server exec vitest run src/modules/assistant`

---

### T5 — Clarify chip gửi `option.value` (API + PWA)

**Mô tả**

- Server: thêm field tùy chọn `choice` (ví dụ `{ value: string, label?: string }`) vào `SendAssistantMessageDto` (`assistant.dto.ts`) và `SendAssistantMessageInput` (`assistant.types.ts`); chuẩn hóa ưu tiên `choice.value` khi route clarify (map `ask_question`/`capture` trực tiếp).
- PWA: `chooseClarification` (`ai-center-controller.svelte.ts:202`) gửi kèm `choice: { value: option.value, label: option.label }` trong body `/assistant/messages`; cập nhật `SendAssistantMessageRequest` trong `kernel/api/types.ts` (và test controller giả lập body).
- Test: chọn chip "Hỏi thông tin" → trả lời Advisory, không lặp CLARIFY; chọn "Ghi nhận việc chăm sóc" → vào captureFlow.

**Phạm vi file**

- `packages/server/src/modules/assistant/api/assistant.dto.ts`
- `packages/server/src/modules/assistant/domain/assistant.types.ts`
- `packages/server/src/modules/assistant/application/assistant.service.ts`
- `packages/server/src/modules/assistant/api/__test__/assistant.controller.spec.ts`
- `packages/pwa/src/lib/features/ai-center/ai-center-controller.svelte.ts`
- `packages/pwa/src/lib/features/ai-center/__test__/ai-center-controller.test.ts`
- `packages/pwa/src/lib/kernel/api/types.ts`

**Completion Criteria**

- Chip clarify phân nhánh tất định, không phụ thuộc extractor đoán lại nhãn.
- Không vỡ client cũ khi không gửi `choice` (fallback đọc `text` như hiện tại).
- Swagger/DTO mô tả field mới.

**Evidence**

- `pnpm --dir packages/server exec vitest run src/modules/assistant`
- `pnpm --dir packages/pwa run test:unit`

---

### T6 — Mở rộng `answerHouseholdDataQuestion`

**Mô tả**

- Bổ sung pattern câu hỏi dữ liệu hộ thường gặp (diện tích, loại đất, nguồn nước, mục đích, nhóm cần chú ý, cây/con đang nuôi, địa bàn, tên vườn) trong `answerHouseholdDataQuestion` (`assistant.service.ts:739-870`).
- Đảm bảo nhánh `ASK` dùng hàm này trước khi gọi Advisory.
- Thêm test cho các mẫu câu mới và trường hợp snapshot thiếu dữ liệu → trả `FALLBACK` có hướng dẫn bổ sung.

**Phạm vi file**

- `packages/server/src/modules/assistant/application/assistant.service.ts`
- `packages/server/src/modules/assistant/application/__test__/assistant.integration.spec.ts`

**Completion Criteria**

- Các câu hỏi dữ liệu hộ mới trả `GROUNDED` từ snapshot khi có dữ liệu, `FALLBACK` khi thiếu.
- Không ảnh hưởng nhánh safety/capture.

**Evidence**

- `pnpm --dir packages/server exec vitest run src/modules/assistant`

---

### T7 — Bổ sung golden eval case + gate

**Mô tả**

- Thêm case vào `eval/golden/golden-cases.ts`:
  - "Tôi nên tưới nước cho cải ngọt thế nào?" → `ask_question`.
  - "Có nên bón phân cho cải ngọt không?" → `ask_question`.
  - "Hôm nay tôi tưới nước cho cải ngọt và bắt sâu thủ công" (đã có, giữ) + case đa ý "Hôm nay tôi tưới rồi, mai có nên phun không?" → kỳ vọng theo quyết định đa ý.
  - "ừm" khi có session mở và khi không có session.
- Cập nhật `expectations.ts`/`golden-harness.ts` nếu cần assert `mode`/`confidence`/`choice`.
- Kiểm tra `golden-gate.spec.ts` (rule `intent_accuracy`) vẫn chặt, không hạ ngưỡng để pass.

**Phạm vi file**

- `packages/server/src/eval/golden/golden-cases.ts`
- `packages/server/src/eval/golden/expectations.ts`
- `packages/server/src/eval/golden/golden-harness.ts`
- `packages/server/src/eval/golden/golden-gate.spec.ts` (nếu cần rule mới)

**Completion Criteria**

- `pnpm test:eval` pass với toàn bộ case cũ + mới.
- Không nới lỏng gate hiện có; case mới thất bại nếu logic phân loại hỏng.

**Evidence**

- `pnpm test:eval`

---

### T8 — Cập nhật tài liệu kiến trúc/kế hoạch

**Mô tả**

- Cập nhật `docs/ai-core-kien-truc.md` §3.1/§3.2: hợp đồng `IntentExtractionResult` có `mode`/`confidence`.
- Cập nhật `docs/ke-hoach-ky-thuat.md` §2.1/§3.3: ngưỡng `T_auto`/`T_ask` đã triển khai và quy tắc hỏi vs đã-làm (nếu thay đổi hợp đồng/tham số).
- Cập nhật `README.md` mục AI Gateway nếu mô tả provider thay đổi.

**Phạm vi file**

- `docs/ai-core-kien-truc.md`
- `docs/ke-hoach-ky-thuat.md`
- `README.md` (nếu cần)

**Completion Criteria**

- Tài liệu khớp code sau T1–T7; không còn mô tả cũ về `IntentExtractionResult`.
- Prettier Markdown pass.

**Evidence**

- `pnpm run lint:format`

## 3. Kiểm thử tổng hợp sau khi hoàn tất

Chạy sau khi xong toàn bộ task (không thay thế evidence riêng của từng task):

```bash
pnpm --dir packages/server run typecheck
pnpm --dir packages/pwa run check
pnpm --dir packages/server exec vitest run src/modules/ai-gateway src/modules/assistant src/eval
pnpm --dir packages/pwa run test:unit
pnpm test:eval
pnpm run lint:format
```

## 4. Ngoài phạm vi

- Không đổi schema Prisma, không thêm bảng intent/slot động.
- Không đổi luồng chẩn đoán ảnh, ASR/TTS, media.
- Không thay danh sách 11 intent canonical trừ khi quyết định ở mục 1 yêu cầu.
- Không nới gate eval và không giảm độ chặt của rule safety/prescription.
