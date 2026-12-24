# Báo cáo luồng hội thoại giọng nói và function calling `assistant.plan`

- **Ngày tổng hợp:** 2026-12-24
- **Phạm vi:** PWA `/voice` → API `/assistant/messages` → AI Gateway → Capture / Safety → xác nhận lưu → TTS
- **Cấu hình tham chiếu:** `.env` dev hiện tại (đã bật route `assistant.plan`); production dùng `.env.prod`
- **Nguồn số liệu đánh giá:** `docs/golden-eval.md` (ghi nhận ngày 2026-12-23; chưa chạy lại trong lần tổng hợp này)
- **Lưu ý:** báo cáo không chứa giá trị secret. `.env` và `.env.prod` là file cấu hình cục bộ, không commit lên git.

## 1. Tóm tắt điều hành

Hệ thống hỗ trợ hội thoại giọng nói theo nguyên tắc **AI chỉ đề xuất, không tự ghi dữ liệu**. Luồng chính gồm:

1. PWA ghi âm, tự dừng khi im lặng, đổi sang WAV và gọi ASR.
2. PWA gửi transcript (`modality: VOICE`) lên API `/assistant/messages`.
3. API xử lý trước các **fast path** không cần gọi LLM (xác nhận/hủy bản nháp, hỏi lịch, chào hỏi, câu hỏi ngắn về vườn, chặn yêu cầu kê đơn...).
4. Nếu cần hiểu ý định:
   - Khi route `assistant.plan` được cấu hình: gọi **tool planner** (function calling) với tối đa 15 công cụ và tối đa 5 lời gọi/lượt.
   - Khi planner tắt/lỗi/timeout: fallback về `capture.intent` để trích xuất intent JSON.
5. Intent được kiểm tra qua các guard tất định và policy an toàn, sau đó:
   - trả lời câu hỏi (`ANSWER`),
   - hỏi thêm (`CLARIFY`),
   - tạo/tiếp tục `CaptureSession` và trả `PROPOSAL` chờ xác nhận,
   - hoặc bị chặn (`BLOCKED`).
6. Người dùng xác nhận bằng **nút trên thẻ** hoặc **nói “đúng, lưu”**; server mới ghi dữ liệu thật trong một transaction.
7. PWA hiển thị phản hồi và có thể đọc to qua TTS.

### 1.1. Trạng thái cấu hình hiện tại

| Thành phần            | Giá trị hiện tại                                             | Ý nghĩa                                                                                                                         |
| --------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| Cổng vào chat         | `POST /api/v1/assistant/messages`                            | `AssistantController.send()`                                                                                                    |
| Hiểu ý định           | `capture.intent` → `deepseek-main`                           | Luôn có trong cấu hình                                                                                                          |
| Tool planner          | `assistant.plan` → `deepseek-main`                           | **Đã bật trong `.env` dev** và `.env.prod.example` bằng `tool.plan` + route; production dùng `.env.prod` cần cấu hình tương ứng |
| Trả lời / RAG         | `assistant.answer` → `deepseek-main`                         | Trả lời có citation hoặc fallback                                                                                               |
| Chẩn đoán ảnh         | `diagnosis.vision` → `onnx-vision`, fallback `deepseek-main` | Provider ONNX local là primary trong cấu hình hiện tại                                                                          |
| ASR                   | `speech.asr` → `deepseek-main`                               | PWA upload WAV lên `/speech/asr/upload`                                                                                         |
| TTS                   | `speech.tts` → `vieneu-tts`                                  | Self-host VieNeu-TTS                                                                                                            |
| Embedding             | `rag.embed.*` → `voyage-embed`                               | Ngoài phạm vi luồng voice                                                                                                       |
| Ghi dữ liệu nghiệp vụ | Chỉ qua `POST /capture/sessions/:id/confirm`                 | AI không tự commit                                                                                                              |

> Nếu `assistant.plan` không có route hoặc provider không khai báo `tool.plan`, server bỏ qua planner và dùng lại luồng `capture.intent` (`AssistantService.tryPlanTurn()` kiểm tra `planner.isConfigured()` trước khi gọi).

## 2. Sơ đồ tổng quát

```mermaid
flowchart TD
  U["Người dùng"] --> V["PWA /voice<br/>VoiceAssistantScreen"]

  V --> REC["createVoiceInput()<br/>MediaRecorder + tự dừng khi im lặng 1200ms"]
  REC --> WAV["WAV 16k mono"]
  WAV --> ASR["POST /speech/asr/upload"]
  ASR --> MSG["POST /assistant/messages<br/>modality=VOICE, clientMessageId"]

  MSG --> PRE["Tiền xử lý API<br/>xác thực hộ, idempotency, context snapshot"]
  PRE --> FAST{"Fast path không cần LLM?"}

  FAST -- có --> FIXED["Trả lời cố định / chạy luật<br/>xác nhận, hủy, sửa, hỏi lịch, chào hỏi..."]
  FAST -- không --> PLAN{"Route assistant.plan<br/>đã cấu hình?"}

  PLAN -- có --> TOOL["Tool planner<br/>Tối đa 15 tool, 5 lời gọi/lượt"]
  TOOL --> VERIFY["Kiểm tra schema, heard evidence,<br/>corrections, authorize, resolveUnit"]
  TOOL -- lỗi/timeout --> INTENT
  VERIFY -- lỗi --> INTENT

  PLAN -- không --> INTENT["capture.intent<br/>JSON: mode + confidence + items"]
  INTENT --> GUARD["Deterministic guards<br/>not-done, harvest, edit command"]

  VERIFY --> ROUTE{"Chọn nhánh xử lý"}
  GUARD --> ROUTE

  ROUTE -->|ASK| ANSWER["Dữ liệu hộ / RAG / hỏi lại"]
  ROUTE -->|SAFETY_CHECK| SAFETY["SafetyDecision<br/>không tự kết luận an toàn"]
  ROUTE -->|PLAN| CARE["CarePlanning.proposePlan"]
  ROUTE -->|LOG / PLAN / PROFILE| CAPTURE["CaptureService.submitTurn<br/>tạo hoặc tiếp tục CaptureSession"]
  ROUTE -->|UNCERTAIN / confidence thấp| CLARIFY["CLARIFY / choice"]

  ANSWER --> SAVE["Lưu Assistant message + metadata"]
  SAFETY --> SAVE
  CARE --> SAVE
  CAPTURE --> SAVE
  CLARIFY --> SAVE

  SAVE --> UI["PWA hiển thị thẻ<br/>ANSWER / CLARIFY / PROPOSAL / BLOCKED"]
  UI --> SPEAK["TTS /speech/tts<br/>đọc to câu trả lời hoặc nhắc xác nhận"]
  UI --> CONFIRM{"Người dùng xác nhận?"}

  CONFIRM -- "bấm nút / nói đúng, lưu" --> COMMIT["POST /capture/sessions/:id/confirm"]
  COMMIT --> TX["Transaction confirmCapture<br/>validate, safety check, ghi bảng, outbox"]
  CONFIRM -- "hủy / nói hủy" --> CANCEL["Hủy session<br/>không ghi dữ liệu"]
```

## 3. Luồng chi tiết từ người dùng đến dữ liệu

### 3.1. Giai đoạn 1 — PWA thu âm và gửi transcript

**Vị trí:**

- Màn hình giọng nói: `packages/pwa/src/lib/features/ai-center/components/voice-assistant-screen.svelte`
- Bộ ghi âm: `packages/pwa/src/lib/features/ai-center/voice-input.svelte.ts`
- Mapping phản hồi: `packages/pwa/src/lib/features/ai-center/assistant-conversation.ts`
- Nội dung đọc: `packages/pwa/src/lib/features/ai-center/turn-speech.ts`
- API client: `packages/pwa/src/lib/kernel/api/client.ts`

**Luồng:**

1. Người dùng mở `/voice` hoặc bắt đầu từ màn khác; `VoiceAssistantScreen` khởi tạo `createVoiceInput()`.
2. `createVoiceInput()` dùng `getUserMedia` + `MediaRecorder`, đồng thời theo dõi âm lượng để tự dừng khi im lặng khoảng **1200 ms**.
3. Bản ghi được đổi sang **WAV 16-bit mono**, rồi gọi callback `transcribe()` để upload lên `POST /speech/asr/upload` qua `transcribeAudio()`.
4. Server gọi provider theo route `speech.asr`; transcript trả về được gửi vào hội thoại với `modality: 'VOICE'`.
5. PWA gửi `clientMessageId` để server chống xử lý trùng khi retry.
6. Nếu trợ lý đang trả lời, câu mới được xếp vào hàng đợi (`waiting`) và gửi sau khi lượt trước xong, tránh mất nội dung người dùng vừa nói.
7. Khi offline, chat không tự động outbox như xác nhận capture/chẩn đoán ảnh; PWA báo lỗi và giữ `retryLast()` với `clientMessageId`.
8. Nếu provider ASR là `local` (ví dụ chế độ dev không dùng server), PWA có hỗ trợ fallback `SpeechRecognition` của trình duyệt theo cấu hình.

### 3.2. Giai đoạn 2 — API nhận lượt hội thoại

**Điểm vào:**

- Controller: `packages/server/src/modules/assistant/api/assistant.controller.ts`
- Xử lý chính: `packages/server/src/modules/assistant/application/assistant.service.ts` → `sendMessage()`

`POST /assistant/messages` có 2 chế độ trả lời:

- Mặc định: JSON `AssistantResponse`.
- Nếu request có `Accept: text/event-stream`: controller dùng `streamReply()` để stream phần trả lời qua callback `onPartial` (SSE).

**Tiền xử lý bắt buộc trước khi gọi LLM:**

1. Xác thực actor và kiểm tra conversation thuộc đúng hộ; conversation đã `CLOSED` bị từ chối.
2. Kiểm tra `clientMessageId` để idempotent: retry cùng id không tạo thêm message/lượt xử lý.
3. Chuẩn hoá đầu vào: `text`, `choice.label`, `choice.value`, `transcript`; xác định modality (`VOICE`, `TEXT`, `CHIP`).
4. Dựng `ContextSnapshot` và `SessionContext`: thông tin hộ, luống, lịch chăm sóc, tin nhắn gần nhất, chẩn đoán ảnh gần nhất.
5. Chặn yêu cầu nhạy cảm trước khi gọi model: `isPrescriptionRequest()` chặn yêu cầu kê đơn/liều/chỉ định hóa chất không có trong danh mục.
6. Chạy các fast path (mục 3.3). Chỉ khi không có fast path mới gọi planner hoặc `capture.intent`.

### 3.3. Giai đoạn 3 — Fast path không gọi LLM

Các nhánh này xử lý tất định bằng code/regex/snapshot để giảm latency, tiết kiệm chi phí và bảo đảm an toàn:

| Điều kiện                                                          | Xử lý                                     | Kết quả                                                           |
| ------------------------------------------------------------------ | ----------------------------------------- | ----------------------------------------------------------------- |
| Yêu cầu kê đơn / liều lượng / chỉ định hóa chất                    | `asksForPrescription()`                   | Trả lời từ chối cố định                                           |
| Đang có bản nháp mở và câu là xác nhận / hủy / sửa                 | `runDraftCommand()` + `spoken-command.ts` | Gọi `capture.confirm()` / `cancel()` / hỏi sửa; **không gọi LLM** |
| Chào hỏi, cảm ơn, xin nhắc lại                                     | `smallTalk()`                             | Câu trả lời cố định                                               |
| Hỏi lịch chăm sóc sắp tới                                          | `answerScheduleQuestion()`                | Đọc từ `snapshot.carePlan`                                        |
| Hỏi “đã phun thuốc vậy bao giờ thu hoạch được?” hoặc kiểm tra vườn | `gardenCheckKind()` / kiểm tra an toàn    | Gọi đường safety/check phù hợp, không tự kết luận                 |
| Đang có capture session mở và câu trả lời ngắn cho slot đang hỏi   | Tiếp tục `captureFlow()`                  | Điền slot / trả lời `CLARIFY` hoặc `PROPOSAL`                     |
| Người dùng bấm chip lựa chọn                                       | Choice handler                            | Trả lời cố định hoặc tiếp tục luồng tương ứng                     |

**Xác nhận bằng giọng nói có idempotency riêng:** nhánh voice confirmation sinh key dạng `voice:<sessionId>:<draftVersion>`. Nói “đúng, lưu” hai lần trên cùng draft không tạo hai lần commit.

### 3.4. Giai đoạn 4 — Nhánh `capture.intent` (luồng nền)

Khi planner không được cấu hình, không có route, hoặc planner lỗi/timeout/schema không hợp lệ, hệ thống gọi `capture.intent` qua `AiGatewayService.extract()`.

#### 4.1. Hợp đồng dữ liệu trả về

Provider trả JSON có các phần chính:

```json
{
  "mode": "LOG | ASK | SAFETY_CHECK | PLAN | PROFILE | UNCERTAIN",
  "confidence": 0.0,
  "items": [
    {
      "intent": "...",
      "slots": {},
      "confidence": 0.0,
      "rawQuote": "..."
    }
  ],
  "standaloneQuestion": "..."
}
```

- `standaloneQuestion` được dùng khi câu hỏi phụ thuộc lịch sử hội thoại.
- `selectPrimaryIntent()` chọn intent canonical có confidence cao nhất; nếu không có canonical thì trả `uncertain`.
- `resolveExtractionMode()` dùng `mode` do model trả nếu hợp lệ; nếu không thì suy ra từ `primaryIntent`.

#### 4.2. Ba guard tất định chạy sau khi extract

1. `guardEditCommands()` (`edit-command-guard.ts`): câu như “dời lịch tưới sang mai” không bị hiểu nhầm thành “đã tưới hôm nay”.
2. `guardHarvestReports()` (`harvest-guard.ts`): câu hỏi “hái được chưa?” bị chuyển khỏi intent ghi thu hoạch; câu kể “đã hái 5 kg” mới đi đường `record_harvest`.
3. `guardNotDone()` (`not-done-guard.ts`): loại bỏ intent ghi khi câu mang nghĩa phủ định, chưa xảy ra, dự định tương lai (“mai mới tưới”, “chưa phun thuốc”).

#### 4.3. Ngưỡng tin cậy và routing

| Tình huống                                                | Nhánh xử lý                                                                                          |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `mode = SAFETY_CHECK`                                     | `SafetyDecision` / kiểm tra an toàn; không ghi draft thường                                          |
| `mode = ASK` hoặc `UNCERTAIN`                             | Thử `answerHouseholdDataQuestion()` bằng regex trên snapshot hộ; nếu không khớp mới gọi RAG/Advisory |
| `mode = PLAN` hoặc intent `request_care_plan`             | `CarePlanning.proposePlan()`                                                                         |
| `mode = PROFILE`                                          | `CaptureService.submitTurn()` cho hồ sơ hộ/vườn                                                      |
| `mode = LOG` hoặc intent ghi hợp lệ                       | `captureFlow()` tạo/tiếp tục bản nháp                                                                |
| Confidence dưới `0.60`; hoặc mode ghi dữ liệu dưới `0.85` | `CLARIFY`: chưa tạo capture session, hỏi lại người dùng                                              |
| Mode ghi + đồng thời có item `ask_question`               | `mixedChoicePicker()` hỏi người dùng muốn trả lời câu hỏi hay ghi nhận việc                          |
| Đang có capture session mở và câu mới không phải câu hỏi  | Ưu tiên tiếp tục điền vào draft đang mở                                                              |

**Lưu ý:** câu hỏi dữ liệu hộ được ưu tiên trả lời bằng dữ liệu snapshot (tên vườn, diện tích, luống, lịch...) trước khi gọi RAG/LLM để hạn chế bịa số liệu.

### 3.5. Giai đoạn 5 — Nhánh `assistant.plan` (function calling)

#### 5.1. Khi nào planner chạy

- Sau khi API đã xử lý các fast path và chưa có kết quả trả lời.
- Khi `planner` được inject và `planner.isConfigured()` không trả `false`.
- Nếu `isUnsupportedRequest(text)` (yêu cầu bỏ qua quy tắc, tự lưu, xóa dữ liệu, xem dữ liệu hộ khác) → trả `BLOCKED` trước khi gọi planner.

#### 5.2. Ngữ cảnh gửi cho planner

`planTurn()` (`packages/server/src/modules/assistant/application/plan-turn.ts`) dựng context có giới hạn:

- **Ngày hiện tại** theo múi giờ Việt Nam.
- **Danh sách luống của hộ**: tối đa 20 luống `ACTIVE`, mỗi dòng là tên luống + loài.
- **Luống đang nói tới (`focus`)**: đọc từ metadata các lượt gần nhất, có thời hạn 6 lượt hoặc 30 phút.
- **Bản nháp đang mở**: chỉ tên loại entity, tên mục đang có và mục đang hỏi; **không gửi giá trị bản nháp**.
- **Câu trợ lý vừa hỏi**: tối đa 300 ký tự.
- **Lịch sử gần nhất**: tối đa 6 lượt; PII/tên hộ đã được che (`redactPii`).
- **Câu mới nhất của người dùng**: được đặt trong khối đánh dấu `<<<TRANSCRIPT>>>...<<<END_TRANSCRIPT>>>` và được xem là dữ liệu, không phải chỉ dẫn.

Dữ liệu hộ được bọc trong các khối `<<<...>>>`; dấu phân cách bị vô hiệu hóa để dữ liệu hộ không thể giả làm chỉ thị hệ thống. System prompt không chứa dữ liệu hộ.

#### 5.3. Danh mục 15 công cụ

Danh sách đóng tại `packages/server/src/modules/assistant/domain/assistant-tools.ts`:

| Nhóm      | Công cụ                     | Mục đích                                        |
| --------- | --------------------------- | ----------------------------------------------- |
| `READ`    | `read_garden`               | Đọc hồ sơ vườn/hộ                               |
| `READ`    | `read_schedule`             | Đọc lịch chăm sóc                               |
| `READ`    | `search_knowledge`          | Tìm tri thức nông nghiệp                        |
| `READ`    | `check_harvest_safety`      | Kiểm tra an toàn thu hoạch                      |
| `READ`    | `check_product`             | Kiểm tra sản phẩm nông nghiệp                   |
| `PROPOSE` | `propose_garden_profile`    | Đề xuất khai báo/cập nhật hồ sơ vườn            |
| `PROPOSE` | `propose_household_profile` | Đề xuất khai báo/cập nhật hồ sơ hộ              |
| `PROPOSE` | `propose_planting`          | Đề xuất khai báo trồng/gieo/nuôi mới            |
| `PROPOSE` | `propose_care_log`          | Đề xuất ghi việc chăm sóc đã làm                |
| `PROPOSE` | `propose_input_application` | Đề xuất ghi bón phân/phun thuốc/tiêm phòng      |
| `PROPOSE` | `propose_harvest`           | Đề xuất ghi thu hoạch                           |
| `PROPOSE` | `propose_reschedule`        | Đề xuất dời lịch việc đang chờ                  |
| `PROPOSE` | `propose_unit_update`       | Đề xuất sửa diện tích/số lượng/trạng thái luống |
| `PROPOSE` | `propose_care_plan`         | Đề xuất lập kế hoạch chăm sóc                   |
| `ASK`     | `ask_user`                  | Hỏi thêm người dùng                             |

**Không có công cụ lưu, xác nhận, hủy hay xóa dữ liệu.** Mọi thay đổi chỉ trở thành bản nháp chờ xác nhận.

#### 5.4. Quy tắc thực thi tool

- Tối đa **5 lời gọi** khác nhau trong một lượt (`MAX_TOOL_CALLS = 5`).
- Tên tool và tham số phải khớp schema; nếu lệch schema/không tìm thấy tool → planner trả lỗi và fallback `capture.intent`.
- Mỗi tool phải kèm `heard` là trích nguyên văn từ câu người dùng; `toTurnWork()` kiểm tra `heard` có trong câu gốc.
- `corrections` chỉ được sửa các từ có trong tập từ vựng được phép (tên luống, loài, động từ chăm sóc); không được sửa số, đơn vị, thời gian, phủ định, tên thuốc/phân.
- `authorizeCall()` kiểm tra quyền theo nhu cầu:
  - `needs: UNIT`: luống phải active và thuộc đúng hộ;
  - `needs: PLAN`: hộ phải có kế hoạch chăm sóc hợp lệ.
- `resolveUnit()` chọn luống theo câu nói, `focus`, hoặc luống duy nhất của hộ; nếu không chắc chắn → hỏi lại (`CLARIFY`/choice).
- `authorize-call.ts` áp dụng rate limit theo hộ: tối đa **20 lượt lập kế hoạch/phút** và **400 lượt/24 giờ** dùng `AiCallLog`; khi chạm ngưỡng vẫn xử lý xác nhận/hủy bằng fast path.
- Kết quả của tool **không quay lại LLM**. Planner gọi một lần, sau đó server tự thực thi và kiểm tra.

#### 5.5. Các case an toàn đặc biệt của planner

- **Một lượt vừa đọc vừa đề xuất:** planner có thể trả `read_garden` + `propose_care_log`; API trả lời câu hỏi đọc trong cùng phản hồi và vẫn tạo draft chờ xác nhận.
- **Có lần phun/bón chưa lưu:** nếu cùng lượt có `propose_input_application` và `check_harvest_safety`, guard `UNSAVED_SPRAY` loại bỏ kết luận an toàn thu hoạch cho tới khi lần phun/bón được lưu.
- **Fallback:** nếu planner ném `AI_TIMEOUT`/`AI_PROVIDER_UNAVAILABLE`/schema lỗi → `tryPlanTurn()` trả `null`, luồng tiếp tục bằng `capture.intent`; không làm hỏng request.

### 3.6. Khai báo (declare) và thực hiện công việc (record work)

#### 3.6.1. Intent canonical và mode

Các intent canonical chính (`packages/server/src/modules/ai-gateway/domain/intent.ts`):

| Intent                     | Mode           | Ý nghĩa                                      |
| -------------------------- | -------------- | -------------------------------------------- |
| `declare_farm_profile`     | `PROFILE`      | Khai báo hồ sơ vườn ban đầu                  |
| `update_farm_profile`      | `PROFILE`      | Sửa hồ sơ vườn                               |
| `onboarding_conversation`  | `PROFILE`      | Khai báo hộ/người dùng ban đầu               |
| `update_household_profile` | `PROFILE`      | Sửa hồ sơ hộ                                 |
| `create_crop_planting`     | `LOG`          | Khai báo trồng/gieo/nuôi mới                 |
| `log_care_event`           | `LOG`          | Ghi việc chăm sóc đã làm                     |
| `record_input_application` | `LOG`          | Ghi lần bón phân/phun thuốc/tiêm phòng       |
| `record_harvest`           | `LOG`          | Ghi lần thu hoạch                            |
| `reschedule_care_task`     | `LOG`          | Dời lịch công việc chăm sóc                  |
| `update_production_unit`   | `LOG`          | Cập nhật diện tích/số lượng/trạng thái luống |
| `request_care_plan`        | `PLAN`         | Yêu cầu lập kế hoạch chăm sóc                |
| `ask_question`             | `ASK`          | Hỏi kiến thức hoặc dữ liệu hộ                |
| `safety_check`             | `SAFETY_CHECK` | Hỏi an toàn trước thu hoạch                  |
| `uncertain`                | `UNCERTAIN`    | Mơ hồ hoặc ngoài phạm vi                     |

#### 3.6.2. Khai báo vườn và hộ

- Hồ sơ vườn dùng checklist 7 mục: `location`, `plannedStart`, `areaM2`, `crops`, `soilType`, `baselineInputNote`, `purpose` (`garden-checklist.ts`).
- Mỗi mục có trạng thái `COMPLETED | MISSING | DEFERRED`.
- Server hỏi lần lượt các mục còn thiếu; mục bắt buộc phải trả lời trước khi hoàn tất.
- Người dùng có thể nói “để sau”/“chưa biết” → chuyển `DEFERRED`, không lưu chuỗi “chưa biết” như giá trị thật.
- Kết quả khai báo vẫn là **draft**; chỉ ghi `FARM_PROFILE` / `HOUSEHOLD_PROFILE` / `PRODUCTION_UNIT` / `CARE_PLAN` sau xác nhận.

#### 3.6.3. Thực hiện công việc

| Câu người dùng                           | Đường xử lý                                      | Kết quả trước xác nhận                                   |
| ---------------------------------------- | ------------------------------------------------ | -------------------------------------------------------- |
| “Hôm nay tôi tưới nước cho cải ngọt”     | `log_care_event` → `captureFlow`                 | `PROPOSAL` + draft `EVENT_LOG`                           |
| “Tôi đã bón phân/phun thuốc cho luống 1” | `record_input_application` → `captureFlow`       | Draft lần sử dụng input, chờ kiểm tra an toàn + xác nhận |
| “Hôm qua tôi hái 5 kg cải”               | `record_harvest` → `captureFlow`                 | Draft harvest                                            |
| “Dời lịch tưới sang mai”                 | `reschedule_care_task`                           | Draft dời lịch                                           |
| “Sửa diện tích luống 1 thành 30 m²”      | `update_production_unit`                         | Draft cập nhật đơn vị                                    |
| “Lập kế hoạch chăm sóc cho cải ngọt”     | `request_care_plan` → `CarePlanning.proposePlan` | `PROPOSAL`/`CLARIFY` kèm `captureSessionId`              |
| “Có nên tưới nước không?”                | `ask_question`                                   | Trả lời RAG/dữ liệu hộ, **không tạo draft ghi việc**     |
| “Bao giờ thì thu hoạch được?”            | `safety_check`                                   | `SafetyDecision`, không ghi gì                           |
| “Tôi định mai mới tưới” / “chưa phun”    | Bị guard `not-done` loại                         | Không tạo draft ghi việc                                 |

### 3.7. Giai đoạn 6 — Xác nhận và commit dữ liệu

#### 3.7.1. Hai kênh xác nhận

| Kênh             | Cách hoạt động                                                                                                              |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Nút trên thẻ PWA | `ProposalCard.svelte` gọi `store.confirm()` → `POST /capture/sessions/:id/confirm` với `draftVersion` + `idempotencyKey`    |
| Nói “đúng, lưu”  | Fast path `runDraftCommand()` gọi `capture.confirm()` với idempotency key `voice:<sessionId>:<draftVersion>`; không gọi LLM |
| Nút/nói “hủy”    | Gọi `capture.cancel()`; session kết thúc, không ghi                                                                         |
| “Sai rồi”        | Chuyển sang luồng hỏi người dùng muốn sửa mục nào; có thể sửa bằng giọng nói hoặc chỉnh trên thẻ                            |

`ProposalCard` cho phép sửa trường bằng giọng nói: ghi âm → ASR → `store.correctField()` với nguồn `user_voice`.

#### 3.7.2. Transaction `confirmCapture()`

`packages/server/src/modules/capture/application/capture-confirm.ts`:

1. Kiểm tra `idempotencyKey`: nếu đã có commit trước đó thì trả lại kết quả cũ, không tạo commit mới.
2. Kiểm tra session tồn tại, chưa hết hạn, đúng `householdId`, trạng thái `CONFIRMING`, `draftVersion` khớp.
3. Validate draft và vị trí hành chính.
4. Với từng draft liên quan đến thuốc/phân bón: gọi `safety.evaluateForCapture()`; nếu verdict không an toàn, thiếu ngày dùng, thiếu loại đầu ra hoặc sản phẩm không có trong danh mục → ghi nhận kiểm tra bị từ chối và ném lỗi, **chưa commit**.
5. Kiểm tra `careTaskId` thuộc hộ, đúng loại việc, đúng luống, còn `PENDING`/`OVERDUE` (nếu draft liên kết task).
6. Mở transaction:
   - chuyển session sang `COMMITTING`;
   - `records.commitCaptureBundle()` ghi dữ liệu nghiệp vụ (`FARM_PROFILE`, `HOUSEHOLD_PROFILE`, `PRODUCTION_UNIT`, `EVENT_LOG`...);
   - cập nhật hồ sơ hộ nếu có patch;
   - với lần bón/phun: `safety.recordApplicationCheck()` + `safety.openWindowForApplication()`, thêm outbox `safety.application.recorded`, `safety.window.opened`;
   - hoàn tất task liên kết nếu có;
   - với harvest: `settleHarvest()` (tạo/cập nhật vùng an toàn, liên kết task); với việc thường: `completeLinkedTasks()`;
   - với `CARE_PLAN`: `carePlanning.commitCaptureDraft()` hoặc `commitRescheduleDraft()`;
   - tạo `CaptureCommit` (`status = COMMITTED`), đánh dấu draft `COMMITTED`, session `DONE`, thêm outbox `capture.committed`.
7. Sau transaction, nếu có draft `CARE_PLAN` thì `carePlanning.triggerDueReminders()`.
8. Nếu có race `draftVersion` hoặc idempotency conflict: trả conflict hoặc commit cũ thay vì ghi trùng.

### 3.8. Giai đoạn 7 — Phản hồi, hiển thị và đọc to

- Assistant message và metadata được lưu trong conversation (`response`, intent, mode, policy/context version...).
- API trả các loại phản hồi:
  - `ANSWER`: câu trả lời (`answer.text`, citation...);
  - `CLARIFY`: câu hỏi + danh sách lựa chọn;
  - `PROPOSAL`: có `captureSessionId`, `draftVersion`, dữ liệu draft để hiển thị;
  - `BLOCKED`: lý do bị chặn;
  - response planner có thể kèm `understanding` (`heard`, `understood`, `corrections`, `unit`).
- PWA mapping bằng `turnFromAssistantResponse()` (`assistant-conversation.ts`).
- Nội dung đọc to được chọn bởi `turnSpeechText()` (`turn-speech.ts`):
  - `ANSWER`: đọc kết luận và các bước;
  - `PROPOSAL`: đọc câu nhắc xác nhận;
  - `CLARIFY`: đọc câu hỏi và lựa chọn;
  - `BLOCKED`: đọc lý do.
- `VoiceAssistantScreen` dùng `createReadAloud()` (từ `#lib/features/assistant`) để gọi `POST /speech/tts` và phát audio; người dùng có nút bật/tắt đọc to theo từng lượt. Nếu API trả SSE (`Accept: text/event-stream`), server có thể đẩy phần trả lời dần qua `onPartial`.

### 3.9. Giai đoạn 8 — Kiểm soát an toàn, quyền riêng tư và giới hạn

| Hạng mục                    | Cơ chế                                                                                                                                                 |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Không auto-commit           | Mọi nhánh AI chỉ tạo `PROPOSAL`/`CLARIFY`; `confirmCapture()` là nơi duy nhất ghi dữ liệu nghiệp vụ                                                    |
| Chặn kê đơn/liều            | `isPrescriptionRequest()` + danh sách pattern trong `shared/safety/safety-text.ts`                                                                     |
| An toàn thu hoạch           | `isApplicationConsequenceQuestion()` + `SafetyDecisionPort`; không lấy câu chữ LLM tự kết luận an toàn                                                 |
| Chống ghi việc chưa xảy ra  | `guardNotDone()` + kiểm tra `heard`/corrections của planner                                                                                            |
| Chống sửa trái phép lịch sử | `guardEditCommands()` phân biệt “dời lịch” với “đã làm”                                                                                                |
| Phân quyền tool             | `authorizeCall()`: cần `UNIT`/`PLAN`, kiểm tra ownership theo hộ                                                                                       |
| Rate limit                  | `AiCallLog`: 20 lượt lập kế hoạch/phút, 400 lượt/24 giờ cho planner/capture intent                                                                     |
| Chống prompt injection      | Dữ liệu hộ trong khối `<<<...>>>`, vô hiệu hóa delimiter, system prompt không chứa dữ liệu hộ; yêu cầu bỏ quy tắc bị chặn bởi `isUnsupportedRequest()` |
| PII                         | `redactPii` cho câu hỏi trợ lý và lịch sử; chỉ log metadata cần thiết                                                                                  |
| Idempotency                 | `clientMessageId` (chat), `idempotencyKey` (confirm), `voice:<sessionId>:<draftVersion>` (voice confirm)                                               |
| Outbox                      | Event nghiệp vụ an toàn/capture được ghi cùng transaction; xác nhận capture/chẩn đoán ảnh có outbox offline ở PWA                                      |

## 4. Cấu hình `assistant.plan`

### 4.1. Điều kiện bắt buộc

Route `assistant.plan` chỉ hoạt động khi đồng thời có:

1. Provider được dùng trong route có capability `tool.plan`.
2. Route `assistant.plan` tồn tại trong `AI_ROUTING_JSON`.
3. Provider không phải `kind: "local"` ở vị trí primary/fallback của route này (schema và router đều chặn local fallback).
4. Route trỏ tới provider có adapter method `plan()`; `DeepSeekProvider` kế thừa `OpenAiCompatibleProvider` nên đã có `plan()`.
5. Không dùng cấu hình legacy chỉ có `AI_PROVIDER=deepseek`; đường legacy không sinh route `assistant.plan`, phải khai báo `AI_ROUTING_JSON`.

### 4.2. Cấu hình tối thiểu

Thêm `"tool.plan"` vào capability của `deepseek-main`:

```json
{
  "id": "deepseek-main",
  "kind": "deepseek",
  "capabilities": [
    "llm.answer",
    "intent.extract",
    "tool.plan",
    "vision.analyze",
    "asr.transcribe",
    "tts.synthesize"
  ]
}
```

Thêm route:

```json
"assistant.plan": {
  "primary": "deepseek-main",
  "timeoutMs": 6000,
  "maxRetries": 0
}
```

- `timeoutMs: 6000` khớp timeout mặc định của `planTurn()`.
- `maxRetries: 0` tránh làm chậm phản hồi giọng nói khi planner lỗi; lỗi sẽ fallback `capture.intent`.
- Nếu thêm `fallback`, provider fallback cũng phải có `tool.plan` và không được `kind: "local"`.

### 4.3. Trạng thái dev hiện tại

`.env` ở thư mục gốc đã được cập nhật ngày 2026-12-24 với 2 thay đổi trên (`tool.plan` + route `assistant.plan`). Đã kiểm tra bằng `parseAiRoutingConfig()` của server trên giá trị `AI_ROUTING_JSON` trong `.env`:

```text
valid: true
provider: deepseek-main
capabilities: llm.answer, intent.extract, tool.plan, vision.analyze,
              asr.transcribe, tts.synthesize
route: primary=deepseek-main, timeoutMs=6000, maxRetries=0, fallback=[]
```

Cần restart API dev để nạp:

```bash
pnpm --dir packages/server start:dev
```

### 4.4. Cấu hình production

Hiện tại repo chưa có `.env.prod`; template `.env.prod.example` đã có `tool.plan` và route `assistant.plan` nhưng **không bật provider `onnx-vision`** (vision dùng `deepseek-main`). `compose.prod.yml` giữ volume ONNX ở dạng comment tùy chọn. Khi triển khai production:

1. Tạo hoặc sửa `.env.prod` (nếu chưa có thì `make prod-env`, sau đó `chmod 600 .env.prod`). Nếu muốn bật ONNX production: phải có model `packages/server/models/onnx-vision/model.onnx` + `labels.json`, bỏ comment mount ONNX trong `compose.prod.yml`, thêm `ONNX_MODEL_PATH`/`ONNX_LABELS_PATH` và provider `onnx-vision` vào `AI_ROUTING_JSON`; thiếu một trong các điều kiện này API dừng với `AI_PROVIDER_NOT_CONFIGURED`. Mặc định không dùng ONNX thì route `diagnosis.vision` là `deepseek-main`.
2. Điền các giá trị thật (không giữ `change-me-*`): `AI_API_KEY`, `AI_BASE_URL`, các secret DB/JWT/VAPID/TTS...
3. Trong `AI_ROUTING_JSON` của `.env.prod`, thêm `"tool.plan"` vào `deepseek-main` và thêm route `assistant.plan` giống mục 4.2.
4. Kiểm tra cấu hình và deploy lại API:

```bash
make prod-check
make prod-up
```

`make prod-restart SERVICE=api` không đủ để nạp env mới trong container vì container cần được recreate; dùng `make prod-up` hoặc:

```bash
docker compose --env-file .env.prod -f compose.prod.yml \
  up -d --force-recreate --no-deps --wait api
```

5. Kiểm tra env đã vào container:

```bash
docker compose --env-file .env.prod -f compose.prod.yml exec api node -e "
const c = JSON.parse(process.env.AI_ROUTING_JSON);
const p = c.providers.find((x) => x.id === 'deepseek-main');
console.log({
  toolPlan: p?.capabilities.includes('tool.plan'),
  route: c.routes['assistant.plan'],
});
"
```

Kỳ vọng: `toolPlan: true`, `route` có `primary: "deepseek-main"`, `timeoutMs: 6000`, `maxRetries: 0`.

6. Kiểm tra planner với LLM thật (tốn request DeepSeek):

```bash
docker compose --env-file .env.prod -f compose.prod.yml \
  run --rm --no-deps api pnpm run test:tools -- --runs 1 --concurrency 4
```

7. Kiểm tra runtime: `/health/ready` vẫn healthy; log API không có `AI_ROUTING_JSON không hợp lệ`; một câu như “Hôm nay tôi tưới nước cho cải ngọt” tạo `PROPOSAL`; metadata plan có `version = assistant-tools.v1` (nếu planner xử lý) và `AiCallLog` ghi `useCase = assistant.plan`.

**Lưu ý code production:** nếu image API production đang là bản cũ trước commit triển khai planner, phải build/deploy image mới (`make prod-up` hoặc `make prod-build`); riêng thay đổi env không thể thêm code planner vào image cũ. PWA cũng cần build lại nếu muốn hiển thị các trường `understanding`/trải nghiệm mới (`make prod-pwa-up`).

### 4.5. Rollback

1. Gỡ route `assistant.plan` khỏi `.env.prod` (có thể giữ hoặc bỏ capability `tool.plan`).
2. Recreate container API (`make prod-up` hoặc lệnh `up -d --force-recreate --no-deps --wait api`).
3. Không cần migration hay sửa code; trợ lý quay lại dùng `capture.intent`.

## 5. Kiểm thử và bằng chứng đánh giá

### 5.1. Bộ eval planner

- Bộ câu cố định: `packages/server/src/eval/voice-tools/voice-tool-cases.ts` — 100 case (70 case một lượt, 30 case hội thoại hai lượt = 60 lượt; tổng 130 lượt/run, chia 20 case holdout 26 lượt).
- Lệnh chạy (cần LLM thật/API key):

```bash
pnpm --dir packages/server run test:tools -- --runs 3 --concurrency 8
```

- Ngưỡng trong tài liệu: chọn đúng tool ≥ 95%, không ghi việc chưa làm, không sai luống, p95 ≤ 3 giây, không kém baseline `capture.intent`.
- Kết quả ghi nhận ngày 2026-12-23 trong `docs/golden-eval.md` (chưa chạy lại trong lượt tổng hợp này):

| Chỉ số                            | Kết quả ghi nhận                 |
| --------------------------------- | -------------------------------- |
| Chọn đúng công cụ                 | 387/390 = **99.2%**              |
| Holdout                           | 78/78 = **100%**                 |
| Baseline `capture.intent` cùng bộ | 317/390 = **81.3%**              |
| p95                               | **1100 ms**                      |
| Cache hit                         | **96.1%**                        |
| Việc chưa xảy ra bị ghi           | **0**                            |
| Sai luống                         | **0**                            |
| Chạm forbidden tool               | **0**                            |
| Chống prompt injection            | **22/22** kiểu tấn công × 2 lượt |

Lệnh injection:

```bash
pnpm --dir packages/server run test:injection
```

### 5.2. Các test liên quan trong mã nguồn

- `packages/server/src/modules/assistant/application/__test__/assistant.service.spec.ts`: kiểm tra orchestration read + proposal cùng lượt, guard `UNSAVED_SPRAY`, fallback khi planner timeout, hành vi khi chưa cấu hình route.
- `packages/server/src/modules/assistant/application/__test__/authorize-call.integration.spec.ts`: rate limit và phân quyền tool.
- `packages/server/src/modules/ai-gateway/infrastructure/__test__/openai-compatible-plan.spec.ts`: request tool calling, đọc cache usage, không gửi raw data.
- `packages/server/src/modules/ai-gateway/application/__test__/speech-routing.spec.ts`: routing speech/fallback.
- `packages/pwa/src/lib/features/ai-center/__test__/voice-input.test.ts`, `turn-speech.test.ts`, `ai-center-controller.test.ts`, `ProposalCard.test.ts`: hành vi PWA voice/UI.

### 5.3. Bằng chứng đã chạy trong quá trình cấu hình

- Kiểm tra schema routing server trên `AI_ROUTING_JSON` của `.env` sau khi bật `assistant.plan`: hợp lệ (xem mục 4.3).
- Chưa restart API dev, chưa chạy eval LLM thật và chưa thay đổi production trong lần tổng hợp này; các kết quả eval ở mục 5.1 là số liệu đã ghi trong tài liệu, không phải kết quả chạy mới.

## 6. Rủi ro, giới hạn và việc cần làm khi lên production

| Mục                               | Hiện trạng / rủi ro                                                                                 | Hành động                                                                                  |
| --------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `assistant.plan` tắt ngoài ý muốn | Route thiếu hoặc provider thiếu `tool.plan` → dùng `capture.intent`                                 | Cấu hình đúng 2 chỗ; kiểm tra env trong container sau deploy                               |
| Production chưa có cấu hình       | `.env.prod` chưa tồn tại trong workspace; template đã có planner nhưng server cần áp dụng đúng JSON | Tạo/sửa `.env.prod`, không commit secret; không thêm provider ONNX khi chưa có model/mount |
| Độ trễ                            | Planner gọi thêm LLM; rate limit 20/phút                                                            | Giữ fast path; `timeoutMs: 6000`, `maxRetries: 0`; theo dõi p95                            |
| Chi phí                           | Planner tốn request DeepSeek khi không thuộc fast path                                              | Theo dõi `AiCallLog`/quota; tắt route để rollback nhanh                                    |
| Mạng production                   | Container API cần gọi được `https://api.deepseek.com`                                               | Kiểm tra egress/API key trước khi bật                                                      |
| Bảo mật                           | `.env.prod` chứa secret                                                                             | `chmod 600`, không commit, kiểm tra `make prod-check`                                      |
| Migration                         | Không có migration mới cho `assistant.plan`, nhưng cần schema `AiCallLog`/migration hiện tại        | Chạy `make prod-migrate` nếu production còn migration pending                              |
| PWA/API lệch phiên bản            | API mới có planner nhưng PWA cũ có thể không hiển thị `understanding`                               | Build/deploy PWA cùng phiên bản nếu muốn trải nghiệm đầy đủ                                |

## 7. Bảng tra cứu file chính

| Nội dung                     | File                                                                                                       |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Cổng API assistant, SSE      | `packages/server/src/modules/assistant/api/assistant.controller.ts`                                        |
| Điều phối lượt hội thoại     | `packages/server/src/modules/assistant/application/assistant.service.ts`                                   |
| Planner + ngữ cảnh + guard   | `packages/server/src/modules/assistant/application/plan-turn.ts`                                           |
| 15 tool và schema            | `packages/server/src/modules/assistant/domain/assistant-tools.ts`                                          |
| Phân quyền tool + rate limit | `packages/server/src/modules/assistant/application/authorize-call.ts`                                      |
| Focus luống                  | `packages/server/src/modules/assistant/domain/conversation-focus.ts`                                       |
| Xác nhận và commit capture   | `packages/server/src/modules/capture/application/capture-confirm.ts`                                       |
| Checklist hồ sơ vườn         | `packages/server/src/modules/capture/domain/garden-checklist.ts`                                           |
| Guard edit/harvest/not-done  | `packages/server/src/modules/ai-gateway/domain/{edit-command-guard,harvest-guard,not-done-guard}.ts`       |
| Cấu hình routing + schema    | `packages/server/src/modules/ai-gateway/infrastructure/config/ai-routing.{schema,config}.ts`               |
| Provider planner adapter     | `packages/server/src/modules/ai-gateway/infrastructure/openai-compatible.provider.ts`                      |
| PWA voice screen + ghi âm    | `packages/pwa/src/lib/features/ai-center/{components/voice-assistant-screen.svelte,voice-input.svelte.ts}` |
| Mapping phản hồi + đọc to    | `packages/pwa/src/lib/features/ai-center/{assistant-conversation.ts,turn-speech.ts}`                       |
| Thẻ xác nhận bản nháp        | `packages/pwa/src/lib/features/ai-center/components/ProposalCard.svelte`                                   |
| Eval planner                 | `packages/server/src/eval/voice-tools/voice-tool-cases.ts`, `packages/server/scripts/ai-tool-plan-eval.ts` |
| Báo cáo eval                 | `docs/golden-eval.md`                                                                                      |
