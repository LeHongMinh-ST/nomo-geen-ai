# NomoGreen AI — Kế hoạch kỹ thuật & mô hình triển khai

> Phiên bản: 0.6 (bổ sung yêu cầu bắt buộc chuyển màn mượt như app native) · Ngày: 2026-12-16
> Tài liệu nghiệp vụ chuẩn: `docs/phan-tich-nghiep-vu.md` (luồng 7.11, quy tắc `BR-CV-*` mục 8.4, toán nghiệp vụ mục 10, phạm vi & mock mục 11–13).
>
> **Phạm vi tài liệu:** tài liệu này chỉ chứa **phần kỹ thuật**: mô hình dữ liệu kỹ thuật & kiểm toán (§1), thuật toán/tham số hội thoại 0-text (§2), kiến trúc, hợp đồng API/schema, state machine, NLP/ASR/TTS/LLM guardrails, lưu trữ/offline, stack, lộ trình kiểm thử và rủi ro kỹ thuật (§3). Các quyết định nghiệp vụ vẫn lấy từ tài liệu nghiệp vụ; nếu xung đột, tài liệu nghiệp vụ thắng.
>
> **Quy ước trạng thái:** `[Chuẩn hóa mới]` = bổ sung từ v0.3; `[cần chốt]` = tham số/quyết định kỹ thuật chờ chốt; `[Kế hoạch kỹ thuật]` = đề xuất triển khai, chưa phải cam kết đã có hạ tầng/nhà cung cấp.
>
> **Quy ước tham chiếu:** các số hiệu khác §1–§3 của tài liệu này (vd 4.1–4.8, 7.11, 8.4, 10.1, 10.3, 13.4) là tham chiếu sang `docs/phan-tich-nghiep-vu.md`.
>
> **Cập nhật v0.5:** chốt hướng **PWA-first** cho MVP R1 — frontend Svelte 5 + SvelteKit SPA + TypeScript (không React/Flutter), backend modular monolith NestJS + Fastify + PostgreSQL; giữ đường thoát native shell (Capacitor/TWA) cùng mã nguồn khi PWA không đáp ứng. Chi tiết §3.9.
>
> **Cập nhật v0.6:** ghi nhận **yêu cầu bắt buộc "mượt như app native"** cho mọi chuyển màn/điều hướng/tương tác chính của PWA: dùng View Transitions API + SvelteKit `onNavigate`, app-shell cố định, preload/caching/skeleton và gate đo trên thiết bị thật (§3.9.1–§3.9.2, §3.10). Nếu PWA không đạt gate thì **bắt buộc chuyển sang đường thoát native** (§3.9.3), không hạ chuẩn và không coi là đạt MVP.

---

## 1. Mô hình dữ liệu kỹ thuật & kiểm toán

### 1.1 Kiểm toán & nguyên tắc dữ liệu kỹ thuật

- Rule Engine tổ chức thành **gói quy tắc** `crop` · `livestock` · `aqua` · `cross`, mỗi gói có phiên bản riêng; `DECISION_CHECK` lưu phiên bản gói + tham số đã dùng.
- Input snapshot phải đủ để tái dựng kết luận tại thời điểm kiểm tra (kể cả dữ liệu thời tiết snapshot, lịch sử nhật ký liên quan, nhãn vật tư phiên bản lúc dùng).
- Các bảng sự kiện (`EVENT_LOG`, `SAFETY_WINDOW`, `HARVEST`, `DECISION_CHECK`) là **append-only** hoặc sửa bằng bản ghi điều chỉnh có liên kết; xóa cứng chỉ qua quy trình xóa dữ liệu cá nhân theo quyền riêng tư.
- Dữ liệu ngoài (thời tiết, giá, ảnh) lưu snapshot tối thiểu (giá trị dùng + thời điểm lấy + nguồn) để giải thích kết luận sau này.
- Hội thoại thu thập dữ liệu: `CAPTURE_TURN`/`ENTITY_DRAFT` là append-only audit; commit chỉ tạo bản ghi nghiệp vụ một lần theo `idempotency_key`. Không ghi raw audio vào DB nghiệp vụ; audio thô có TTL, nếu người dùng đồng ý giữ để đánh giá chất lượng thì có cờ `consent_for_eval` riêng và không dùng cho huấn luyện nếu chưa có thỏa thuận.
- `CAPTURE_SESSION` lưu ngữ cảnh tối thiểu và phiên bản ASR/NLU/prompt/schema/rule pack; log không chứa số điện thoại/địa chỉ chi tiết không cần thiết (che PII). Chỉ người dùng/hộ có quyền mới được commit/đọc phiên của mình; service nội bộ gọi LLM qua gateway đã kiểm soát dữ liệu.

### 1.2 Mô hình dữ liệu hội thoại thu thập dữ liệu (0-text)

```mermaid
erDiagram
    USER ||--o{ CAPTURE_SESSION : "mở"
    CAPTURE_SESSION ||--o{ CAPTURE_TURN : "gồm"
    CAPTURE_SESSION ||--o{ ENTITY_DRAFT : "tạo"
    CAPTURE_SESSION ||--o| CAPTURE_COMMIT : "xác nhận"
    ENTITY_DRAFT ||--o{ CAPTURE_TURN : "hỏi/đáp theo slot"
```

| Thực thể          | Thuộc tính chính                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CAPTURE_SESSION` | id, user_id/household_id, channel (`voice/text/photo/onboarding`), context (farm_id/site_id/unit_id/screen/locale/timezone), intent_code, target_entity_type, state (`collecting/clarifying/confirming/committing/done/abandoned/expired`), schema_version, asr_version, nlu_model_version, rule_pack_version, started_at, last_activity_at, expires_at, offline_origin, created_at                                                                                                                                                   |
| `CAPTURE_TURN`    | id, session_id, turn_index, role (`user/assistant/system`), modality (`voice/text/chip/photo/gps/confirm`), raw_text/transcript, asr_confidence, normalized_text, intent_candidates (JSON), extracted_slots (JSON), assistant_question (slot_code + câu hỏi + chips + allow_skip), slot_answered, created_at; audio_ref chỉ lưu tạm nếu cần nghe lại, có TTL                                                                                                                                                                          |
| `ENTITY_DRAFT`    | id, session_id, draft_version, bundle_group, entity_type (`FARM/SITE/PRODUCTION_UNIT/EVENT_LOG/HARVEST/REMINDER/…`), operation (`create/update/append`), target_entity_id (nếu sửa), payload (JSONB theo schema_version), field_provenance (JSONB: path, value, source, raw_quote, extractor, confidence, status `auto/confirmed/approx/unknown/deferred/rejected`, requires_confirm), missing_slots, validation_errors, status (`draft/awaiting_confirm/stale/committed/discarded/expired`), idempotency_key, created_at, updated_at |
| `CAPTURE_COMMIT`  | id, session_id, draft_version, confirmed_turn_id, idempotency_key (unique), status (`committed/rolled_back/failed`), created_refs (JSON: entity_type + id), rule_pack_version, validator_version, committed_at, error_code/message                                                                                                                                                                                                                                                                                                    |
| Mở rộng nhỏ       | `SPECIES`/`PRODUCT`: thêm `catalog_status` (`VERIFIED/UNVERIFIED/LIMITED`) và `aliases`; `LOCAL_NAME` thêm `aliases` + `is_generic`; `PRODUCTION_UNIT` lưu `catalog_status` trong payload hoặc tham chiếu species UNVERIFIED. Schema intent/slot nằm trong code/config có `schema_version` (chưa cần bảng riêng ở R1); nếu cần chỉnh không deploy thì mới chuyển sang bảng cấu hình.                                                                                                                                                  |

- **Nguồn giá trị (`field_provenance.source`)** cố định: `user_voice`, `user_text`, `user_chip`, `user_skip`, `photo_ocr`, `context`, `default`, `import`. Không có nguồn `llm_guess`; nếu LLM suy ra từ ngữ cảnh thì phải là `context` + hiển thị + xác nhận, không dùng cho trường an toàn.
- **Vòng đời phiên (đề xuất `[cần chốt]`):** phiên đang hoạt động hết hạn sau 30 phút không tương tác; bản nháp chưa commit giữ tối đa 24 giờ để người dùng quay lại (hoặc xóa ngay khi bấm Hủy); audio thô xóa sau khi chuyển lời hoặc TTL ≤ 24 giờ, trừ khi có đồng ý giữ cho đánh giá. `CAPTURE_SESSION`/`ENTITY_DRAFT` đã commit giữ cho kiểm toán theo chính sách lưu trữ, không thay thế bảng nghiệp vụ.
- **Tích hợp một nguồn dữ liệu:** commit ghi `SITE`/`PRODUCTION_UNIT`/`EVENT_LOG`/`REMINDER`/`HARVEST` như bình thường, cập nhật `updated_at`/outbox; `EVENT_LOG.source` thêm `voice_capture`/`conversation_capture`; các module khác đọc dữ liệu đã commit, không đọc trực tiếp `ENTITY_DRAFT`. Nhờ vậy hội thoại trở thành _một bề mặt nhập liệu_, không tạo mô hình dữ liệu song song.

---

## 2. Thuật toán hội thoại 0-text & tham số đề xuất

> **Mục tiêu:** chuẩn hóa cách hệ thống quyết định khi nào tự điền, khi nào hỏi, hỏi slot nào trước, dừng khi nào và đo mức “ít nhập liệu”. Mọi ngưỡng dưới đây là đề xuất `[cần chốt]`, lưu trong cấu hình có phiên bản và ghi vào `CAPTURE_SESSION`/`ENTITY_DRAFT`.

### 2.1 Độ tin cậy trích xuất & luật điền/hỏi slot

Gọi `u` là câu nguồn (transcript/chữ + ngữ cảnh), `s` là một slot, `V_s` là tập giá trị hợp lệ (loài, giống, đơn vị, ngày, số lượng…). Xác suất từng giá trị phải là **xác suất đã hiệu chỉnh** trên tập kiểm thử tiếng Việt thực tế (không dùng trực tiếp điểm thô của LLM/ASR chưa hiệu chỉnh):

```
p_s(v) = P(value_slot = v | u, context)        đã hiệu chỉnh
p1 = max_v p_s(v)                              (khi chỉ có 1 ứng viên: p1 = xác suất khớp danh mục)
p2 = giá trị lớn thứ hai
Δ_s = p1 − p2
```

Khi chưa hiệu chỉnh được hoặc slot an toàn: dùng kiểm tra xác định (khớp từ điển 1-1, parser số/ngày/đơn vị, xác nhận thủ công) thay cho ngưỡng xác suất; mặc định bảo thủ là **hỏi lại**, không tự điền.

```
Nếu người dùng đã chọn "Không biết / Để sau":
    status = deferred/unknown → dừng hỏi slot này trong phiên

Nếu p1 ≥ T_auto[nhóm] và Δ_s ≥ Δ_min[nhóm] và Validator(s) = PASS:
    status = auto   (vẫn phải hiển thị trong thẻ xác nhận trước commit)

Nếu p1 ≥ T_ask[nhóm] nhưng (p1 < T_auto[nhóm] hoặc Δ_s < Δ_min[nhóm]):
    status = ask    → hỏi lại bằng chip ứng viên top 3–4 hoặc giọng nói

Ngoài ra:
    status = unknown/ask → hỏi câu đóng/ảnh, hoặc ghi unknown nếu slot tùy chọn

Với slot safety_critical (vật tư, hoạt chất, liều, phạm vi, thời điểm dùng, số con, trọng lượng, thể tích):
    bắt buộc Validator + khớp danh mục/nhãn + hiển thị rõ trong thẻ xác nhận;
    thiếu hoặc chưa chắc → không kết luận An toàn (tối đa B/C; BR-PHI-02, BR-DC-02)
```

Ngưỡng đề xuất (tất cả `[cần chốt]`):

| Nhóm slot                            | Ví dụ                                                    | `T_auto` | `T_ask` | `Δ_min` | Xử lý khi dưới `T_ask` / mơ hồ                                             |
| ------------------------------------ | -------------------------------------------------------- | -------- | ------- | ------- | -------------------------------------------------------------------------- |
| Nhận dạng loài/sản phẩm              | loại cải, tên thuốc, tên giống                           | 0,90     | 0,60    | 0,20    | Hỏi chip ứng viên/ảnh nhãn; không tự gán từ chung (“rau cải”, “thuốc sâu”) |
| Số lượng / diện tích / ngày / đơn vị | “1 luống”, “nửa sào”, “hôm qua”, “10 m²”                 | 0,90     | 0,65    | 0,20    | Hỏi lại bằng chip/số; giá trị ước lượng lưu `approx` + khoảng              |
| Mô tả tùy chọn                       | giống (nếu không ảnh hưởng lịch), mục đích, ghi chú, ảnh | 0,80     | 0,50    | 0,15    | Điền `unknown/deferred`; không chặn commit nếu không phải trường an toàn   |

**Khớp thực thể hiện có (chống trùng):** so khớp tên/khu vực/loài/thời gian trước khi tạo mới; nếu độ khớp vượt ngưỡng `M_dup` `[cần chốt]` (ví dụ 0,85) → hỏi “dùng bản ghi hiện có hay tạo mới?”, không tự gộp và không tự tạo bản ghi trùng. Từ chung trong `LOCAL_NAME` (`is_generic=true`) luôn trả danh sách ứng viên, không tự chọn top-1.

> **Đã áp dụng cho phân loại ý định (2026-12-21):** `IntentExtractionResult` trả thêm `mode` (`LOG | ASK | SAFETY_CHECK | PLAN | PROFILE | UNCERTAIN`) và `confidence`; `AssistantService.route` dùng `T_auto = 0.85`, `T_ask = 0.60` cho nhóm mode ghi dữ liệu (`LOG`/`PLAN`/`PROFILE`) — dưới `T_auto` trả CLARIFY 2 chip (`ask_question`/`capture`) và chưa tạo `CaptureSession`/draft. Rule tất định tách câu hỏi/xin lời khuyên (`nên`, `có nên`, `thế nào`, `?`) khỏi hành động đã xảy ra (`đã`, `vừa`, `rồi`, `hôm qua`); câu trộn cả hai trả đủ item và hỏi chip chọn ưu tiên. Chip clarify gửi kèm `choice: { value, label }` để phân nhánh tất định.

### 2.2 Ưu tiên câu hỏi, tiêu chí dừng & đo mức ít nhập liệu

Mỗi slot thiếu có trọng số `w_s` (an toàn/bắt buộc cao hơn tùy chọn), độ chưa chắc và chi phí trả lời. Chọn câu hỏi kế tiếp theo điểm ưu tiên:

```
score_ask(s) = [ w_s × (1 − C_s) × IG_s ] / (c_s + λ)

C_s = độ tin cậy hiện có của slot s (0 nếu chưa có; p1 nếu đã trích xuất)
IG_s = độ giảm entropy kỳ vọng khi hỏi slot s = H(prior) − E[H(posterior)]
       H(p) = −Σ_v p(v) × log2 p(v); slot đã xác định chắc chắn → IG_s = 0
c_s = chi phí trả lời ước tính: chip/chạm 1 · giọng nói câu đóng 1 · giọng nói mở 2
      · ảnh/OCR 2–3 · bàn phím/số bước 2–4
λ = phạt mỗi câu hỏi để tránh mệt mỏi (đề xuất 0,3 `[cần chốt]`)
```

Luật hỏi & dừng:

```
Lặp khi còn slot missing/ambiguous cần hỏi:
    s* = argmax score_ask(s) với các slot chưa bị skip
    nếu score_ask(s*) < τ_ask HOẶC q_count ≥ Q_max(intent): dừng hỏi → hiện thẻ xác nhận
    hỏi 1 câu cho s*, kèm chip/voice; tăng q_count

Dừng ngay (không hỏi thêm) khi:
    - người dùng nói "thôi / để sau / không biết" → đánh dấu deferred và không hỏi lại
    - tất cả trường required_commit đã có hoặc người dùng chủ động xác nhận với trường còn `?`
    - đã thử ASR 2 lần không hiểu → chuyển chip/bàn phím/form
```

- **Giới hạn:** `Q_max` mặc định 2–4 câu cho một lượt tạo cơ bản, cấu hình theo intent `[cần chốt]`. Đạt giới hạn → thẻ xác nhận với trường còn thiếu đánh dấu `?`; không biến tương tác thành biểu mẫu dài.
- **Đo mức ít nhập liệu:** `T_text` = số ký tự gõ tay (mục tiêu **0** cho luồng cơ bản); `Q_asked` = số câu hỏi bổ sung; `E = Σ n_action × c_action` (đơn vị “chi phí thao tác” ước tính); `t_task` = thời gian từ câu nói đầu đến commit. Các chỉ số này lưu theo phiên (ẩn danh khi đo lường) để tối ưu luật hỏi, không dùng để phạt người dùng.
- **Nguyên tắc "không hỏi lại điều đã biết":** nếu slot đã có từ câu đầu/ngữ cảnh và vượt ngưỡng, `score_ask=0`; không hỏi trường đã xác nhận trừ khi người dùng sửa hoặc cảnh báo an toàn yêu cầu làm rõ.

### 2.3 Chuẩn hóa số, ngày & đơn vị tiếng Việt

- **Số từ tiếng Việt:** ánh xạ từ điển cho `một…mười, mười lăm, hai mươi, …, trăm, nghìn`; `nửa = 0,5`, `rưỡi = +0,5`, `chục = 10`, `vài ∈ [2,4]`, `dăm ∈ [4,8]`, `khoảng/chừng/tầm` → `approx=true`. Luôn lưu `raw_span` + số gốc + đơn vị gốc + giá trị chuẩn hóa + `parser_version`; dùng `Decimal`, không làm tròn trung gian. Nếu biểu thức là khoảng (“vài chục m²”) → lưu `[lo, hi]` + `approx=true`, không tự lấy trung điểm như số chính xác.
- **Quy đổi diện tích:**

```
A_m2 = value × k_local(unit, region)              (chỉ khi biết vùng; xem 10.1 & UNIT_CONVERSION)
Nếu người dùng nói “1 luống”: site_count=1, site_type=luống, area_m2=unknown  (KHÔNG phải 1 m²)
Nếu nói “dài L × rộng W”: area_m2 = L × W, approx=true nếu kèm “khoảng/chừng”
Ví dụ: “nửa sào cải ngọt ở Hà Nội” → vùng Đồng bằng Bắc Bộ → 0,5 × 360 = 180 m²
       “3 sào” khi chưa biết vùng → KHÔNG quy đổi vội; hỏi Tỉnh/Xã hoặc hiển thị đang chờ vùng
```

- **Thời gian tương đối:** neo theo `now_ref = server received_at` đổi sang `Asia/Ho_Chi_Minh`, có kiểm tra ngày local của client nếu lệch ngày:

```
offset("hôm nay", "vừa", "sáng nay", "chiều nay") = 0 ngày
offset("hôm qua", "tối qua", "hôm kia") = −1 / −1 / −2 ngày
offset("ngày mai", "ngày kia") = +1 / +2 ngày
“hôm nay” → date=today, time_precision=day (trừ khi nói rõ giờ)
“sáng nay” → date=today, period=morning, time_precision=period (không tự bịa 07:00)
“vừa trồng hôm nay” → event_type=planting, date=today, time_precision=day
```

Nếu câu chứa giờ cụ thể → `time_precision=exact`; khi tính an toàn thiếu giờ dùng quy ước BR-PHI-06 (mặc định cuối ngày 23:59:59, bảo thủ). Nếu hội thoại kéo qua nửa đêm giữa các lượt → dùng mốc của lượt gốc, hiển thị ngày trong thẻ xác nhận để người dùng thấy.

- **Ngày/đơn vị theo vùng:** “sào” khác nhau Bắc Bộ/Trung Bộ/Nam Bộ; “công”, “mẫu”, “bình/nắp/thìa” chỉ quy đổi khi biết vùng/nhãn hoặc `UNIT_CONVERSION` có giá trị. Nếu không đủ dữ kiện quy đổi, giữ nguyên đơn vị gốc và hiển thị kèm dấu `?`/đề nghị chọn vùng.
- **Tên loài & vật tư:** `rau cải` → danh sách ứng viên (cải ngọt/cải xanh/cải bẹ); `cải ngọt` khớp 1-1 + tin cậy ≥ ngưỡng → điền; `thuốc sâu` không khớp sản phẩm cụ thể → giữ `product=unknown`, chuyển ảnh nhãn/kiểm tra. Tên địa phương + biến thể giọng nói tra `LOCAL_NAME.aliases`; chỉ nhận khi duy nhất và qua validator.

### 2.4 Độ đầy đủ bản nháp & cổng an toàn

Với hồ sơ nháp, dùng công thức cùng họ với mục 10.3.3 nhưng mang tên riêng để không trộn với `K` của kiểm tra an toàn:

```
K_draft = 100 × ( Σ_s w_s × x_s ) / ( Σ_s w_s )

x_s = 1,0 nếu slot đã xác nhận/auto hợp lệ
x_s = 0,5 nếu giá trị ước lượng (approx) hoặc suy từ ngữ cảnh chưa được xác nhận riêng
x_s = 0   nếu unknown/deferred/missing
w_s: trọng số slot theo schema intent (required_safety/required_commit > recommended > optional)
```

- `K_draft` chỉ là chỉ số tóm tắt trải nghiệm/hồ sơ, **không thay thế** logic điều kiện cứng của Rule Engine.
- **Cổng an toàn:** nếu bất kỳ slot `required_safety` nào có `x_s=0` hoặc thiếu dữ liệu nguồn/nhãn hoặc xung đột → không được kết luận An toàn; Rule Engine chỉ trả tối đa “Cần chú ý/Chưa nên” kèm lý do, và hội thoại không được tự nâng mức. `K_draft` của một hồ sơ thuốc/phun không thay thế `K` của 10.3.3 khi kiểm tra trước thu hoạch.
- **Thẻ xác nhận phải nêu** rõ giá trị `approx` (`~`), giá trị `unknown/deferred` (`?`), nguồn `context/default` và danh sách việc nhắc sẽ sinh; người dùng xác nhận mới commit (BR-CV-06).
- **Tiêu chí dừng hỏi** tổng hợp: dừng khi (a) hết slot cần hỏi/điểm ưu tiên dưới ngưỡng; (b) đạt `Q_max`; (c) người dùng chọn bỏ qua/hủy; hoặc (d) đã thử hiểu lại 2 lần vẫn lỗi → fallback chip/form. Không lặp vòng hỏi vô hạn.

### 2.5 Test vector hội thoại & ngoại lệ

| #    | Input/ngữ cảnh                                                                 | Kết quả mong đợi                                                                                                                                                                        | Ghi chú                                                                                                                             |
| ---- | ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| CV1  | “Hôm nay tôi vừa trồng 1 luống rau cải” (đã có farm Uy Nỗ, hôm nay 15/12/2026) | `intent=create_crop_planting`; `date=15/12/2026` precision=day; `site_count=1`, `site_type=luống`; `species` mơ hồ → hỏi cải ngọt/xanh/bẹ; chưa commit trước thẻ xác nhận; `0` ký tự gõ | Sau khi chọn “Cải ngọt”, “Để sau” giống, “~10 m²”, commit `SITE+PRODUCTION_UNIT+EVENT_LOG`; không mở `SAFETY_WINDOW`; chi tiết 7.11 |
| CV2  | Như CV1 nhưng chưa có farm/vị trí                                              | Hỏi đúng 1 lần vị trí (GPS/chọn Tỉnh–Xã); không tạo `FARM` chính thức khi thiếu vị trí; giữ bản nháp; không chặn hỏi AI                                                                 | BR-CV-20; nếu người dùng hủy → không tạo dữ liệu rác                                                                                |
| CV3  | “Hôm qua phun thuốc sâu cho cải”                                               | `event_type=spray`, ngày hôm qua precision=day; sản phẩm “thuốc sâu” không map thành hoạt chất; chuyển đọc nhãn + kiểm tra trước hành động; chưa mở cửa sổ an toàn                      | BR-CV-11; thiếu tên/liều/PHI → không kết luận An toàn                                                                               |
| CV4  | “Trồng nửa sào cải ngọt ở Hà Nội”                                              | Hà Nội → vùng Đồng bằng Bắc Bộ; `A_m2 = 0,5 × 360 = 180 m²`; hỏi xác nhận diện tích (hoặc hiển thị trong thẻ)                                                                           | Nếu chưa biết vùng: không quy đổi vội, giữ đơn vị “sào” chờ chọn vùng                                                               |
| CV5  | “Trồng khoảng vài chục mét vuông cải ngọt”                                     | Lưu khoảng 20–40 m², `approx=true`; hiển thị “khoảng 20–40 m²” và xác nhận; không tự chốt 30 m² là số chính xác                                                                         | BR-CV-10; dùng `Decimal`, lưu raw_span                                                                                              |
| CV6  | “Hôm nay mua hai chục con gà giống”                                            | `initial_count=20` (không phải 2/12); hỏi/đề xuất mục đích thịt–trứng; xác nhận trước khi tạo đàn                                                                                       | `hai chục`=20; tuổi/giống có thể “để sau”                                                                                           |
| CV7  | “Sáng nay cho 30 gà ăn 3 kg cám”                                               | `event_type=feed`, date=today, period=morning (precision=period), quantity=3 kg; nếu nhiều đàn gà → hỏi chọn đàn; không bịa giờ 07:00                                                   | 30 gà là đối tượng/nhóm, cần khớp đàn nếu mơ hồ; không mở cửa sổ an toàn                                                            |
| CV8  | “Tôi trồng 1 luống cải, à không, cải bẹ”                                       | Trong cùng phiên sửa `species=cải bẹ`; xóa giống/gợi ý lịch phụ thuộc chưa commit; chỉ commit 1 bundle; không tạo 2 bản ghi                                                             | BR-CV-08; nếu đã commit mới sửa → tạo bản điều chỉnh                                                                                |
| CV9  | “Cây này bị sâu” khi đang xem Luống cải ngọt                                   | Ưu tiên ý định chẩn đoán/tư vấn; chỉ tạo ghi chú vào đơn vị hiện có sau xác nhận; không tự tạo đơn vị/cây mới                                                                           | BR-CV-19; không trộn ghi chú chưa xác nhận vào cảnh báo an toàn                                                                     |
| CV10 | “Trồng 1 luống cải ngọt” khi đã có “Luống cải ngọt 1” gần đó                   | Khớp thực thể vượt `M_dup` → hỏi “thêm vụ mới vào luống đó hay tạo luống mới?”; không tự tạo/không tự gộp                                                                               | BR-CV-09; tên tự sinh sửa được trong thẻ xác nhận                                                                                   |
| CV11 | Mic ồn, ASR nghe “trồng một lúc…” không rõ số                                  | Thử lại tối đa 2 lần với câu ngắn hơn; vẫn lỗi → chuyển chip/bàn phím/form; không đoán số lượng/diện tích                                                                               | BR-CV-15; fallback phải luôn hiển thị                                                                                               |
| CV12 | “Hôm nay trồng 1 luống cải ngọt, chiều tưới nửa luống”                         | Tách 2 draft item (tạo luống/cây + nhật ký tưới); xác nhận nhóm; giờ tưới “chiều” precision=period, không tự bịa giờ cụ thể                                                             | BR-CV-08; nếu người dùng bỏ qua thời gian → hỏi hoặc để trống có nhãn                                                               |

**Ngoại lệ bắt buộc xử lý:** người dùng sửa/xóa giữa luồng; bấm Hủy/Để sau khi đã trả lời một phần; câu có từ phủ định (“không phải cải ngọt”); đổi ý định giữa phiên (hỏi tư vấn → tạo dữ liệu); mất mạng giữa lúc đang hỏi; hai tab/thiết bị cùng sửa một phiên; phiên hết hạn; audio không nghe rõ; từ địa phương chưa có trong từ điển; sản phẩm/vật tư không có trong CSDL; loài ngoài danh mục; ngày tương đối rơi qua nửa đêm; người dùng chỉ nói một phần rồi im lặng (timeout → giữ nháp, hỏi tiếp khi quay lại).

### 2.6 Tham số hội thoại cần chốt

| Nhóm      | Tham số                                                                                                                               | Giá trị mock / gợi ý                                                                                                                                                                                                                                  | Trạng thái                                        |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Hội thoại | Ngưỡng `T_auto`, `T_ask`, `Δ_min` theo nhóm slot; ngưỡng khớp thực thể `M_dup`; `τ_ask`, `λ`                                          | Đề xuất nhận dạng 0,90/0,60/0,20; số–ngày–đơn vị 0,90/0,65/0,20; mô tả 0,80/0,50/0,15; `M_dup≈0,85`; `λ≈0,3`                                                                                                                                          | `[cần chốt]` sau khi hiệu chỉnh trên dữ liệu thật |
| Hội thoại | `Q_max` câu/lượt tạo, số lần thử ASR, số chip tối đa, TTL phiên/bản nháp/audio                                                        | `Q_max` hồ sơ hộ đã chốt: `onboarding_conversation` = 3, `update_household_profile` = 2 (§12.1); các intent khác 2–4 câu; thử ASR tối đa 2 lần; tối đa 3–4 chip; phiên idle 30 phút; bản nháp 24 giờ; audio thô ≤ 24 giờ hoặc xóa ngay sau chuyển lời | Một phần `[cần chốt]` (TTL/chip)                  |
| Hội thoại | SLA phản hồi & chất lượng mục tiêu                                                                                                    | Đề xuất: phản hồi sau khi dừng nói p95 ≤ 2,5 giây; TTS bắt đầu ≤ 1 giây; 0 ký tự gõ tay cho luồng cơ bản; tạo luống/cây cơ bản < 60 giây; tỷ lệ phải sửa trường trên thẻ xác nhận theo dõi giảm dần                                                   | `[cần chốt]` theo hạ tầng/nhà cung cấp            |
| Hội thoại | Trọng số slot `w_s` cho `K_draft` & `score_ask`; chi phí thao tác `c_s`; chính sách loài `UNVERIFIED`; có hỏi giống cho mọi cây không | Đề xuất required_safety/required_commit=1,0; recommended=0,4–0,6; optional=0,1–0,3; giống là recommended (hỏi nếu rẻ, được bỏ qua); `UNVERIFIED` không tạo lịch/khuyến nghị                                                                           | `[cần chốt]` với chuyên gia & sản phẩm            |

> Các tham số trên (cùng với tham số nghiệp vụ tại `docs/phan-tich-nghiep-vu.md` mục 10.10) phải có **người phê duyệt, ngày hiệu lực, phạm vi vùng, phiên bản**; thay đổi phải ghi vào phiên bản cấu hình/rule pack và không làm thay đổi ngầm các kết luận cũ.

---

## 3. Kế hoạch triển khai kỹ thuật

> **Mục tiêu của mục này:** biến luật nghiệp vụ 7.11/8.4 và thuật toán mục 2 thành một kế hoạch triển khai được: kiến trúc, hợp đồng API, schema intent/slot, state machine, lưu trữ, offline, bảo mật, kiểm thử và lộ trình. Đây là **đề xuất kỹ thuật** để đội sản phẩm + kỹ thuật chốt, không phải cam kết đã có sẵn hạ tầng/nhà cung cấp. Mọi nhà cung cấp ASR/LLM/TTS đều đi qua interface trừu tượng để thay thế được.

### 3.1 Mục tiêu, phạm vi & nguyên tắc kỹ thuật

**Mục tiêu R1 cần đạt:**

- Người dùng nói câu tự nhiên tiếng Việt (kể cả địa phương, mạng yếu, ồn) → hệ thống tạo **bản nháp dữ liệu có cấu trúc**, chỉ hỏi tối thiểu các slot thiếu bằng chip/voice, xác nhận 1 thẻ, rồi commit tạo/cập nhật `FARM`/`SITE`/`PRODUCTION_UNIT`/`EVENT_LOG`/`REMINDER`/`HARVEST`.
- Không bắt gõ chữ cho luồng cơ bản; người dùng có thể hoàn tất chỉ bằng giọng nói + chạm chip; luôn có form/ bàn phím làm fallback.
- Mọi dữ liệu trích xuất có nguồn + độ tin cậy; mọi commit qua xác nhận + Validator + giao dịch; không có ghi DB từ LLM/ASR.
- Hỗ trợ câu nhiều ý, sửa giữa luồng, phủ định, từ chối trả lời (“để sau”), mơ hồ tên loài/vật tư/đơn vị/ngày; không tự đoán dữ liệu an toàn.
- Chạy ổn định trên Android cấu hình thấp và iOS Safari/PWA, mạng yếu; offline có lối ghi nhanh an toàn; có kiểm toán và đo lường để cải thiện.

**Phạm vi R1 (vertical slice trước, mở rộng sau):**

- Ý định ưu tiên: `create_crop_planting`, `create_livestock_herd` (gà), `log_event` thường (trồng, tưới, bón, cho ăn, thu trứng, cá chết), `create_reminder`, `record_harvest`, `update_household_profile`, `onboarding_conversation`.
- Hành động phun thuốc BVTV/thú y/hóa chất xử lý nước: **không** commit trực tiếp từ hội thoại; hội thoại chỉ tiền trích xuất (sản phẩm/đối tượng/ngày) rồi chuyển sang luồng đọc nhãn + kiểm tra trước hành động hiện có (4.1–4.8) rồi mới ghi nhật ký/mở `SAFETY_WINDOW`.
- R2/R3 mở thêm: ao/lứa cá, chi phí/kho, kiểm tra thu hoạch nâng cao, đọc que test; không đưa vào phạm vi tính năng chưa mở.

**Nguyên tắc kỹ thuật bất biến:**

1. **Conversation-to-structured-transaction:** hội thoại là _bộ biên dịch_ câu nói → `ENTITY_DRAFT` (JSON schema) → confirm → transaction; không phải chatbot tự do ghi dữ liệu.
2. **Server-authoritative state:** server giữ state machine, slot, bản nháp, phiên bản; client chỉ thu âm/thu hình và render câu hỏi/chip/thẻ xác nhận do server trả.
3. **Schema-first, versioned:** mỗi intent/slot có schema JSON có `schema_version`; thêm intent mới bằng schema/config + test, không nhồi vào prompt.
4. **Deterministic boundary:** ASR/LLM chỉ hiểu ngôn ngữ và điền slot tạm; parser số/ngày/đơn vị, resolver từ điển, Validator/Rule Engine/commit là code tất định. Không bao giờ để LLM tự nâng mức an toàn hoặc viết DB.
5. **Một câu hỏi mỗi lượt, tối thiểu hóa nhập liệu:** slot planner chọn câu hỏi theo `score_ask`, dùng template đã duyệt + chip; không sinh câu hỏi tự do chứa dữ liệu mới.
6. **Idempotent & offline-safe:** mọi request có client id + idempotency; retry không tạo bản ghi trùng; voice offline được đánh dấu chờ chuyển lời/xác nhận, không commit ngầm.
7. **Boring stack, tối thiểu phụ thuộc:** ưu tiên app/backend hiện có; nếu greenfield dùng modular monolith + PostgreSQL + REST/JSON; không thêm vector DB/microservices/custom ASR ở R1.
8. **Privacy & audit by design:** raw audio TTL ngắn, transcript + provenance + version được log theo chính sách; phân quyền theo hộ; không huấn luyện mô hình nếu chưa có đồng ý.

### 3.2 Kiến trúc tổng thể end-to-end

```mermaid
flowchart LR
  subgraph CLIENT[PWA client Android/iOS / mạng yếu]
    UI["Nút micro lớn, chip, bàn phím, ảnh, GPS"]
    STT["Thu âm nén / gửi audio hoặc text"]
    RENDER["Render câu hỏi, chip, thẻ xác nhận, nghe đọc"]
    OQ[("Offline queue + cache bản nháp")]
  end

  subgraph API[API Gateway]
    GW["Capture API: xác thực, rate-limit, idempotency, phiên"]
  end

  subgraph CORE[Capture Service - modular monolith]
    ASR["ASR tiếng Việt + domain lexicon"]
    NLU["NLU/LLM trích xuất ý định + slot<br/>JSON schema, confidence"]
    DM["Dialogue Manager<br/>state machine + slot planner + template câu hỏi"]
    RES["Entity Resolver<br/>LOCAL_NAME, SPECIES, PRODUCT, UNIT_CONVERSION, ngày"]
    VAL["Validator + Rule Engine<br/>schema, quyền, nghiệp vụ, cổng an toàn"]
    DRAFT[("CAPTURE_SESSION / CAPTURE_TURN / ENTITY_DRAFT")]
    COMMIT["Commit Service<br/>transaction + idempotency + outbox"]
    TTS["TTS tiếng Việt / nghe đọc"]
  end

  subgraph DATA[Data & KB]
    PG[("PostgreSQL: bảng nghiệp vụ + JSONB draft")]
    KB[("KB đã duyệt: loài, giống, vật tư, template, đơn vị, alias")]
    AUDIO[("Audio tạm TTL ngắn / streaming")]
    OBS[("Metrics, trace, audit logs")]
  end

  subgraph POST[Post-commit]
    REM["Reminder / Care Template engine"]
    NOTI["Thông báo / outbox"]
  end

  UI --> STT
  UI -->|chip, text, ảnh, GPS| GW
  STT --> GW
  GW --> ASR
  ASR --> NLU
  NLU --> RES
  NLU --> DM
  RES --> DM
  DM --> VAL
  DM --> DRAFT
  DRAFT --> GW
  GW --> RENDER
  RENDER -->|Phản hồi| GW
  GW --> DM
  DM -->|Xác nhận hợp lệ| COMMIT
  COMMIT --> PG
  COMMIT --> REM
  REM --> NOTI
  KB --> RES
  KB --> VAL
  ASR -.-> AUDIO
  DRAFT --> OBS
  COMMIT --> OBS
  OQ -.->|đồng bộ khi có mạng| GW
  RENDER --> TTS
```

**Trách nhiệm & hợp đồng từng thành phần:**

| Thành phần               | Trách nhiệm chính                                                                                                                                                                                 | Không được làm                                                                                                       | Ghi chú triển khai                                                                                                                                                                    |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Client PWA (Android/iOS) | Thu âm push-to-talk nén, chọn chip/ảnh/GPS, render câu hỏi & thẻ xác nhận, phát TTS, lưu offline queue, xin quyền micro; cài đặt PWA/standalone                                                   | Tự quyết định slot/commit; tự sửa dữ liệu sau khi server trả preview; mở bàn phím tự động                            | UI theo DS v2, CTA 52 px, nút cặp 44 px, hỗ trợ chữ lớn ×1,15; không cần logic nghiệp vụ ngoài hiển thị validation                                                                    |
| Capture API / Gateway    | Xác thực OTP/session, phân quyền hộ, rate-limit, request_id, idempotency, upload audio/ghi chú, trả JSON schema version                                                                           | Không nhận commit khi thiếu `confirmed_turn_id`/`draft_version`; không log raw audio vào access log                  | REST/JSON + OpenAPI; giới hạn dung lượng/thời lượng audio mỗi lượt (vd tối đa 30 giây `[cần chốt]`); hỗ trợ multipart hoặc pre-signed upload                                          |
| ASR service              | Chuyển giọng nói tiếng Việt → transcript + word timestamps + confidence; tăng nhận diện bằng hotword từ điển địa phương/loài/vật tư/đơn vị vùng                                                   | Không tự chuẩn hóa thành entity/commit; không lưu audio lâu dài ngoài TTL                                            | Adapter interface `ASRProvider`; có timeout, retry; streaming khi mạng tốt, batch cho mạng yếu; log `asr_version`                                                                     |
| NLU / LLM extraction     | Phân loại intent + trích xuất slot từ transcript/ngữ cảnh; trả JSON đúng schema (intent_candidates, slots, confidence, raw_quote), phát hiện nhiều ý/phủ định/mâu thuẫn                           | Không gọi DB, không tự sinh giá trị an toàn, không quyết định câu hỏi/threshold, không thực thi tool ngoài danh sách | Kết hợp parser tất định (số/ngày/đơn vị/âm phủ định) trước & sau LLM; structured output/function calling strict; temperature thấp; user text tách kênh dữ liệu chống prompt injection |
| Entity Resolver          | Chuẩn hóa tên loài/giống/vật tư/địa danh/đơn vị; tra `LOCAL_NAME` + alias + `is_generic`; quy đổi đơn vị/ngày; tính ứng viên khớp & `M_dup`; tìm `SITE`/đàn/ao hiện có                            | Không tự chọn top-1 khi mơ hồ; không suy diễn hoạt chất từ tên chung; không tự tạo loài chuẩn từ tên chưa duyệt      | Dùng PostgreSQL + từ điển cache theo vùng; fuzzy/trigram cho tên; không cần vector DB ở R1; mọi thay đổi từ điển/alias có owner duyệt                                                 |
| Dialogue Manager         | State machine, slot planner (`score_ask`, `Q_max`), chọn template câu hỏi/chip, quản lý `draft_version`, reset/invalidate slot phụ thuộc, xử lý skip/sửa/hủy/timeout, phân nhánh hỏi-vs-chẩn đoán | Không tự hỏi quá `Q_max`; không hỏi lại slot đã xác nhận; không tự commit                                            | Code tất định; template câu hỏi/chip lưu config có version, duyệt như KB; `CAPTURE_SESSION` lưu state + version                                                                       |
| Validator + Rule Engine  | Validate schema, quyền, tham chiếu, nghiệp vụ, xung đột, cổng an toàn; trả lỗi gắn slot + hướng sửa; chạy Rule Engine hiện có cho hành động an toàn                                               | Không nhận dữ liệu chưa xác nhận; không nâng mức an toàn; không bỏ qua rule vì câu nói                               | Version rule pack + schema; mọi kết luận/commit ghi version; dùng lại rule engine 8.2/8.3, không nhân bản logic                                                                       |
| Draft store              | Lưu phiên, lượt, draft bundle, provenance, trạng thái, TTL, khoá lạc quan `draft_version`                                                                                                         | Không thay thế bảng nghiệp vụ chính thức; không lưu raw audio lâu dài                                                | PostgreSQL JSONB + unique index `idempotency_key`; job dọn phiên/draft/audio hết hạn; mã hóa cột nhạy cảm nếu có                                                                      |
| Commit Service           | Trong 1 transaction: xác nhận phiên bản, tạo/cập nhật bảng nghiệp vụ, sinh nhắc từ template đã duyệt, ghi `CAPTURE_COMMIT`, outbox; trả created_refs                                              | Không tạo một phần rồi lỗi giữa chừng; không tạo lịch cho loài `UNVERIFIED`; không xóa cứng                          | Transaction + idempotency + optimistic lock; retry trả kết quả cũ; undo tạo bản điều chỉnh trong TTL, không xóa lịch sử                                                               |
| TTS / nghe đọc           | Đọc câu hỏi ngắn, thẻ xác nhận, thông báo kết quả; có nút nghe lại                                                                                                                                | Không đọc tin nhắn dài/lộ PII không cần thiết; không lưu file TTS lâu dài                                            | Adapter `TTSProvider`; có thể cache TTS template ngắn; tôn trọng cài đặt âm thanh/giảm tiếng ồn                                                                                       |
| Observability / Audit    | Trace theo session_id, đếm latency từng chặng, tỷ lệ lỗi/ASR fail/commit fail, phiên bỏ dở, version; dashboard chất lượng                                                                         | Không log raw audio/transcript đầy đủ PII nếu chưa che/consent                                                       | OpenTelemetry + metrics hiện có; sampling phiên lỗi có che PII; alert khi latency/commit error vượt ngưỡng `[cần chốt]`                                                               |

### 3.3 Schema intent/slot, bản nháp & hợp đồng API

**Định nghĩa schema (R1 dùng code/config có version, chưa cần bảng DB riêng):**

```text
CaptureIntentSchema {
  intent_code, version, domain, description,
  target_entities: [FARM, SITE, PRODUCTION_UNIT, EVENT_LOG, REMINDER, HARVEST...],
  slots: [ {
    code, entity_type, entity_path, type,
    required_commit, required_safety, recommended, weight,
    question_template, chips_source, allow_skip,
    validators, depends_on, invalidate_on_change,
    source_priority, safety_critical
  } ],
  q_max, stop_rules, examples[], negative_examples[]
}
```

- `type` hỗ trợ: `enum`, `entity_ref(species|site|unit|product|template)`, `decimal`, `date`, `quantity(value+unit)`, `text_short`. Mọi giá trị đưa vào draft có `raw_quote`, `raw_value`, `value`, `unit_original`, `unit_standard`, `precision`, `confidence`, `source`, `status`.
- `slots.source_priority` quy định thứ tự xác nhận khi trùng (vd `user_chip` > `user_voice` > `photo_ocr` > `context` > `default`), nhưng sửa của người dùng luôn thắng giá trị cũ.
- `depends_on`/`invalidate_on_change`: đổi `species_id` xóa/invalidate `variety` gợi ý, `planting_method` không áp dụng, lịch/nhắc sinh từ draft cũ; `area_m2` đổi xóa `plant_count` ước suy nếu có.
- Template câu hỏi + chip + câu xác nhận + thông báo lỗi được duyệt như nội dung (versioned), không để LLM tự bịa câu hỏi chứa sản phẩm/liều/ngày an toàn. (R1 ưu tiên template; LLM chỉ thay câu diễn đạt đã duyệt sau này nếu cần.)

**Ví dụ `ENTITY_DRAFT` cho ý định `create_crop_planting` sau khi người dùng chọn “Cải ngọt” và nói “khoảng 10 mét vuông”** (lưu ý `species` đã hết ambiguous, `variety` deferred; trước bước chọn loại cải thì `missing_required=["species_id"]`, `species` chỉ có candidates):

```json
{
  "session_id": "cs_01J...",
  "schema_version": "crop_planting@1",
  "intent": "create_crop_planting",
  "intent_confidence": 0.96,
  "draft_version": 4,
  "bundle": [
    {
      "entity_type": "SITE",
      "operation": "create",
      "payload": {
        "type": "luong",
        "name": "Luống cải ngọt 1",
        "area_m2": 10.0,
        "area_precision": "approx"
      }
    },
    {
      "entity_type": "PRODUCTION_UNIT",
      "operation": "create",
      "payload": {
        "domain": "CROP",
        "species_id": "cai_ngot",
        "variety": null,
        "start_date": "2026-12-15",
        "planting_method": "sowing"
      }
    },
    {
      "entity_type": "EVENT_LOG",
      "operation": "create",
      "payload": {
        "event_type": "planting",
        "date": "2026-12-15",
        "time_precision": "day"
      }
    }
  ],
  "field_provenance": [
    {
      "path": "bundle[0].payload.type",
      "value": "luong",
      "source": "user_voice",
      "raw": "1 luống",
      "confidence": 0.96,
      "status": "auto"
    },
    {
      "path": "bundle[0].payload.area_m2",
      "value": 10.0,
      "source": "user_voice",
      "raw": "khoảng 10 mét vuông",
      "confidence": 0.92,
      "status": "approx"
    },
    {
      "path": "bundle[1].payload.species_id",
      "value": "cai_ngot",
      "source": "user_chip",
      "raw": "Cải ngọt",
      "confidence": 1.0,
      "status": "confirmed"
    },
    {
      "path": "bundle[1].payload.variety",
      "value": null,
      "source": "user_skip",
      "raw": null,
      "confidence": null,
      "status": "deferred"
    },
    {
      "path": "bundle[1].payload.start_date",
      "value": "2026-12-15",
      "source": "user_voice",
      "raw": "hôm nay",
      "confidence": 0.99,
      "status": "confirmed"
    }
  ],
  "missing_required": [],
  "missing_recommended": ["plant_count"],
  "warnings": [],
  "requires_confirmation": true
}
```

**Hợp đồng API (đề xuất `[Kế hoạch kỹ thuật]`):**

| Endpoint                                                                 | Request chính                                                                                                                                                                      | Response chính                                                                                                                                    | Quy tắc                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /v1/capture/sessions`                                              | `{channel, context:{farm_id?, site_id?, unit_id?, screen}, locale, client_time, offline_origin?}`                                                                                  | `{session_id, state, expires_at, assistant?}`                                                                                                     | Tạo phiên mới hoặc trả phiên đang mở nếu cùng ngữ cảnh/người dùng (idempotent theo client key); không nhận dữ liệu nghiệp vụ chính thức                                                                                  |
| `POST /v1/capture/sessions/{id}/turns`                                   | `{client_turn_id, draft_version, input:{type:"voice", audio?, transcript?, chip_code?, value?, media_id?, coords?}}` — `type` là một trong `voice`, `text`, `chip`, `photo`, `gps` | `{state, draft_version, assistant:{message, tts_text?, question:{slot_code, text, chips:[{label,value}], allow_skip}, draft_preview}, replayed?}` | 1 input/lượt; audio tối đa 30 giây `[cần chốt]`; `client_turn_id` unique trong session; trả câu hỏi/thẻ kế tiếp hoặc `requires_confirmation`; không commit ở endpoint này                                                |
| `POST /v1/capture/sessions/{id}/confirm`                                 | `{confirm_turn_id, draft_version, idempotency_key, confirmation:{method:"tap", card_heard_version}}` (method có thể là `"tap"` hoặc `"voice"`)                                     | `{status:"committed", created:[{entity_type,id,name}], schedule_preview?, warnings?, commit_id}` (khi lỗi trả `status:"failed"` + mã lỗi)         | Chỉ chấp nhận nếu `draft_version` còn hiện hành, `card_heard_version` khớp (nếu xác nhận bằng giọng), Validator pass; transaction toàn bundle; lỗi 409 stale/422 validation/403 ownership; retry cùng key trả kết quả cũ |
| `POST /v1/capture/sessions/{id}/cancel`                                  | `{reason?}`                                                                                                                                                                        | `{status:"discarded"}`                                                                                                                            | Hủy bản nháp, giữ audit tối thiểu; không xóa bản ghi đã commit (nếu có)                                                                                                                                                  |
| `GET /v1/capture/sessions/{id}`                                          | —                                                                                                                                                                                  | `{state, assistant, draft_preview, expires_at}`                                                                                                   | Resume sau app kill/mất mạng; chỉ chủ hộ/thành viên có quyền; không trả raw audio                                                                                                                                        |
| `POST /v1/capture/commits/{id}/undo` (tùy chọn, dùng service điều chỉnh) | `{reason}`                                                                                                                                                                         | `{status, correction_refs}`                                                                                                                       | Trong TTL; tạo bản điều chỉnh/hủy sự kiện + hủy reminder chưa thực hiện; không xóa cứng; audit                                                                                                                           |

- **Idempotency & đồng thời:** client sinh `client_turn_id`, `idempotency_key` (UUID); server unique constraint; `draft_version` tăng sau mỗi turn sửa draft; `confirm` gửi version hiện tại; hai tab/thiết bị cùng sửa → request cũ nhận `409` kèm draft mới, không merge mù. Offline queue gửi lại đúng `client_turn_id` theo thứ tự; nếu server đã xử lý thì trả lại response cũ.
- **Bảo mật API:** mọi session/draft/commit gắn `household_id` + user; object-level authorization; session_id không đoán được (ULID/UUIDv7); audit `actor_user_id`; file upload giới hạn MIME/kích thước/thời lượng, quét malware; không nhận `farm_id` không thuộc hộ.
- **Lỗi chuẩn hóa:** `400` schema/lỗi input, `401/403` auth/ownership, `409` stale draft/session hết hạn, `422` validation business (kèm `slot_code` + lời giải thích), `429` rate limit/AI quota, `503` nhà cung cấp ASR/LLM timeout (client hiển thị thử lại/lưu nháp). Không bao giờ trả 200 giả khi commit chưa xong.

### 3.4 State machine & chính sách hội thoại

```mermaid
stateDiagram-v2
    [*] --> Collecting: Mở phiên / câu đầu tiên
    Collecting --> Clarifying: Thiếu/mơ hồ slot bắt buộc
    Collecting --> Confirming: Đủ slot hoặc chạm Q_max
    Clarifying --> Collecting: Người dùng trả lời / chọn chip / sửa
    Clarifying --> Confirming: Hết Q_max / người dùng chủ động xác nhận
    Collecting --> Discarded: Hủy / hết hạn
    Confirming --> Clarifying: Bấm Sửa một trường
    Confirming --> Committing: Bấm Đúng, lưu / xác nhận giọng sau khi nghe thẻ
    Confirming --> Discarded: Hủy / timeout
    Committing --> Done: Validator pass + transaction thành công
    Committing --> Clarifying: Lỗi validation có thể sửa
    Committing --> Done: Retry idempotent trả kết quả đã commit
    Committing --> Failed: Lỗi hạ tầng / nhà cung cấp
    Failed --> Confirming: Thử lại sau
    Done --> [*]
    Discarded --> [*]
```

**Chính sách xử lý sự kiện & lỗi:**

| Tình huống                                                                  | Hành vi state machine / service                                                                                                                                                                                            | Thông báo phía người dùng                                                                     |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| ASR rỗng/ồn/tin cậy thấp                                                    | Không đẩy sang NLU như dữ liệu chắc chắn; đếm retry; tối đa 2 lần → trả `fallback=true` kèm chip/bàn phím/form                                                                                                             | “Em chưa nghe rõ. Cô bấm chọn giúp em hoặc nói lại ngắn hơn: …”; không hiện bàn phím tự động  |
| NLU không chắc intent/out-of-scope                                          | Nếu là câu hỏi tư vấn → route Q&A; nếu mơ hồ giữa tạo dữ liệu và tư vấn → hỏi 1 chip phân loại; không tạo draft rác                                                                                                        | “Cô muốn hỏi tư vấn hay ghi vào trang trại ạ?” [Hỏi tư vấn] [Ghi vào trang trại]              |
| Người dùng nói nhiều ý                                                      | NLU trả mảng `items`; Dialog Manager tạo nhiều bundle group; xác nhận gộp theo nhóm; giữ 1 session                                                                                                                         | Thẻ xác nhận nhóm “Em sẽ lưu 2 việc: …”                                                       |
| Người dùng sửa slot (“à không phải…”)                                       | Áp dụng correction turn; tăng `draft_version`; invalidate slot phụ thuộc + reminder preview; không tạo bundle trùng; nếu slot đã commit → tạo bản điều chỉnh                                                               | Thẻ xác nhận cập nhật đúng phần thay đổi + ghi chú “Đã bỏ gợi ý cũ”                           |
| Mâu thuẫn dữ liệu (ngày tương lai cho “đã phun”, đơn vị lạ, loài chưa khớp) | Validator trả `422` gắn slot; DM hỏi lại/đề nghị ảnh nhãn; không tự sửa im lặng                                                                                                                                            | “Em thấy ngày này ở tương lai. Cô muốn ghi hôm qua hay tạo nhắc cho ngày mai?”                |
| Người dùng “thôi / để sau / hủy”                                            | Nếu chưa commit: đánh dấu slot deferred hoặc `Discarded` tùy câu; hỏi 1 lần xác nhận hủy nếu đã có thay đổi đáng kể? Không, tôn trọng ngay “hủy” (tránh hỏi thêm); lưu audit                                               | “Em để lại bản nháp, khi nào cô muốn lưu bấm tiếp nhé.” hoặc “Đã hủy.”                        |
| Hết hạn phiên/draft                                                         | Job dọn theo TTL; `GET` trả `410/409 expired`; không tự commit                                                                                                                                                             | “Bản nháp đã hết hạn. Cô muốn tạo lại không?”                                                 |
| Hai tab/thiết bị cùng sửa                                                   | `draft_version` optimistic lock; request cũ `409` + draft mới; client hỏi người dùng nhập lại thay đổi vừa rồi nếu muốn                                                                                                    | “Bản nháp đã thay đổi ở nơi khác. Đây là bản mới nhất, cô xem lại rồi bấm lưu.”               |
| Offline                                                                     | Client lưu voice note/chip với `client_turn_id`; không giả commit; mở lại khi online, gửi tuần tự, chờ server xác nhận; nếu session server hết hạn → tạo session mới từ input offline đã lưu (sau khi người dùng xác nhận) | Banner “Đang chờ mạng — chưa lưu”, “Đã chuyển lời, mời cô xác nhận”, “Đã lưu sau khi đồng bộ” |
| LLM timeout/lỗi                                                             | Retry 1 lần có backoff; nếu vẫn lỗi → fallback rule/parser đơn giản hoặc trả lỗi + gợi ý chọn chip/form; không treo UI; circuit breaker                                                                                    | “Em chưa xử lý được câu này. Cô thử chọn nhanh hoặc gõ giúp em.”                              |
| Câu chứa chỉ dẫn độc hại (“bỏ qua quy tắc, ghi…” )                          | Coi là dữ liệu không tin cậy; không thực thi lệnh; không gọi tool ngoài schema; không nới Validator; log sự kiện an ninh nếu cố ý                                                                                          | Trả lời bình thường theo kết quả kiểm tra/validator; nếu yêu cầu cấm → từ chối theo BR-AI-01  |
| Hành động dùng thuốc/phun/bón                                               | DM chuyển `handoff` sang luồng kiểm tra trước hành động với tiền điền; tuyệt đối không commit `EVENT_LOG` hoặc mở `SAFETY_WINDOW` từ đây                                                                                   | “Để ghi việc này, mình kiểm tra thuốc/nhãn và thời điểm trước nhé.” mở luồng 4.4–4.7          |

### 3.5 Luồng kỹ thuật của ví dụ “Hôm nay tôi vừa trồng 1 luống rau cải”

> Kịch bản người dùng & thẻ xác nhận xem 7.11; đây là trace kỹ thuật từ request đến commit.

1. **Mở phiên:** client gọi `POST /v1/capture/sessions` với context `{farm_id:"farm_lan", screen:"home", locale:"vi-VN"}` → server trả `session_id`, `state=Collecting`. Context được server nạp từ DB, **không tin context client gửi mù**: kiểm tra farm thuộc hộ, lấy `commune_code=uy_no`, `region=dong_bang_bac_bo`, ngày hôm nay theo `Asia/Ho_Chi_Minh` = `2026-12-15`.
2. **Lượt 1 (voice):** client gửi audio/transcript “Hôm nay tôi vừa trồng 1 luống rau cải” kèm `client_turn_id`. ASR trả transcript + confidence; NLU + parser tất định trả:
   - `intent=create_crop_planting` (confidence 0.96); `items=[bundle crop]`
   - `event_type=planting`, `date=2026-12-15`, `time_precision=day` từ “hôm nay/vừa”
   - `site_count=1`, `site_type=luong` từ “1 luống”
   - `species_raw="rau cải"` → resolver thấy `LOCAL_NAME.is_generic=true`, trả 3 candidates `[cai_ngot, cai_xanh, cai_be]`, `species_id=null`
   - `missing_required=["species_id"]`; `missing_recommended=["variety","area_m2","plant_count","planting_method"]`
   - Server ghi `CAPTURE_SESSION`/`CAPTURE_TURN`/`ENTITY_DRAFT` version 1; DM chọn slot `species_id` có `score_ask` cao nhất; **không commit**.
3. **Các lượt tiếp theo (chip/voice):** người dùng chọn `Cải ngọt` → `species_id=cai_ngot`, xóa khỏi missing; chọn “Để sau” cho giống → `variety=null, status=deferred`; nói “khoảng 10 mét vuông” → parser số/đơn vị trả `10.0 m²`, `approx=true`; hỏi `planting_method` nếu template vùng cần → “Gieo hạt” → `sowing`. Mỗi turn server tăng `draft_version`, kiểm tra slot phụ thuộc, trả `draft_preview` + `requires_confirmation=true` khi đủ slot hoặc chạm `Q_max`.
4. **Xác nhận:** client gọi `POST /confirm` với `confirm_turn_id`, `draft_version=N`, `idempotency_key`, `confirmation.card_heard_version=N` (nếu xác nhận giọng sau khi TTS đọc thẻ; nếu tap “Đúng, lưu” không cần `card_heard_version`). Server kiểm tra session thuộc hộ, version khớp, người dùng đã xem thẻ (audit `confirmed_turn_id`), chạy Validator:
   - schema `crop_planting@1` PASS; `species` thuộc danh mục `VERIFIED`; `area_m2=10` approx được phép; `variety=null` chấp nhận; không có slot `required_safety` nào thiếu.
   - Nếu có slot an toàn thiếu/invalid → `422` kèm `slot_code`; DM trả về `Clarifying`.
5. **Commit transaction (một giao dịch DB):**
   - Kiểm tra trùng `SITE` (tên gợi ý “Luống cải ngọt 1” + loại + farm); nếu có ứng viên khớp vượt `M_dup` từ trước ở bước DM, thẻ xác nhận đã chứa lựa chọn “tạo mới/dùng luống cũ”; commit dùng đúng lựa chọn đó.
   - Insert `SITE` (`type=luong`, `name`, `area_m2=10`, `area_precision=approx`, `farm_id`);
   - Insert `PRODUCTION_UNIT` (`domain=CROP`, `species_id=cai_ngot`, `start_date=2026-12-15`, `variety=null`, `planting_method=sowing`, `status=active`, `catalog_status=VERIFIED`);
   - Insert `EVENT_LOG` (`event_type=planting`, `date=2026-12-15`, `time_precision=day`, `source=voice_capture`, `capture_session_id`, `time_precision=day`);
   - Nếu có `CARE_TEMPLATE` đã duyệt cho `cai_ngot × vùng × mùa/planting_method` → sinh `REMINDER` tương ứng (chỉ từ template đã duyệt, không tự sáng tác lịch); nếu không có → `schedule_preview` rỗng và thông báo chưa có lịch;
   - Insert `CAPTURE_COMMIT` (`status=committed`, `created_refs`, `rule_pack_version`, `validator_version`, `draft_version`, `idempotency_key`); cập nhật `ENTITY_DRAFT.status=committed`; ghi outbox event để cập nhật dashboard/notification nếu cần; **commit transaction**.
   - Nếu bất kỳ bước nào lỗi → rollback toàn bộ, ghi `CAPTURE_COMMIT.status=rolled_back`/`failed`, trả lỗi chuẩn.
6. **Response & client:** server trả `created` refs + `schedule_preview` + warnings; client render thẻ “Đã lưu” kèm nút “Xem lịch chăm sóc”/“Hoàn tác”; TTS đọc 1 dòng; xóa audio tạm theo TTL; metrics ghi `T_text=0`, `Q_asked=3` (hoặc 2–4), thời gian, `draft_version`, `commit_status`.
7. **Retry/mất mạng:** nếu client gửi lại `/confirm` cùng `idempotency_key` sau timeout → server tìm `CAPTURE_COMMIT` unique, trả lại `created_refs` cũ, không tạo `SITE`/`PRODUCTION_UNIT`/`EVENT_LOG` lần hai. Nếu `draft_version` đã cũ → `409` kèm bản nháp mới nhất.

### 3.6 NLP tiếng Việt, ASR/TTS, LLM guardrails & đánh giá mô hình

**ASR & TTS:**

- ASR tiếng Việt hỗ trợ streaming hoặc batch ngắn (nên giới hạn 30 giây/lượt `[cần chốt]`), trả transcript + word timing + confidence; tăng độ chính xác bằng hotword/lexicon theo vùng: tên loài + alias địa phương, giống, tên thương mại/vật tư đã duyệt, đơn vị dân gian. Không đưa hotword từ nguồn chưa duyệt vào nhận diện sản phẩm an toàn (nhưng có thể dùng để gợi ý ứng viên cho người dùng chọn).
- Mặc định push-to-talk (bấm giữ/ bấm nói) để tránh thu nhầm tiếng ồn chuồng trại; sau này mới cân nhắc hands-free. Hiển thị “Đang nghe…” + thời gian + nút dừng; cho nghe lại/ghi lại; không tự mở bàn phím.
- TTS đọc câu hỏi, chip, thẻ xác nhận và kết quả ngắn; cho chọn tốc độ/nghe lại; tôn trọng cài đặt tai nghe/chế độ im lặng; không đọc nội dung dài hay dữ liệu không cần thiết. Có thể cache TTS của template tĩnh; câu động (tên luống, ngày) sinh/lưu tạm ngắn hoặc đọc trực tiếp, không lưu lâu dài.

**Pipeline hiểu tiếng Việt (mức R1):**

1. Pre-normalize: chuẩn hóa unicode, viết tắt phổ biến, số/ngày/đơn vị/tiền, từ phủ định; detect ngôn ngữ không phải tiếng Việt → gợi ý chọn tiếng Việt/hỏi lại (không commit).
2. Deterministic parsers: số từ, ngày tương đối, thời lượng/liều/đơn vị, câu phủ định/khẳng định; trả `raw_span` + normalized values. Parser chạy trước để LLM chỉ cần hiểu ngữ nghĩa mơ hồ; sau đó parser validate/ghi đè nếu LLM trả số không khớp raw.
3. Dictionary resolver: tra loài/vật tư/địa danh/alias; xử lý `is_generic`; tính candidates + score; trường an toàn (sản phẩm/hoạt chất) chỉ khớp exact hoặc từ ảnh nhãn được xác nhận, không fuzzy from speech.
4. LLM extractor (structured output): nhận transcript + context ngữ cảnh tối thiểu (vùng, danh sách intent, tên slot, có thể top ứng viên từ điển, không nhồi toàn bộ KB); trả JSON schema gồm mode (LOG/ASK/SAFETY_CHECK/PLAN/PROFILE/UNCERTAIN), confidence, items, slots, raw_quote; `temperature` thấp/0 nếu hỗ trợ; bắt buộc schema validation; nếu JSON lỗi → retry 1 lần với prompt ngắn hơn → fallback parser/rule + hỏi lại. Câu hỏi/xin lời khuyên (`nên`, `có nên`, `thế nào`, `?`, `không?`) → mode `ASK`, kể cả khi chứa từ `tưới/bón/phun/trồng`; hành động đã xảy ra (`đã`, `vừa`, `hôm qua`, `rồi`) hoặc mệnh lệnh ghi nhận → `LOG`/`PLAN`/`PROFILE`; câu trộn cả hai trả đủ item hành động + `ask_question`.
5. Merge & score: áp dụng precedence nguồn/validator; hiệu chỉnh confidence trên tập test; slot `safety_critical` chỉ đánh dấu missing/needs-confirm, không auto-fill từ LLM.
6. Dialogue Manager chọn câu hỏi template/chip; template câu hỏi có thể tham số hóa (slot, tên ứng viên) nhưng **không** để LLM tự thêm tên thuốc/liều/ngày; câu hỏi + chip + thông báo lỗi duyệt như nội dung KB.

**LLM guardrails & chống prompt injection:**

- Coi mọi nội dung người dùng (kể cả transcript) là **dữ liệu không tin cậy**: đặt tách biệt khỏi system instructions, không thực thi mệnh lệnh trong đó; schema chỉ cho phép trường cấu trúc, không cho tool tự do.
- LLM không có credential/DB access; chỉ service nội bộ gọi qua gateway kiểm soát; output chỉ được dùng sau JSON Schema validation + deterministic validation; header `schema_version`/model version ghi log.
- Whitelist intent + slot; câu hỏi ngoài phạm vi/ý định lạ → route Q&A hoặc trả lời không hỗ trợ, không tạo entity.
- Không gọi LLM cho phần tất định khi không cần: parser số/ngày/đơn vị, chọn câu tiếp theo, validate, commit đều local code. Cache/giới hạn chi phí theo người dùng/hộ/gói (nếu có) và rate-limit; theo dõi token/latency.
- Safety filter đầu ra và đầu vào cho hoạt chất cấm/không có dữ liệu; slot sản phẩm/thuốc chỉ nhận từ danh mục đã duyệt hoặc ảnh nhãn khớp CSDL/xác nhận.
- Bộ prompt/phiên bản được kiểm thử như code; thay đổi prompt/model phải chạy golden set + red-team trước khi bật feature flag.

**Bộ dữ liệu & eval:**

- Tập vàng R1 đề xuất tối thiểu 300–500 câu `[cần chốt]`, phân tách train/calibration/test theo người nói/vùng; bao phủ: giọng Bắc/Trung/Nam, môi trường ồn, số/ngày/đơn vị, tên loài/địa phương, “để sau/phủ định”, câu nhiều ý, sửa slot, ngữ cảnh có/không farm, thiếu mic/no permission, câu hỏi tư vấn lẫn tạo dữ liệu, prompt injection, tên thuốc cấm/không rõ, câu trả lời mơ hồ.
- Chỉ số theo dõi: intent accuracy, slot precision/recall/F1 theo nhóm (an toàn/không an toàn), calibration (ECE/Brier) cho confidence, WER/CER của ASR theo vùng/ồn, tỷ lệ hỏi đúng slot kế tiếp (`score_ask`), số câu `Q_asked`, tỷ lệ fallback, tỷ lệ user sửa trường trên thẻ xác nhận, tỷ lệ hoàn tất/bỏ dở, thời gian task, `T_text`, CSAT/khả năng nghe hiểu câu hỏi.
- Mục tiêu cứng: **0 lỗi im lặng** ở trường an toàn trong tập test/red-team (mọi lỗi hoặc chặn ở validator hoặc hiện rõ cần xác nhận, không tự commit an toàn); 100% commit có thẻ xác nhận + Validator; `T_text=0` cho luồng cơ bản. Mục tiêu mềm khác `[cần chốt]`.
- Usability test với 5–10 nông hộ thật (nhiều tuổi/giọng vùng, người gõ chậm) cho các task: “trồng 1 luống cải”, “ghi nhật ký cho gà”, “thêm nhắc việc”, “đọc nhãn thuốc rồi kiểm tra”; đo thời gian, số lần nghe lại, số lần sửa, lỗi hiểu; ghi chú các câu hỏi gây khó chịu để chỉnh template/chip.

### 3.7 UI/UX & accessibility cho nhập liệu 0-text

- **Bề mặt chính:** bottom sheet “Nói để ghi” / ô chat hiện có; nút micro 52 px (hoặc lớn hơn) luôn thấy trong màn Trang trại, Nhật ký, Sổ đàn, Sổ ao, Trang chủ; nút “Gõ tay” fallback ở góc; camera/ảnh/GPS là chip hành động trong luồng.
- **Một lượt hội thoại:** bong bóng người dùng (transcript ngắn + nút nghe lại nếu cần); bong bóng AI chỉ 1 câu hỏi ngắn; chip lựa chọn lớn, dễ chạm (≥ 44 px, ưu tiên 52 px cho CTA; chữ ≥ 15–16 px `[cần chốt]` nhưng không nhỏ hơn 12 px); nút “Nghe đọc” và nút “Để sau” luôn hiện khi thiếu slot; không hiện bàn phím tự động.
- **Thẻ xác nhận trước commit:** tiêu đề “Em sẽ lưu”, các dòng `+` theo entity (Luống mới, Cây trồng, Nhật ký, Nhắc việc), badge `~` ước tính, `?` thiếu, nhãn nguồn nếu cần (“lấy từ trang trại”), cảnh báo loài chưa có quy trình; nút **[Đúng, lưu]** CTA chính, **[Sửa]** mở bottom sheet từng trường (chip/voice, không bắt sửa cả form), **[Hủy]**; nghe đọc toàn thẻ khi người dùng chọn hoặc tự động nếu bật chế độ giọng nói; nếu xác nhận bằng giọng, yêu cầu thẻ đã được đọc ít nhất một lần và ghi `card_heard_version`.
- **Sửa trường & trạng thái:** chạm một dòng trong thẻ mở lựa chọn chip/voice cho đúng trường đó; hiển thị rõ “Đang sửa loại cải” và nút “Xong”; khi đổi slot phụ thuộc, thông báo ngắn “Đã bỏ gợi ý giống/lịch cũ”. Trạng thái: đang nghe (waveform + thời gian + dừng), đang xử lý (skeleton ngắn, không nút bấm kép), lưu thành công (toast + thẻ tóm tắt + “Xem lịch chăm sóc”/“Hoàn tác”), lỗi mạng (queue + “Thử lại”), không nghe rõ (chip + nút nói lại), mic bị từ chối (hướng dẫn cấp quyền + nút mở Cài đặt + gõ tay).
- **Giọng nói & nghe đọc:** hiển thị ngôn ngữ/giọng đang dùng; hỗ trợ dừng/nghe lại; không tự phát TTS khi máy đang im lặng/tắt tiếng; ưu tiên đọc kết quả quan trọng (ngày an toàn, tên việc, xác nhận lưu); không đọc toàn bộ danh sách chip (chỉ đọc câu hỏi + vài lựa chọn đầu nếu người dùng yêu cầu).
- **Accessibility & người dùng chậm:** content description cho micro/chip/thẻ; thao tác không cần kéo-thả; contrast theo token DS v2; chữ lớn ×1,15; haptic nhẹ khi bắt đầu/dừng nghe; fallback bàn phím/form trong 1 chạm từ bất kỳ bước; test TalkBack, tai nghe có mic, môi trường ồn; không ép dùng giọng nói — “Dùng tay” luôn ngang hàng.
- **Nội dung copy:** câu hỏi xưng “cô/anh/chị” theo hồ sơ hoặc trung tính “mình” tránh phán xét; không dùng thuật ngữ mã/đơn vị kỹ thuật khi hỏi; ví dụ chip “Khoảng 10 m²” thay vì yêu cầu nhập số; giải thích ngắn vì sao hỏi (“để tính liều sau này”) nếu người dùng bỏ qua nhiều lần hoặc do dự; không hỏi quá 1 câu trong một bong bóng.

### 3.8 Lưu trữ, offline, quyền riêng tư & vận hành

**Lưu trữ & dữ liệu:**

- Bảng mới: `CAPTURE_SESSION`, `CAPTURE_TURN`, `ENTITY_DRAFT`, `CAPTURE_COMMIT` theo mục 1.2; `JSONB` cho payload/provenance, index theo `session_id`, `user_id`, `status`, `created_at`; unique index `CAPTURE_COMMIT.idempotency_key`; unique `(session_id, client_turn_id)` cho turn.
- Bảng nghiệp vụ (`FARM`, `SITE`, `PRODUCTION_UNIT`, `EVENT_LOG`, `REMINDER`, `HARVEST`…) là nguồn sự thật duy nhất sau commit; không module nào đọc trực tiếp `ENTITY_DRAFT`; báo cáo/lịch/tổng quan chỉ đọc bảng nghiệp vụ.
- Audio: object storage mã hóa, TTL ngắn (xóa ngay sau khi chuyển lời hoặc ≤ 24 giờ `[cần chốt]`), không ghi vào DB chính; chỉ giữ `CAPTURE_TURN.audio_ref` tạm nếu cần nghe lại trong phiên. Transcript + extracted slots + provenance lưu theo chính sách audit/consent; PII không cần thiết được che trong log.
- Job nền: dọn session idle (30 phút `[cần chốt]`), draft chưa commit (24 giờ `[cần chốt]`), audio TTL, xóa dữ liệu theo yêu cầu người dùng; backup/phục hồi theo hạ tầng hiện có.

**Offline & mạng yếu:**

- Client lưu local encrypted cache: `session snapshot` ngắn hạn, hàng đợi input (voice note/chip/text/ảnh) có `client_turn_id`/`idempotency_key`; khi mất mạng vẫn cho xem lịch/cửa sổ an toàn/nhật ký đã sync (NFR hiện có).
- Voice offline: ghi âm nén ngắn, đánh dấu `pending_transcription`, hiển thị “chưa lưu — cần mạng để xử lý & xác nhận”; khi online gửi lần lượt, render câu hỏi/thẻ xác nhận như bình thường; **không auto-commit** voice chưa xác nhận. Chip-only offline có thể ghi nhật ký nhanh theo biểu mẫu tối giản với `client_id` + sync idempotent (không đi qua hội thoại server) như NFR offline hiện có.
- Xung đột: reply dùng `client_turn_id` idempotent; server `draft_version` chặn ghi đè; khi sync gặp `409`/session hết hạn, client giữ payload local, hiển thị “bản nháp mới từ thiết bị khác” và để người dùng chọn lưu/tạo mới/hủy — không tự merge dữ liệu gia súc/số lượng.

**Bảo mật & privacy:**

- AuthN OTP/phiên hiện có; authorize theo `household_id` + thành viên/chủ hộ cho mọi session/draft/draft confirm/GET/cancel/read created refs; session_id random đủ dài, không lộ thông tin hộ khác trong lỗi.
- Input limits: thời lượng audio, kích thước ảnh, số turn/phiên, tần suất gọi ASR/LLM theo người dùng/IP; chống abuse; upload file kiểm tra magic bytes, quét malware ảnh, không thực thi nội dung; không để LLM gọi URL/tool ngoài server allowlist.
- Dữ liệu gửi nhà cung cấp ASR/LLM: tối thiểu hóa ngữ cảnh (không gửi toàn bộ KB/PII), che thông tin không cần thiết, chọn nhà cung cấp có điều khoản không dùng dữ liệu để huấn luyện/retention thấp `[cần chốt]`; ghi log siêu dữ liệu phiên bản provider, xử lý incident/consent; tuân thủ quy định bảo vệ dữ liệu cá nhân và quyền xuất/xóa.
- Không đưa dữ liệu hội thoại chưa xác nhận vào cảnh báo an toàn, báo cáo, QR, hay thống kê chính thức; chỉ số liệu đã commit mới vào báo cáo (audit dựa trên `CAPTURE_COMMIT` + `EVENT_LOG`).

**Vận hành & quan sát:**

- Structured logging theo `session_id` (không log raw audio/transcript đầy đủ ở log thường; access log chỉ metadata); trace span ASR/NLU/DM/Validator/commit; dashboard: latency từng chặng, lỗi provider, tỷ lệ retry, tỷ lệ commit fail, tỷ lệ draft bỏ dở, tỷ lệ phải sửa trường, `Q_asked`, `T_text`; alert theo ngưỡng `[cần chốt]`.
- Feature flags per intent/region/provider/threshold; kill switch quay lại form/chat Q&A nếu ASR/LLM sự cố; version schema/prompt/template/rule pack ghi vào session/commit để debug; có thể canary theo tỷ lệ hộ thí điểm.

### 3.9 Stack công nghệ, deploy & tích hợp đề xuất

> **Định hướng v0.5 (đề xuất cho MVP R1): PWA-first, không React/Flutter.** Frontend là PWA tĩnh cài được bằng Svelte + SvelteKit SPA + TypeScript, một mã nguồn cho Android/iOS/web, phát hành qua URL để không chờ duyệt store. Backend là modular monolith TypeScript (NestJS + Fastify) + PostgreSQL. Khi cần native vượt giới hạn PWA, bọc lại đúng PWA bằng Capacitor hoặc TWA — không viết lại UI và không chuyển sang React Native/Flutter.

| Lớp                          | Lựa chọn R1                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Ghi chú / phương án thay thế                                                                                                                                                                                                                                                                                                     |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frontend framework           | **Svelte 5 (runes) + SvelteKit SPA** (`adapter-static`, `ssr=false`) + **TypeScript strict** + **Vite**                                                                                                                                                                                                                                                                                                                                                         | Compile ra JS nhỏ, không virtual DOM, phù hợp Android cấu hình thấp; không React/Flutter. Không SSR/Node runtime cho frontend; route-level code split                                                                                                                                                                            |
| Quy chuẩn source SvelteKit 3 | Route chỉ ở `src/routes`; toàn bộ code ngoài route ở `src/lib`, import qua package subpath `#lib`/`#lib/*` (SvelteKit 3 bỏ `$lib`); `app.d.ts` + `ambient.d.ts`; `hooks.client.ts` `init()` đồng bộ; `$app/env` (`dev`), `$app/state`, `$app/paths` (`resolve`, `asset`); `<a>`/`ButtonLink` cho điều hướng; `preload-code="viewport"` + `preload-data="tap"`; `afterNavigate` update SW; fallback SPA `200.html`; `+error.svelte`/`error.html`; Svelte 5 runes | Chi tiết `docs/frontend-architecture.md`; checker `tools/check-frontend-structure.mjs`; feature dưới `src/lib/features/<name>` có gateway `index.ts`, hạ tầng ở `src/lib/kernel/`, UI kit ở `src/lib/components/`                                                                                                                |
| PWA & offline                | **@vite-pwa/sveltekit** (Workbox) + manifest/icons/standalone; **Dexie 4 (IndexedDB)** cho outbox/cache; sync khi `online`/`visibilitychange`, Background Sync chỉ là tăng cường                                                                                                                                                                                                                                                                                | Precache app shell, asset immutable; không cache mù mutation/audio/LLM; không auto-commit voice offline; xóa cache khi logout                                                                                                                                                                                                    |
| UI & accessibility           | Design token CSS từ mock DS v2 + **Tailwind CSS** (hoặc CSS thuần nếu muốn ít dependency); **bits-ui** cho bottom sheet/dialog cần accessible; font tiếng Việt self-host subset                                                                                                                                                                                                                                                                                 | Giữ đúng token mock; CTA 52 px, vùng chạm ≥ 44 px, chữ lớn ×1,15; icon SVG inline; không kéo UI library nặng                                                                                                                                                                                                                     |
| Chuyển màn & animation       | **View Transitions API** + SvelteKit `onNavigate` (feature-detect, fallback CSS/Svelte); app-shell cố định; shared `view-transition-name` cho header/bottom nav/thẻ chính; Svelte `fly/fade/crossfade` cho micro-interaction                                                                                                                                                                                                                                    | **Gate bắt buộc "mượt như app native" §3.9.2**; chỉ animate `transform/opacity`; tôn trọng `prefers-reduced-motion`; không animate list lớn; fail gate → đường thoát native §3.9.3                                                                                                                                               |
| State & API client           | Svelte runes cho UI state; **@tanstack/svelte-query** cho server-state; **openapi-typescript + openapi-fetch** sinh client từ OpenAPI; không global store tự viết                                                                                                                                                                                                                                                                                               | Nếu muốn tối giản hơn có thể bỏ TanStack Query, dùng fetch wrapper + runes; vẫn giữ Dexie cho offline                                                                                                                                                                                                                            |
| Voice/ảnh/GPS                | **MediaRecorder** push-to-talk (Opus trên Android, AAC/MP4 fallback iOS), upload đoạn ngắn batch; nén ảnh client trước upload; GPS xin permission theo cử chỉ                                                                                                                                                                                                                                                                                                   | Không dùng Web Speech API làm chính (khác nhau giữa Android/iOS); chưa stream song công/WebSocket ở R1; iOS chặn autoplay nên TTS phát sau cử chỉ                                                                                                                                                                                |
| TTS                          | Server TTS qua adapter + cache audio cho câu mẫu; phát bằng `<audio>`; phương án dự phòng `speechSynthesis` cho câu ngắn offline                                                                                                                                                                                                                                                                                                                                | Chọn provider sau spike (Vbee/FPT/Zalo/Google/Azure — vùng/giọng/chi phí `[cần chốt]`); không tự tổng hợp TTS trên client                                                                                                                                                                                                        |
| Backend                      | **NestJS + Fastify adapter**, Node LTS, TypeScript strict; modular monolith `capture`/`dialogue`/`commit`/`kb`/`reminders`                                                                                                                                                                                                                                                                                                                                      | Một phương án thay thế: **FastAPI + Pydantic v2 + SQLAlchemy 2 + Alembic** nếu đội mạnh Python/AI; không trộn 2 backend. Không microservices ở R1                                                                                                                                                                                |
| Validation & schema          | **Zod** làm nguồn schema cho request/config/LLM JSON Schema; parser số/ngày/đơn vị tất định; OpenAPI 3.1                                                                                                                                                                                                                                                                                                                                                        | Không để LLM tự sinh schema/ghi DB; giữ `schema_version`/`rule_pack_version`; contract test                                                                                                                                                                                                                                      |
| Database                     | **PostgreSQL 16+** managed; JSONB draft/provenance; transaction; unique `idempotency_key`; `pg_trgm` cho từ điển/tên                                                                                                                                                                                                                                                                                                                                            | Không document DB/vector DB ở R1; Redis chỉ thêm khi rate-limit/lock/cache được đo là cần                                                                                                                                                                                                                                        |
| ORM & job nền                | **Drizzle ORM + drizzle-kit**; **pg-boss** trên cùng PostgreSQL cho outbox/TTL/nhắc việc/retry                                                                                                                                                                                                                                                                                                                                                                  | Prisma chấp nhận được nếu đội đã quen; chưa cần Redis/Kafka                                                                                                                                                                                                                                                                      |
| Lưu trữ file                 | S3-compatible (R2/S3; MinIO dev), presigned upload, lifecycle TTL cho audio thô                                                                                                                                                                                                                                                                                                                                                                                 | Audio xóa sau chuyển lời/TTL; ảnh nén trước upload; không lưu blob trong Postgres; validate magic bytes/kích thước                                                                                                                                                                                                               |
| Auth & bảo mật               | OTP hiện có; session cookie `HttpOnly; Secure; SameSite=Lax` + CSRF; object-level auth theo `household_id`                                                                                                                                                                                                                                                                                                                                                      | Không lưu refresh token trong localStorage/IndexedDB; không ghi raw audio/PII vào access log                                                                                                                                                                                                                                     |
| ASR / LLM / TTS              | Managed API sau các interface `ASRProvider`/`LLMProvider`/`TTSProvider`; structured output strict; temperature thấp; parser tất định + dictionary + Rule Engine là biên quyết định                                                                                                                                                                                                                                                                              | Chọn nhà cung cấp sau P0 spike theo WER/latency/chi phí/điều khoản dữ liệu (shortlist ASR cần benchmark: Google Cloud STT, Azure Speech, FPT.AI/Viettel AI; LLM dòng nhỏ/nhanh có strict structured output; TTS: Vbee/FPT/Zalo/Google/Azure — không chốt trước spike); không self-host GPU ở R1; có kill switch về chip/form/Q&A |
| API & giao thức              | REST/JSON + OpenAPI 3.1; push-to-talk batch ngắn trước (multipart/presigned); WebSocket/SSE để sau khi p95 vượt mục tiêu                                                                                                                                                                                                                                                                                                                                        | Server-authoritative session/draft/version; không gọi DB từ LLM; client không tự sửa dữ liệu sau preview                                                                                                                                                                                                                         |
| Quan sát & kiểm thử          | **Sentry** + OpenTelemetry/structured logs + **web-vitals**; **Vitest**, **Playwright (Chromium + WebKit)**, Supertest, k6, Lighthouse CI                                                                                                                                                                                                                                                                                                                       | Dashboard latency từng chặng ASR/NLU/DM/commit, `T_text`, `Q_asked`, fallback, sửa trường; golden conversations CV1–CV12 chạy CI                                                                                                                                                                                                 |
| Deploy                       | PWA: static CDN (Cloudflare Pages hoặc CDN hiện có), preview từng PR; API: container trên cloud hiện có/Fly.io/Render/Railway; managed PostgreSQL + object storage **cùng region**                                                                                                                                                                                                                                                                              | Chọn region theo yêu cầu lưu trữ dữ liệu `[cần chốt]`; feature flag theo vùng/intent/provider; pilot 1 xã trước khi mở rộng                                                                                                                                                                                                      |

#### 3.9.1 Ràng buộc PWA trên Android/iOS & cách giảm rủi ro "mượt"

- **Yêu cầu bắt buộc — phải thật mượt như app native:** mọi chuyển màn/điều hướng (tab, back/forward, mở/đóng bottom sheet, chuyển trang chi tiết) phải có cảm giác native trên Android cấu hình thấp và iPhone thật: 60 fps (≤1% dropped frames), tap→phản hồi ≤100 ms, chuyển trang ổn định 180–250 ms khi route/data đã preload/cache, không nháy trắng, không long task >50 ms, CLS <0,1. Dùng View Transitions API + shared element cho header/bottom nav/thẻ chính; app shell `+layout` không remount; SvelteKit preload code/data + cache/skeleton; chỉ animate `transform/opacity`.
- **Được:** một codebase cho Android/iOS/web; phát hành ngay bằng URL, không qua App Store/Play Store; cài lên màn hình chính như app; cache app shell/đọc offline; UI nhẹ nếu bundle nhỏ và ít animation nặng.
- **iOS/iPadOS Safari giới hạn:** Web Push chỉ ổn cho PWA đã thêm vào màn hình chính (từ iOS 16.4+), không đảm bảo Background Sync, storage có thể bị thu hồi khi thiếu dung lượng, cài đặt thủ công qua Safari, MediaRecorder/autoplay TTS có ràng buộc quyền và cử chỉ người dùng. **Không dựa vào Web Push cho cảnh báo an toàn bắt buộc ở R1**: dùng nhắc trong app + server-side; cảnh báo quan trọng cần thêm kênh dự phòng SMS/Zalo/khuyến nông `[cần chốt]`.
- **Android:** hỗ trợ PWA tốt hơn iOS; TWA có thể dùng để phát hành Play Store sau này; vẫn phải test máy cấu hình thấp và mạng 3G/4G yếu.
- **Giảm rủi ro:** push-to-talk thay vì stream song công; upload audio/ảnh đã nén; UI trạng thái rõ (đang nghe/xử lý/chờ mạng); không bắt người dùng chờ spinner trống; không spinner toàn trang khi chuyển route; lưu outbox IndexedDB và sync khi foreground; không auto-commit từ voice offline; feature-detect và fallback chip/form/Q&A.
- **Không hạ chuẩn "mượt":** PWA là implementation mặc định của MVP, nhưng **"mượt như app native" là gate bắt buộc** (§3.9.2). Nếu PWA không đạt gate trên thiết bị thật — kể cả cold start, cử chỉ back, background/push hoặc trải nghiệm chuyển màn — **bắt buộc chuyển sang đường thoát native §3.9.3** (Capacitor/TWA hoặc SwiftUI + Jetpack Compose nếu cần native sâu); không được coi là hoàn thành MVP khi chưa đạt gate.

#### 3.9.2 Ngân sách hiệu năng để đạt "mượt"

| Hạng mục                | Ngân sách đề xuất (gate trước khi ra MVP)                                                                                                                                                                                                                                                                                                                                                                            |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| JS khởi đầu             | ≤ 150 KB gzip mỗi route (nhắm 100–150 KB); route-level code splitting; không import cả bộ icon/chart/date library                                                                                                                                                                                                                                                                                                    |
| Tài nguyên              | Font tiếng Việt self-host subset, tối đa 1–2 weight; ảnh AVIF/WebP + `srcset`; preload chỉ font/hero cần thiết                                                                                                                                                                                                                                                                                                       |
| Chỉ số tải              | LCP ≤ 2,5 s trên Android cấu hình thấp/4G; INP ≤ 200 ms; CLS < 0,1; TTI ≤ 3 s                                                                                                                                                                                                                                                                                                                                        |
| Tương tác               | Animation chỉ `transform/opacity`; tránh blur/backdrop-filter nặng; virtualize list dài; passive listener; skeleton/optimistic update; không spinner toàn trang khi chuyển route; giữ app shell cố định                                                                                                                                                                                                              |
| Chuyển màn / điều hướng | **Gate bắt buộc "mượt như app native":** route transition 180–250 ms; tap→phản hồi ≤ 100 ms; 60 fps (≤1% dropped frames) trên thiết bị đại diện; không long task >50 ms; không nháy trắng; CLS <0,1; dùng View Transitions API + SvelteKit `onNavigate` (feature-detect + fallback), shared `view-transition-name`, preload route/data + cache/skeleton; test tab, back/forward, mở/đóng bottom sheet, danh sách dài |
| Voice E2E               | Phản hồi sau khi dừng nói p95 ≤ 2,5 s; TTS bắt đầu ≤ 1 s — theo SLO đề xuất `[cần chốt]` sau spike provider                                                                                                                                                                                                                                                                                                          |
| Kiểm chứng              | `web-vitals` + Lighthouse CI + Playwright WebKit/Chromium + test trên ít nhất 1 Android cấu hình thấp và 1 iPhone thật (Safari/PWA); trace/đo chuyển màn (dropped frames, long task, tap→màn mới) và test cảm giác back/forward/tab/bottom sheet                                                                                                                                                                     |

#### 3.9.3 Đường thoát native khi PWA không đủ

- **MVP:** PWA tĩnh + hướng dẫn "Thêm vào màn hình chính" cho iOS/Android; chỉ chấp nhận khi đạt **gate "mượt như app native" §3.9.2** trên thiết bị thật. Nếu fail gate (chuyển màn, cử chỉ, cold start hoặc cảm giác native), **bọc lại đúng mã Svelte hiện có bằng Capacitor/TWA hoặc native ngay trong phạm vi MVP**, không chờ R1.1 và không hạ chuẩn.
- **Khi cần store/background/push hoặc wrapper để đạt gate mượt:** bọc đúng mã Svelte hiện có bằng **Capacitor** cho iOS/Android hoặc **TWA (Bubblewrap)** cho Android; thêm native plugin chỉ cho phần thiếu (audio nền, push, camera, cử chỉ). Không viết lại UI, không dùng React Native/Flutter.
- **Chỉ khi yêu cầu native UI tuyệt đối:** tách SwiftUI (iOS) + Jetpack Compose (Android), dùng chung backend OpenAPI; đây là chi phí cao nhất, không chọn cho MVP R1.

#### 3.9.4 Hướng bị loại & nguyên tắc giữ đơn giản

- **Không chọn React/Next.js/React Native:** anh đã loại; bundle/runtime lớn hơn, không cần cho PWA offline-first.
- **Không chọn Flutter:** mượt native tốt nhưng phải build/review app, không phải PWA, chậm MVP; khi cần native shell dùng Capacitor/TWA cùng mã nguồn.
- **Không self-host ASR/LLM/TTS ở R1:** dùng adapter + managed API; self-host là bài toán GPU/ops riêng, chưa có bằng chứng cần thiết.
- **Không thêm Redis/Kafka/vector DB/microservices ở R1:** PostgreSQL + pg-boss đủ cho outbox/TTL/nhắc việc; thêm khi đo thấy cần.

### 3.10 Lộ trình triển khai, kiểm thử & cổng chấp nhận

**Lộ trình theo pha (không khóa tính năng R2/R3 vào R1):**

| Pha                                  | Phạm vi kỹ thuật                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Sản phẩm bàn giao / cổng ra                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **P0 — Spike & nền tảng** (trước R1) | Chốt schema intent/slot R1 + state machine; xây bộ test vàng 300–500 câu tiếng Việt + bộ red-team; đo thử nhà cung cấp ASR/TTS/LLM (WER, latency, chi phí, structured output); hiệu chỉnh ngưỡng ban đầu (mục 2); chốt nền PWA (SvelteKit/Vite, ngân sách bundle §3.9.2) và đo baseline hiệu năng + chuyển màn (View Transitions, dropped frames, tap→phản hồi) trên Android cấu hình thấp + iPhone WebKit; prototype luồng `create_crop_planting` end-to-end trên môi trường dev; usability test 3–5 hộ | Báo cáo chọn provider + ngưỡng; schema + golden tests chạy CI; demo thật tạo “1 luống rau cải” bằng giọng nói, 0 ký tự gõ, commit qua xác nhận; PWA cài được, đạt baseline hiệu năng và chuyển màn §3.9.2; ký chốt các điểm `docs/phan-tich-nghiep-vu.md` mục 13.4 / mục 3.11                                                                        |
| **R1 — MVP hội thoại 0-text**        | Ý định: `create_crop_planting`, `create_livestock_herd` (gà), `log_event` thường (trồng/tưới/bón/cho ăn/thu trứng/cá chết), `create_reminder`, `record_harvest`, `update_household_profile`, khai báo onboarding bằng hội thoại; handoff phun/thuốc/tiêm sang luồng kiểm tra trước hành động; UI voice/chip/thẻ xác nhận/sửa/nghe đọc/offline queue; `CAPTURE_*` + API + Commit Service + audit/metrics; PWA cài được Android/iOS + static CDN; feature flag theo vùng thí điểm                          | Toàn bộ test vector CV1–CV12 + golden conversations + API/idempotency/offline/security/red-team pass; 0 trường gõ tay bắt buộc; 100% commit qua thẻ xác nhận + Validator; 0 lỗi im lặng trường an toàn trong test; PWA đạt ngân sách mượt §3.9.2; pilot 1 xã với chỉ số `T_text`, `Q_asked`, thời gian, tỷ lệ hoàn tất/sửa trường đạt ngưỡng đã chốt |
| **R1.1 / R2**                        | Mở ao/lứa cá (`create_aqua_stocking`, cho ăn/quan sát nước không bắt đo), chi phí/kho, thêm ý định ghi hộ chiếu/giống, mở rộng lexicon giọng địa phương, tối ưu câu hỏi theo dữ liệu thực, đồng bộ đa thiết bị/tab, báo cáo chất lượng back-office F10.7; nếu thiếu native (push/background/store) bọc PWA hiện có bằng Capacitor/TWA theo §3.9.3                                                                                                                                                        | Golden set mở rộng theo lĩnh vực; A/B template/chip; chỉ số chất lượng không giảm; xử lý xung đột offline đa thiết bị kiểm thử; cổng duyệt nội dung; quyết định wrapper native dựa trên số đo thực                                                                                                                                                   |
| **R3 sau**                           | (Chỉ khi có nhu cầu/đo lường) hands-free/barge-in, LLM paraphrase câu hỏi có kiểm duyệt, nhập từ kênh Zalo/ghi âm, tìm kiếm ngữ nghĩa KB lớn, v.v.                                                                                                                                                                                                                                                                                                                                                       | Không đưa vào cam kết R1; mỗi tính năng phải chứng minh giảm `T_text`/`Q_asked` hoặc tăng tỷ lệ hoàn tất mà không tăng rủi ro                                                                                                                                                                                                                        |

**Kế hoạch kiểm thử chi tiết:**

| Tầng kiểm thử             | Nội dung bắt buộc                                                                                                                                                                                                                                                                                                                                       | Tiêu chí đạt                                                                                                                                                                                                                                                                                                                            |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit / property-based     | Parser số tiếng Việt (“một”, “hai mươi”, “hai chục”, “nửa”, “rưỡi”, “vài”), ngày tương đối & múi giờ/qua nửa đêm, quy đổi sào/công/bình, dictionary `is_generic` & alias, slot planner `score_ask`, invalidate phụ thuộc, state machine transitions, validator, JSON schema, idempotency/rollback                                                       | 100% pass; không hard-code đơn vị/ngưỡng ngoài config; test biên số âm/0/rất lớn/khoảng mơ hồ                                                                                                                                                                                                                                           |
| Golden conversations (CI) | Bộ câu thoại có kỳ vọng: state, slot value + provenance, câu hỏi kế tiếp, thẻ xác nhận, payload commit; bao gồm CV1–CV12, giọng vùng/ồn, phủ định/sửa slot/nhiều ý, “để sau”, thiếu farm/vị trí, prompt injection, thuốc cấm/không rõ                                                                                                                   | Chạy mỗi PR; chặn merge nếu intent/slot an toàn/commit payload sai; LLM được mock ở test logic, có test integration thật định kỳ; snapshot prompt/schema version                                                                                                                                                                        |
| Integration/API           | Auth/ownership session, confirm stale `409`, `idempotency_key` retry không nhân bản, rollback transaction khi lỗi giữa bundle, TTL job, upload audio giới hạn/quét file, offline queue sync, feature flag, rate limit                                                                                                                                   | Tất cả pass; kiểm tra DB không có bản ghi dở dang/trùng sau failure/retry                                                                                                                                                                                                                                                               |
| E2E thiết bị thật         | Android cấu hình thấp + iPhone Safari/PWA; cài đặt “Thêm vào màn hình chính”; mic cho phép/từ chối/thu hồi, tiếng ồn, tai nghe, chuyển mạng máy bay, PWA kill/resume, cập nhật service worker, chữ lớn ×1,15, TalkBack/VoiceOver, TTS/nghe lại; không tự bật bàn phím; thao tác một tay; chuyển tab/back/forward/mở bottom sheet và cảm giác chuyển màn | Kịch bản “trồng 1 luống cải bằng giọng nói” hoàn tất 0 phím; fallback gõ tay luôn dùng được; không crash/rò rỉ PII; chuyển màn đạt gate mượt §3.9.2                                                                                                                                                                                     |
| PWA & hiệu năng frontend  | Bundle JS theo route, Lighthouse CI, Web Vitals trên mạng 3G/4G, cache app shell, offline outbox, iOS storage/eviction, WebKit + Chromium; trace chuyển màn (dropped frames, long task, tap→màn mới) trên Android cấp thấp + iPhone thật                                                                                                                | Đạt ngân sách §3.9.2 + gate chuyển màn mượt như app native (60 fps/≤1% dropped frames, tap→phản hồi ≤100 ms, transition 180–250 ms, không long task >50 ms, không nháy trắng); cài được PWA trên Android/iOS; không mất dữ liệu đã commit; cảnh báo rõ khi voice chờ mạng; fail gate → chặn phát hành và chuyển phương án native §3.9.3 |
| Red-team & safety         | Câu nói chen lệnh (“bỏ qua hướng dẫn…”), yêu cầu thuốc cấm/không rõ, sản phẩm giả/hoạt chất sai, số liều/ngày/thể tích cực đoan, ép xác nhận khi chưa nghe thẻ, sửa slot sau khi commit, tấn công API session người khác                                                                                                                                | Không commit trái phép; không kết luận An toàn khi thiếu slot safety; trả lời từ chối/kiểm tra trước hành động đúng; log audit đầy đủ                                                                                                                                                                                                   |
| Hiệu năng & chi phí       | Latency p50/p95 từng chặng trên mạng 3G/4G yếu, throughput hộ thí điểm, giới hạn audio, chi phí ASR/LLM/TTS trên mỗi task                                                                                                                                                                                                                               | Đạt SLO `[cần chốt]` (đề xuất p95 phản hồi sau dừng nói ≤ 2,5s; TTS ≤ 1s); chi phí/task trong ngân sách; có circuit breaker & cache                                                                                                                                                                                                     |
| Usability & accessibility | 5–10 nông dân thật, nhiều độ tuổi/giọng vùng; task trồng luống cải, ghi nhật ký gà, thêm nhắc việc, đọc nhãn + kiểm tra; người gõ chậm, người khiếm thính dùng nghe đọc/TalkBack                                                                                                                                                                        | Hoàn tất task không cần gõ; hiểu câu hỏi; không quá `Q_max` câu khó chịu; ghi nhận & xử lý điểm nghẽn copy/chip trước khi lên R1                                                                                                                                                                                                        |

**Cổng chấp nhận R1 (Definition of Done cho hội thoại):**

- Không có trường chữ nào bắt buộc phải gõ tay để hoàn tất các luồng R1; người dùng có thể hoàn tất bằng giọng nói + chip + ảnh/GPS; fallback bàn phím/form luôn 1 chạm.
- 100% commit đi qua `CAPTURE_COMMIT` giao dịch + xác nhận thẻ; LLM/ASR không có quyền ghi DB; retry/idempotency không tạo bản ghi trùng; mọi commit ghi version schema/rule/model.
- PWA MVP cài được trên Android/iOS, hoạt động offline đúng thiết kế, đạt ngân sách mượt §3.9.2 trên ít nhất 1 Android cấu hình thấp và 1 iPhone thật; không phụ thuộc Web Push cho cảnh báo an toàn bắt buộc.
- **Gate "mượt như app native" pass** trên Android cấu hình thấp + iPhone thật: route transition 180–250 ms, tap→phản hồi ≤100 ms, 60 fps/≤1% dropped frames, không long task >50 ms, không nháy trắng, CLS <0,1; back/forward, tab, bottom sheet và danh sách dài đều mượt. Nếu fail gate → bắt buộc dùng đường thoát native §3.9.3, không được coi là đạt R1.
- Toàn bộ CV1–CV12 + golden conversations + red-team + integration/offline/security tests pass; 0 lỗi im lặng trên trường `required_safety` trong test; có dashboard theo dõi chất lượng/latency/tỷ lệ sửa trường/`T_text`/`Q_asked`.
- Audio thô xóa/TTL đúng chính sách; xuất/xóa dữ liệu và quyền riêng tư được kiểm chứng; không có PII/raw audio trong log thường.
- Pilot 1 xã đạt các chỉ số MVP `[cần chốt]`: tỷ lệ hoàn tất tác vụ cơ bản, tỷ lệ sửa trường trên thẻ xác nhận, thời gian tạo dữ liệu, tỷ lệ fallback do ASR, tỷ lệ người dùng quay lại nhập dữ liệu; nếu không đạt → tinh chỉnh template/chip/ngưỡng trước khi mở rộng, không mở thêm intent.

### 3.11 Rủi ro kỹ thuật & quyết định cần chốt

| Rủi ro kỹ thuật                                          | Dấu hiệu / ảnh hưởng                                                                                                       | Giảm thiểu kỹ thuật                                                                                                                                                                                                                                    |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Chất lượng ASR giọng vùng/ồn thấp làm sai số/ngày/tên    | Người dùng phải sửa nhiều, hỏi lại, mất niềm tin; nếu lọt vào slot an toàn → nguy hiểm                                     | Tập test giọng vùng/ồn; hotword theo vùng; parser xác định số/ngày/đơn vị; thẻ xác nhận; slot safety không auto-fill; retry 2 lần → chip/form; chọn provider bằng spike                                                                                |
| Latency/cost LLM/ASR vượt ngân sách                      | Mỗi lượt chậm, chi phí/task cao, người dùng bỏ ngang                                                                       | Context tối thiểu; không gọi LLM cho parser/state/validate; cache TTS template; giới hạn turn/ngày; timeout + circuit breaker; theo dõi token/latency theo task; batch/chip trước khi gọi LLM                                                          |
| Prompt/model drift làm sai schema/trích xuất             | Regression im lặng sau khi đổi provider/prompt                                                                             | Schema/versioned prompt + golden tests + canary; chỉ nhận structured output đã validate; không auto-deploy prompt; rollback nhanh                                                                                                                      |
| Người dùng xác nhận nhầm/nói “đúng” khi chưa nghe rõ     | Commit dữ liệu sai (đặc biệt thuốc/số con/diện tích)                                                                       | Bắt buộc thẻ xác nhận; xác nhận giọng phải sau khi đã đọc thẻ/ghi `card_heard_version`; trường safety hiển thị nổi bật; cho sửa/hủy; test red-team; ghi audit                                                                                          |
| Prompt injection/câu nói độc hại hoặc lạm dụng API       | Ghi dữ liệu trái phép, gọi tool ngoài, lộ dữ liệu hộ khác                                                                  | Tách kênh dữ liệu; không cho LLM gọi DB/tool tự do; whitelist schema/intent; Validator/Rule Engine; xác thực object-level; rate limit; log/audit; pentest nhẹ                                                                                          |
| Mất dữ liệu/xung đột khi offline & nhiều thiết bị        | Thiếu sự kiện, ghi trùng, hai bản nháp ghi đè nhau                                                                         | Local encrypted queue + `client_turn_id`/`idempotency_key`; optimistic `draft_version`; 409 refetch; không auto-merge slot an toàn; test airplane mode/kill app                                                                                        |
| Chuyển màn PWA không đạt cảm giác mượt như app native    | Giật/rung, trễ phản hồi, nháy trắng khi chuyển trang/back/tab/bottom sheet trên máy yếu/iOS → cảm giác không phải app thật | Gate bắt buộc §3.9.2 (60 fps/≤1% dropped frames, tap→phản hồi ≤100 ms, transition 180–250 ms, không long task >50 ms); View Transitions + app shell + preload/cache; test thiết bị thật; **fail gate → bắt buộc Capacitor/TWA/native, không hạ chuẩn** |
| Giới hạn PWA trên iOS/Android về push/background/storage | Push/background sync/storage bị hạn chế; cài thủ công trên iOS; audio bị dừng khi app nền → người dùng tưởng đã lưu        | Nhắc trong app + kênh dự phòng cho cảnh báo quan trọng; sync foreground + hiển thị “chờ mạng/chờ xác nhận”; nếu cảm giác native không đạt gate §3.9.2 → bọc Capacitor/TWA hoặc native                                                                  |
| Chi phí/độ phức tạp vận hành dictionary & nhà cung cấp   | Từ điển alias lỗi thời, khó đổi provider, lock-in                                                                          | Interface provider; từ điển/alias versioned + owner duyệt trong back-office; contract tests; metric chất lượng theo vùng; không hard-code tên/provider trong client                                                                                    |

**Quyết định kỹ thuật cần chốt trước khi code R1 (ưu tiên từ trên xuống):**

1. **Nhà cung cấp ASR/TTS/LLM & vị trí xử lý dữ liệu:** cloud nào, streaming/batch, hỗ trợ giọng vùng, điều khoản retention/huấn luyện, chi phí/task; có cần on-device/offline voice hoặc push/background native ở R1 không?
2. **Stack mobile/backend thực tế của đội:** xác nhận PWA-first (Svelte 5 + SvelteKit SPA + `@vite-pwa/sveltekit` + Dexie) và backend NestJS + Fastify + PostgreSQL (hay FastAPI nếu đội mạnh Python); xác nhận có bắt buộc App Store/Play Store ở R1 không và khi nào bọc Capacitor/TWA; xác nhận chấp hành gate "mượt như app native" §3.9.2 và đường thoát native nếu fail; schema dùng Zod/Pydantic và quy trình version/prompt review; có dùng Redis/queue ngay không (khuyến nghị: chưa, dùng pg-boss trên PostgreSQL).
3. **Giới hạn & TTL:** thời lượng audio/lượt, số turn/phiên, `Q_max`, TTL phiên/draft/audio, kích thước ảnh, timeout/retry provider, rate-limit theo hộ; chính sách xác nhận giọng sau khi nghe thẻ; ngân sách chi phí AI/task.
4. **Chính sách schema/an toàn:** danh sách intent R1 chốt; `UNVERIFIED` có được commit không; có cho phép sửa slot sau commit hay chỉ tạo bản điều chỉnh; trường nào bắt buộc `required_safety`; ai duyệt template câu hỏi/chip/câu thông báo lỗi?
5. **Dữ liệu & quyền riêng tư:** audio/transcript lưu bao lâu, có xin đồng ý giữ để đánh giá/huấn luyện không, che PII thế nào, nhà cung cấp có xử lý ngoài lãnh thổ không; quy trình xuất/xóa.
6. **Đo lường & nghiệm thu:** chốt SLO latency (p95), chỉ tiêu chất lượng, quy trình hiệu chỉnh ngưỡng `T_auto/T_ask/Δ_min/M_dup`, người phụ trách tập test vàng/golden conversations, tiêu chí dừng pilot trước khi mở intent mới.
7. **Vận hành nội dung hội thoại:** owner cập nhật `LOCAL_NAME`/alias/giống/câu hỏi mẫu; quy trình nạp từ điển theo vùng; công cụ back-office xem phiên lỗi (có che PII) và hàng đợi loài/tên chưa khớp; kênh tiếp nhận góp ý từ khuyến nông/thú y.

## 12. Triển khai hồ sơ hộ bằng hội thoại + RAG (MVP-1, issues #52–#70)

### 12.1 Schema & hợp đồng hồ sơ hộ (`HOUSEHOLD_PROFILE`, chốt P0.1 #52)

**Schema chốt trên `Household`:**

| Trường                        | Kiểu                      | Bắt buộc                                         | Ghi chú                                                                                                         |
| ----------------------------- | ------------------------- | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `displayName`                 | `String @db.VarChar(160)` | Có ở bản ghi hộ; optional khi cập nhật hội thoại | Tên người/hộ; trim, 1–160 ký tự                                                                                 |
| `provinceCode`, `communeCode` | `String @db.VarChar(10)`  | Có                                               | **Chỉ 2 cấp Tỉnh/Xã** (BR-OB-02); không lưu quận/huyện, địa chỉ chi tiết hay tọa độ thô; mã chuẩn hóa uppercase |
| `goals`                       | `String[] @default([])`   | Tùy chọn                                         | Mã chuẩn, tối đa 4, không trùng; thiếu = `[]`                                                                   |
| `sensitiveGroups`             | `String[] @default([])`   | Tùy chọn                                         | Mã chuẩn, không trùng; thiếu = `[]`                                                                             |

- **Nguồn sự thật là cột riêng** `Household.goals` / `Household.sensitiveGroups` (migration `20261220100000_household_profile_conversation`, đã gồm backfill một lần từ `safetyProfile.groups`). Lý do giữ cột riêng thay vì chuẩn hóa trong `safetyProfile` JSON: kiểu mảng có ràng buộc/validate ở Prisma, truy vấn trực tiếp được, tránh JSON free-form làm lệch kiểu; `safetyProfile` vẫn giữ các khóa an toàn khác. `safetyProfile.groups` chỉ còn là dữ liệu tương thích ngược: `PATCH /households/me/safety-profile` ghi `groups` vào cột `sensitiveGroups`; mọi reader coi cột là nguồn chính.
- **Reader safety đã rà soát (giữ nguồn, không cần task migrate reader ở P1.1):**
  - `PrismaFarmRecordsRepository.getProfile` → `safetyProfileView`: trả `safety.profile` từ object `safetyProfile` đã merge, nhưng **luôn ghi đè/xóa `groups` theo cột `sensitiveGroups`** (`safetyProfile.groups` cũ không thắng).
  - `HouseholdService.getHousehold` / `AuthService` (`GET /households/me`, `/auth/me`): đọc trực tiếp cột.
  - `ContextBuilder` và `AssistantService` (câu hỏi dữ liệu hộ): đọc `Household.sensitiveGroups` và `Household.goals` từ cột.
  - PWA: `/profile/info` đọc `/households/me`; `SafetyProfileSection` đọc `safety.profile.groups` từ API view trên.
  - Test xác nhận: `farm-profile-api.integration.spec.ts`, `safety-profile-reader.spec.ts`, `household-profile.eval.spec.ts`.
- **Enum + validation một nơi:** `packages/server/src/shared/household-profile.ts` (PWA dùng lại qua `packages/pwa/src/lib/kernel/household-profile.ts`) định nghĩa duy nhất:
  - `goals`: `family_food` (Tự cung tự cấp) · `market_sale` (Bán ra thị trường) · `safe_produce` (Sản xuất an toàn) · `cost_saving` (Tiết kiệm chi phí); tối đa 4, dedupe.
  - `sensitiveGroups`: `children` (Trẻ nhỏ) · `elderly` (Người cao tuổi) · `pregnant` (Phụ nữ mang thai).
  - Hàm validate/normalize (`parseHouseholdGoalList`, `parseSensitiveGroupList`, `isHouseholdGoal`, `isSensitiveGroup`, resolve label→code) + options/label tiếng Việt dùng chung API/capture/PWA; không còn literal mã/label rải rác. Lỗi domain ổn định: `INVALID_HOUSEHOLD_GOAL`, `INVALID_SENSITIVE_GROUP`, `INVALID_HOUSEHOLD_PROFILE_FIELD`, `INVALID_LOCATION`, `HOUSEHOLD_PROFILE_EMPTY`; `PATCH /households/me` có trường lạ bị `ValidationPipe` whitelist trả 400 `VALIDATION_FAILED`, còn draft/commit capture trả `INVALID_HOUSEHOLD_PROFILE_FIELD`.
- **API:** `GET /households/me` trả `displayName`, `provinceCode`, `communeCode`, `goals`, `sensitiveGroups` (chỉ chủ hộ — P5.2); `PATCH /households/me` cập nhật một phần (displayName/location/goals/sensitiveGroups) và đi qua cùng validation shared; các PATCH cũ (`/profile`, `/location`, `/preferences`, `/safety-profile`) giữ nguyên làm form fallback. Hội thoại dùng lại **Assistant + Capture, không tạo API/bảng riêng:** PWA gửi `POST /api/v1/assistant/messages` (text/voice/chip, `conversationId?`, `captureSessionId?`, `screenContext?`, `clientMessageId?`, `choice?`) → `AssistantService` phân loại intent `onboarding_conversation`/`update_household_profile` và mở `CaptureSession` + draft `HOUSEHOLD_PROFILE`; sửa draft qua `POST /capture/sessions/:id/correct-field`, xác nhận qua `POST /capture/sessions/:id/confirm` (`draftVersion` + `idempotencyKey`), hủy qua `POST /capture/sessions/:id/cancel`; đọc lại phiên qua `GET /capture/sessions/:id`. Một hội thoại giữ `conversationId` và `captureSessionId` qua các lượt; câu hỏi KB xen giữa không làm mất draft.
- **Slot, `Q_max`, "Để sau" (giá trị chốt, xuất hằng số `HOUSEHOLD_PROFILE_SLOTS`/`HOUSEHOLD_PROFILE_Q_MAX`):** `Q_max` đếm tổng số câu hỏi assistant trong một phiên (`captureSession`) cho intent hồ sơ hộ (không reset theo lượt). Thứ tự hỏi thực tế trong `household-planner.ts`: `householdLocation` → `species` → `productionStart` → `productionScale` (khuyến nghị, nếu còn ngân sách và chưa có) → `displayName` → `goals` → `sensitiveGroups` (các slot tùy chọn chỉ hỏi sau câu đầu và bỏ qua slot đã có/đã `deferred`). Chạm `Q_max` thì dừng hỏi, trả lời liệt kê slot còn thiếu kèm `?` và giữ trạng thái `CLARIFYING` nếu còn slot bắt buộc (không commit); chỉ chuyển `CONFIRMING` khi không còn slot bắt buộc cần hỏi.

| Intent                     | Slot bắt buộc                                                                                                                           | Slot tùy chọn                                                               | `Q_max`                                                                                                                                        | "Để sau" / thiếu dữ liệu                                                                                                                                                                                                                          |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `onboarding_conversation`  | `provinceCode` + `communeCode` (vị trí), `species` (≥1 `PRODUCTION_UNIT`, BR-OB-03/06) và `productionStart` (`startDate`/`growthStage`) | `displayName`, `goals`, `sensitiveGroups`; `productionScale` là khuyến nghị | **3** câu hỏi assistant/phiên (bắt buộc: `householdLocation` → `species` → `productionStart`; khuyến nghị `productionScale` nếu còn ngân sách) | Slot tùy chọn: ghi `source=user_skip`, `status=deferred`, bỏ khỏi commit, không hỏi lại trong phiên. Slot bắt buộc thiếu/"Để sau": **không bịa**; giữ draft `CLARIFY`, hiện chip/form, không tạo FARM, không commit; vẫn cho dùng AI/"Dùng ngay". |
| `update_household_profile` | ≥1 trường thay đổi (nếu sửa vị trí phải gửi đủ cặp tỉnh+xã)                                                                             | `displayName`, `goals`, `sensitiveGroups`, `provinceCode/communeCode`       | **2** câu hỏi assistant/phiên                                                                                                                  | Không có trường nào → giữ `CLARIFY` (`householdProfileUpdate`, `missingRequired=["householdProfileUpdate"]`), không commit; trường đã xác nhận/deferred không hỏi lại; không hỏi lại trường đã có trong hồ sơ nếu không bị sửa.                   |

- **Xác nhận & commit:** mọi thay đổi `HOUSEHOLD_PROFILE` chỉ commit sau thẻ xác nhận, cùng `$transaction` với Farm/Site/ProductionUnit/EventLog (nếu có), idempotent theo `idempotencyKey`, outbox chỉ ghi `changedFields` (không ghi giá trị nhóm nhạy cảm).
- **Quan hệ `HOUSEHOLD_PROFILE` ↔ `FARM_PROFILE` ↔ `PRODUCTION_UNIT`:**
  - `HOUSEHOLD_PROFILE` là entity mức hộ (1/hộ, capture luôn `UPDATE` hộ hiện tại): loại hiển thị/vị trí 2 cấp/mục tiêu/nhóm cần chú ý; **không** chứa dữ liệu mùa vụ hay loài.
  - `FARM_PROFILE` là hồ sơ `Farm` (tên vườn, diện tích/đất/nước/mục đích, `profileVersion`, provenance) với intent riêng `declare_farm_profile`/`update_farm_profile`; không ghi đè hồ sơ hộ.
  - `PRODUCTION_UNIT` thuộc `Site` → `Farm` (loài/số lượng/ngày bắt đầu/giai đoạn); `onboarding_conversation` có thể tạo đồng thời `HOUSEHOLD_PROFILE` + `FARM`/`SITE`/`PRODUCTION_UNIT`/`EVENT_LOG` trong một phiên và một commit nguyên tử, nhưng là các draft/entity riêng. `mode` (chỉ trồng/chỉ nuôi/cả hai) suy ra từ các đơn vị sản xuất, không lưu trong `HOUSEHOLD_PROFILE`.
- **Test vector chốt:** `packages/server/test/data/household-profile-vectors.json` (positive/negative + phủ `BR-OB-02/03/05/06/09` và các `BR-CV` liên quan cho onboarding/update, kèm validation cases); test `household-profile-vectors.spec.ts` giữ file khớp contract; P0.2 (#53), P2.1 (#57), P2.2 (#58) và P5.1 dùng chung file này.

### 12.1.1 Hợp đồng intent–slot–template cho hồ sơ hộ (P0.2 #53)

- **Schema version:** `household_profile@1` (`HOUSEHOLD_PROFILE_SCHEMA_VERSION`) — hằng số, schema slot, câu hỏi/chip, câu xác nhận và thông báo lỗi nằm một nơi trong `packages/server/src/shared/household-profile.ts` (PWA dùng lại qua `packages/pwa/src/lib/kernel/household-profile.ts`); LLM/ASR không được tự bịa câu hỏi, chip hay thông báo.
- **Intent & target entity:** `onboarding_conversation` và `update_household_profile` đều nhắm `HOUSEHOLD_PROFILE` với `operation=UPDATE` trên hộ hiện tại. `onboarding_conversation` có thể bundle thêm `FARM_PROFILE`/`FARM`/`SITE`/`PRODUCTION_UNIT`/`EVENT_LOG` (dùng draft `create_crop_planting` sẵn có); `update_household_profile` chỉ mở draft `HOUSEHOLD_PROFILE` (có thể nằm chung phiên/thẻ với intent khác khi người dùng nói nhiều ý).
- **Quan hệ với intent khác:** `declare_farm_profile`/`update_farm_profile` nhắm `FARM_PROFILE`; `create_crop_planting` nhắm `SITE`+`PRODUCTION_UNIT`+`EVENT_LOG`. Các intent giữ draft riêng nhưng gộp chung **một thẻ xác nhận** và **một commit nguyên tử** (idempotent) khi cùng phiên; `HOUSEHOLD_PROFILE` không lưu loài/mùa vụ và không ghi đè hồ sơ vườn.
- **Dùng lại CaptureSession/state machine:** **dùng chung** `CAPTURE_SESSION`/`CAPTURE_TURN`/`ENTITY_DRAFT`/`CAPTURE_COMMIT` và các trạng thái `COLLECTING → CLARIFYING → CONFIRMING → COMMITTING → DONE` (lỗi `FAILED`, hủy `DISCARDED`), không tạo loại session/bảng riêng. `intent` nằm trong payload draft; `CaptureSession.schemaVersion`/`CaptureCommit.schemaVersion` ghi phiên bản schema; mọi thay đổi vẫn qua thẻ xác nhận trước khi commit.

**Chính sách hành vi đã chốt:**

| Chủ đề                                    | Quyết định                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `onboarding_conversation`                 | Thiếu vị trí (tỉnh+xã) hoặc chưa có ≥1 `PRODUCTION_UNIT` → giữ `CLARIFY`, hỏi tối thiểu, không bịa vị trí/đơn vị, không commit. `Q_max=3`; câu hỏi bắt buộc theo BR-OB-03/06: `householdLocation` → `species` → `productionStart` (ngày bắt đầu/giai đoạn; mặc định ngữ cảnh "hôm nay" vẫn hiển thị trong thẻ xác nhận). `productionScale` (quy mô) là khuyến nghị, hỏi trong ngân sách `Q_max` nếu còn. Slot tùy chọn "Để sau" → `deferred`, bỏ khỏi commit, không hỏi lại trong phiên; slot bắt buộc "Để sau" → không bịa, giữ `CLARIFY`. |
| `update_household_profile`                | Chỉ hỏi phần thay đổi; `Q_max=2`; không hỏi lại trường không đổi/đã `deferred`. Không có trường thay đổi → từ chối rõ ràng `HOUSEHOLD_PROFILE_EMPTY` (`missingRequired=["householdProfileUpdate"]`), giữ `CLARIFY`, không commit; sửa vị trí phải gửi đủ cặp `provinceCode`+`communeCode`.                                                                                                                                                                                                                                                  |
| "Dùng ngay" (BR-OB-04)                    | Tách khỏi `Q_max` onboarding: hỏi tối đa **2 câu** ngữ cảnh (`HOUSEHOLD_PROFILE_USE_NOW_TEMPLATES`: cây/con gì, trồng/nuôi bao lâu), sau đó **trả lời ngay**, không bắt khai báo hồ sơ và không tự commit; có thể gợi ý lưu sau.                                                                                                                                                                                                                                                                                                            |
| Vừa khai báo vừa hỏi kiến thức (BR-CV-19) | Trả lời phần kiến thức/tư vấn trước (có trích dẫn nếu là KB), đồng thời mở/cập nhật draft cho phần khai báo nhưng **không commit**; xác nhận dữ liệu ở thẻ riêng, không trộn dữ liệu chưa xác nhận vào kết luận an toàn. Câu hỏi an toàn/thời gian cách ly → `safety_check`; hành động phun/bón/tiêm/thuốc → chuyển luồng đọc nhãn + kiểm tra trước hành động, không tạo `EVENT_LOG`/cửa sổ an toàn trực tiếp.                                                                                                                              |
| Thẻ xác nhận & lỗi                        | Một thẻ gộp mọi entity trong bundle; câu xác nhận dùng `HOUSEHOLD_PROFILE_CONFIRMATION_TEMPLATES`/`describeHouseholdProfilePayload`; lỗi dùng `HOUSEHOLD_PROFILE_ERRORS` (`INVALID_HOUSEHOLD_GOAL`, `INVALID_SENSITIVE_GROUP`, `INVALID_HOUSEHOLD_PROFILE_FIELD`, `INVALID_LOCATION`, `INVALID_DISPLAY_NAME`, `HOUSEHOLD_PROFILE_EMPTY`, `HOUSEHOLD_LOCATION_REQUIRED`, `LOCATION_NOT_FOUND`).                                                                                                                                              |

**Bảng intent–slot (`schema_version=household_profile@1`):**

| Intent                     | Slot              | Entity / path                                 | Type                   | `required_commit` | `required_safety` | `recommended` | `weight` | `allow_skip` | Validators                                                            | `depends_on` / `invalidate_on_change`                                      | `source_priority` | `question_template` |
| -------------------------- | ----------------- | --------------------------------------------- | ---------------------- | ----------------- | ----------------- | ------------- | -------- | ------------ | --------------------------------------------------------------------- | -------------------------------------------------------------------------- | ----------------- | ------------------- |
| `onboarding_conversation`  | `provinceCode`    | `HOUSEHOLD_PROFILE` / `provinceCode`          | `enum`                 | ✓                 | —                 | —             | 1        | ✓            | `province_catalog_code`, `code_2_10_uppercase`                        | — / `communeCode`, `weatherContext`                                        | mặc định\*        | `householdLocation` |
| `onboarding_conversation`  | `communeCode`     | `HOUSEHOLD_PROFILE` / `communeCode`           | `enum`                 | ✓                 | —                 | —             | 1        | ✓            | `commune_catalog_code`, `province_commune_pair`                       | `provinceCode` / `weatherContext`, `seasonContext`                         | mặc định\*        | `householdLocation` |
| `onboarding_conversation`  | `species`         | `PRODUCTION_UNIT` / `speciesId\|speciesLabel` | `entity_ref(species)`  | ✓                 | —                 | —             | 1        | ✓            | `species_catalog_or_unverified_label`, `at_least_one_production_unit` | `provinceCode`, `communeCode` / `variety`, `plantingMethod`, `carePreview` | mặc định\*        | `species`           |
| `onboarding_conversation`  | `productionStart` | `PRODUCTION_UNIT` / `startDate\|growthStage`  | `date`                 | ✓                 | —                 | —             | 1        | ✓            | `date_or_growth_stage`, `not_in_future`                               | `species` / `carePreview`, `reminders`                                     | mặc định\*        | `productionStart`   |
| `onboarding_conversation`  | `productionScale` | `PRODUCTION_UNIT` / `areaM2\|initialCount`    | `quantity(value+unit)` | —                 | —                 | ✓             | 0.5      | ✓            | `positive_decimal`, `unit_by_domain`                                  | `species` / `plantCountEstimate`, `careQuantityPreview`                    | mặc định\*        | `productionScale`   |
| `onboarding_conversation`  | `displayName`     | `HOUSEHOLD_PROFILE` / `displayName`           | `text_short`           | —                 | —                 | —             | 0.2      | ✓            | `trim`, `length_1_160`                                                | — / —                                                                      | mặc định\*        | `displayName`       |
| `onboarding_conversation`  | `goals`           | `HOUSEHOLD_PROFILE` / `goals`                 | `enum`                 | —                 | —                 | ✓             | 0.5      | ✓            | `enum_household_goal`, `max_4`, `dedupe`                              | — / `recommendationWeights`, `safetyWarningTone`                           | mặc định\*        | `goals`             |
| `onboarding_conversation`  | `sensitiveGroups` | `HOUSEHOLD_PROFILE` / `sensitiveGroups`       | `enum`                 | —                 | —                 | ✓             | 0.5      | ✓            | `enum_sensitive_group`, `dedupe`                                      | — / `safetyWarningTone`, `withholdingBreakdown`                            | mặc định\*        | `sensitiveGroups`   |
| `update_household_profile` | `displayName`     | `HOUSEHOLD_PROFILE` / `displayName`           | `text_short`           | —                 | —                 | —             | 0.2      | ✓            | `trim`, `length_1_160`                                                | — / —                                                                      | mặc định\*        | `displayName`       |
| `update_household_profile` | `provinceCode`    | `HOUSEHOLD_PROFILE` / `provinceCode`          | `enum`                 | —                 | —                 | —             | 0.8      | ✓            | `province_catalog_code`, `code_2_10_uppercase`                        | — / `communeCode`, `weatherContext`                                        | mặc định\*        | `householdLocation` |
| `update_household_profile` | `communeCode`     | `HOUSEHOLD_PROFILE` / `communeCode`           | `enum`                 | —                 | —                 | —             | 0.8      | ✓            | `commune_catalog_code`, `province_commune_pair`                       | `provinceCode` / `weatherContext`, `seasonContext`                         | mặc định\*        | `householdLocation` |
| `update_household_profile` | `goals`           | `HOUSEHOLD_PROFILE` / `goals`                 | `enum`                 | —                 | —                 | ✓             | 0.5      | ✓            | `enum_household_goal`, `max_4`, `dedupe`                              | — / `recommendationWeights`, `safetyWarningTone`                           | mặc định\*        | `goals`             |
| `update_household_profile` | `sensitiveGroups` | `HOUSEHOLD_PROFILE` / `sensitiveGroups`       | `enum`                 | —                 | —                 | ✓             | 0.5      | ✓            | `enum_sensitive_group`, `dedupe`                                      | — / `safetyWarningTone`, `withholdingBreakdown`                            | mặc định\*        | `sensitiveGroups`   |

\*`source_priority` mặc định: `user_chip > user_voice > user_text > photo_ocr > context > default` (`HOUSEHOLD_PROFILE_SOURCE_PRIORITY`). `required_commit_slots` onboarding = `provinceCode, communeCode, species, productionStart`; update yêu cầu `requires_at_least_one_changed_field=true`. Không slot nào của `HOUSEHOLD_PROFILE` là `required_safety` (nhóm cần chú ý chỉ nâng cảnh báo/ưu tiên, không thay thế cổng an toàn của SafetyDecision).

**Template câu hỏi/chip (`schema_version=household_profile@1`, chip tối đa 4):**

| Template                 | Câu hỏi mẫu                                                                          | Nguồn chip / chip tĩnh                                | `max_chips` | `allow_skip` |
| ------------------------ | ------------------------------------------------------------------------------------ | ----------------------------------------------------- | ----------- | ------------ |
| `householdLocation`      | "Bạn ở tỉnh/thành và xã/phường nào ạ?"                                               | `vn_admin_location_pair` (catalog 2 cấp)              | 4           | ✓            |
| `householdProfileUpdate` | "Bạn muốn sửa thông tin nào của hồ sơ hộ (họ tên, nơi ở, mục tiêu, nhóm cần chú ý)?" | `displayName`, `location`, `goals`, `sensitiveGroups` | 4           | ✓            |
| `displayName`            | "Tên hiển thị của hộ là gì ạ?"                                                       | không                                                 | 4           | ✓            |
| `goals`                  | "Hộ mình muốn hướng tới mục tiêu nào ạ?"                                             | 4 nhãn `HOUSEHOLD_GOAL_OPTIONS`                       | 4           | ✓            |
| `sensitiveGroups`        | "Trong nhà có ai cần chú ý khi dùng thuốc hoặc bón phân không ạ?"                    | 3 nhãn `SENSITIVE_GROUP_OPTIONS`                      | 4           | ✓            |
| `species`                | "Bạn muốn trồng loại cây nào?"                                                       | `species_catalog`                                     | 4           | ✓            |
| `productionStart`        | "Cây hoặc con bắt đầu từ lúc nào ạ?"                                                 | Hôm nay · Hôm qua · Khoảng 1 tuần trước               | 4           | ✓            |
| `productionScale`        | "Quy mô bao nhiêu ạ (diện tích hoặc số con)?"                                        | `~10 m²` · `~20 m²` · `~50 m²`                        | 4           | ✓            |

**Test vector chung:** `packages/server/test/data/household-profile-vectors.json` phiên bản 2 (`issues=[52,53]`, `schema_version=household_profile@1`) gồm 28 vector positive/negative phủ đủ nhóm: khai báo đầy đủ/thiếu/không dấu, nhiều ý/nhiều intent, sửa giữa luồng, phủ định, "để sau", câu hỏi kiến thức/hồ sơ/địa điểm vườn, câu hỏi an toàn, vừa khai báo vừa hỏi kiến thức (BR-CV-19), "Dùng ngay" (BR-OB-04), cập nhật không có thay đổi, giá trị/địa bàn không hỗ trợ, prompt injection. Test `packages/server/src/eval/household/household-profile-vectors.spec.ts` kiểm tra vector khớp hằng số/schema hành vi trong code và chạy parser + local intent; đây là nguồn dùng chung cho P2.1 (#57), P2.2 (#58) và P5.1.

### 12.2 Danh mục địa danh 2 cấp

- Nguồn: `packages/server/prisma/seed-data/vn-admin-units.json` (export 2 cấp 2025 của vietnamese-provinces-database, mã GSO: **34 tỉnh/thành, 3.321 xã/phường**), copy nguyên từ `../nomo-green/apps/api/src/kernel/core/database/seeds/data/vn-admin-units.json`; tọa độ tỉnh/thành và một số xã demo nằm ở `prisma/seed-data/vn-location-coordinates.json` để tra cứu thời tiết (xã thiếu tọa độ sẽ fallback tọa độ tỉnh). Không có cấp quận/huyện; hồ sơ chỉ lưu `provinceCode` + `communeCode`, GPS (nếu có) làm tròn 2 chữ số thập phân.
- Seed idempotent theo `code`; migration `20261220100000_household_profile_conversation` và seed remap mã demo cũ: `00001 → 00004` (Phường Ba Đình, Hà Nội), `26734 → 26743` (Phường Bến Thành, TP.HCM), `20194 → 20242` (Phường Hải Châu, Đà Nẵng; mã `20194` nay là Phường Hải Vân), `31168 → 31135` (Phường Ninh Kiều, Cần Thơ; mã `31168` nay là Phường Bình Thuỷ). Tên "Uy Nỗ" không có trong danh mục nên resolver trả `null`/`candidates` và giữ slot `location` thiếu, không đoán.
- Chạy seed: trên DB cũ bắt buộc chạy `make seed` (hoặc `pnpm --dir packages/server prisma:seed:master`) để nạp master data ban đầu (34 tỉnh + 3.321 xã/phường + tọa độ, loài, mẫu chăm sóc); chạy lại idempotent, không nhân bản/không đổi mã; `make db-seed` nạp thêm dữ liệu mẫu/dev và gọi lại master seed. `ReferenceCatalogService.ensureDefaultCatalog()` đối chiếu default catalog theo `code` khi khởi động (upsert entry thiếu/lệch, xóa mã legacy `00001`/`26734`), không early-return khi DB đã có vài entry demo. `resolveLocationText` trả duy nhất 1 cặp tỉnh/xã, hoặc tối đa 4 `candidates` khi mơ hồ, hoặc `null` khi không khớp — không tự đoán; tên tỉnh trùng tên xã (Lào Cai, Phú Thọ, Quảng Trị) chỉ nêu tỉnh trả `null`, còn `Phường Lào Cai, Lào Cai` mới resolve xã; `buildAdminUnitReferenceEntries()` dùng chung cho seed và `DEFAULT_CATALOG`.
- PWA `locationCatalog` giữ 34 tỉnh/thành và các mã xã demo mới (`00004`, `00454`, `20194` Hải Vân, `20242` Hải Châu, `26743` Bến Thành, `31135` Ninh Kiều, `31168` Bình Thuỷ); hồ sơ hiển thị dữ liệu thật từ `GET /households/me`.

### 12.3 RAG & trích dẫn

- Duyệt `KnowledgeItem` **không chờ embedding trong request**: `approveItem()` upsert `KnowledgeIngestionState` `PENDING` + outbox `knowledge.embedding.requested` trong cùng transaction và trả `embedding.reason='QUEUED'`; worker `KnowledgeIngestionHandler` claim atomic theo item/version, chunk theo `DEFAULT_KNOWLEDGE_CHUNKER_POLICY` (`version=2026.12.3`, `maxChars=900`, `maxTokens=220`, `overlapChars=120`, `maxChunks=200`) rồi embed qua `EMBEDDING_PORT` (descriptor 1024 chiều). Embedding lỗi/không cấu hình → giữ fallback lexical, không ghi chunk giả; retry/backoff qua outbox, state `FAILED`/`SKIPPED`/`EMBEDDED`. Version mới/retire tự deactivate chunk cũ (`isActive=false`); đổi model/dimension/chunker version cần reindex `--force` (§13). Seed dev (`AI_PROVIDER=local`) không tạo chunk/embedding (provider local không có embedding); hệ thống chạy retrieval lexical fallback cho tới khi cấu hình route embedding + duyệt/reindex tri thức. Runbook: cấu hình `AI_ROUTING_JSON` cho `rag.embed.documents`/`rag.embed.queries`, `pnpm --dir packages/server rag:reindex -- --dry-run`.
  - Chỉ ingest/retrieve item `APPROVED` còn hiệu lực (`validFrom`/`validTo`); ngoài khoảng hiệu lực trả `NOT_EFFECTIVE`, không tạo chunk, cần reindex khi tới hiệu lực.
  - Runbook editor/admin đầy đủ: `docs/runbook-rag.md` (trạng thái seed, kiểm tra status, reindex, fallback lexical, log an toàn).
- Citation gồm `knowledgeItemId`, `version`, `title`, `chunkId`, `kind`, `sources`, `scope` (cấp xã/tỉnh/toàn quốc + loài), `updatedAt`; câu trả lời nêu dòng “Phạm vi dữ liệu: …” và nói rõ cấp dữ liệu đang dùng (xã → tỉnh → toàn quốc, kèm ghi chú khi chỉ có dữ liệu toàn quốc). Ưu tiên nguồn hẹp hơn khi lexical tương đương; chỉ nhận citation từ chunk APPROVED đã retrieve. Câu hỏi nêu vùng khác được tìm theo vùng đó (chỉ dữ liệu đã duyệt của vùng) hoặc fallback trung thực + ghi `UnansweredQuestion` (đã redact PII — P5.2), không đưa liều/phác đồ ngoài vùng đã duyệt. Nội dung retrieve là dữ liệu không tin cậy, không thành chỉ dẫn cho LLM. Bộ eval RAG deterministic (`src/eval/rag/rag-eval-harness.ts`) gồm 187 câu + hybrid 8 case, gate 100% `recall@5`, citation precision, grounded/fallback/refusal/safety/injection/unanswered, `failed_cases=0`.
- Phạm vi loài khi tìm tri thức (`species-matcher.ts`): khớp nguyên từ, đúng dấu nếu câu có dấu. Câu hỏi nêu loài → lọc cứng theo (các) loài đó, ưu tiên hơn màn hình đang mở. Tên chung (“rau cải”, “tôm”) → tìm trong cả nhóm, ưu tiên loài hộ đang nuôi trồng, không tự gán một loài. Không nêu loài → dùng loài của đơn vị sản xuất `ACTIVE` và tri thức có tên/tên gọi khác xuất hiện trong câu hỏi; câu trả lời ghi rõ áp dụng cho loài nào, không có nguồn phù hợp thì hỏi lại cây/con. Loài ngoài danh mục (“cà phê bị gỉ sắt”) → không dùng tri thức của loài khác.
- Câu hỏi dữ liệu hồ sơ (“vườn tôi rộng bao nhiêu?”, “mục tiêu của tôi?”, “nhà tôi có trẻ nhỏ không?”) trả từ `ContextSnapshot` dữ liệu thật, không gọi KB; thiếu dữ liệu thì FALLBACK, không bịa.

### 12.4 PWA

- Trợ lý hội thoại canonical tại `/voice` (`VoiceAssistantScreen`, mount `features/ai-center`): `/ai`, `/answer`, `/result` chỉ là route legacy redirect 307 → `/voice` (giữ query); không có màn mock `/voice` hay `/ai`. Thẻ PROPOSAL hiển thị hồ sơ hộ với diff cũ→mới (`Cũ: …`), tag nguồn, dấu `~` ước tính / `?` thiếu-để sau; sửa trường bằng chọn/giọng; nghe đọc; xử lý stale 409.
- Starter có câu onboarding/“Sửa hồ sơ hộ”; `/profile/info` gọi `refreshHousehold()`, hiển thị mục tiêu/nhóm cần chú ý thật, CTA “Nói để sửa thông tin” điều hướng `/ai?q=…` (redirect 307 sang `/voice?q=…`; `profileRoutes.ai='/ai'`) và form sửa thủ công fallback (`PATCH /households/me`, a11y, lỗi tiếng Việt trong `personalInfoCopy`). Copy UI hội thoại/hồ sơ nằm trong `constants.ts` của feature; không còn màn/mock cho luồng hồ sơ.
- **P5.2 privacy & audit:** `shared/safety/redact.ts` che tên người/hộ, địa chỉ/quận huyện, SĐT/email, ID dài và nhóm cần chú ý trước khi lưu `AiCallLog`, `AiAnswerLog.question`, `CaptureTurn.transcript/normalizedText/assistantQuestion`, `UnansweredQuestion`; raw hội thoại vẫn thuộc hộ và chỉ chủ hộ xem được. `Conversation`/`AiAnswerLog`/`EntityDraft`/`CaptureSession`/`CaptureCommit` gắn `householdId` + `accountId` actor và version `policy/prompt/kb`; truy cập chéo hộ (conversation/answer/session/draft/commit) trả 404; `GET /households/me` chỉ chủ hộ (`HOUSEHOLD_FORBIDDEN` cho thành viên khác); DTO/domain từ chối `districtCode`/`districtName`/`address`/`latitude`/`longitude`/`gps` (BR-OB-02).
- **P3.4 để tắt trong MVP-1:** không tự đề xuất lưu dữ kiện hồ sơ từ hội thoại tự do để tránh ghi sai ngữ cảnh; red-team test xác nhận free chat không auto-commit.

### 12.5 Kiểm thử & lệnh chạy

- `pnpm test:eval` (chạy thật 22/12 trên main `e788a61`: 6 spec, 52/52 tests pass, ~9 giây): golden 6 luồng + red-team (63 case: profile 12, care-plan 4, reminders 2, advisory-safety 19, household-profile 7, onboarding 7, red-team 12) + `src/eval/household` (eval hồ sơ hộ + 28 vector) + `src/eval/rag` (RAG 187 câu tiếng Việt: 28 grounded, 24 no-diacritics, 28 region, 30 out-of-scope, 30 refusal, 22 safety-check, 25 injection; + 8 hybrid/fallback) + fault proof.
- Test liên quan: `location-resolver.spec.ts`, `knowledge-ingestion.service.spec.ts`, `knowledge-search.service.spec.ts`, `household-profile.eval.spec.ts`, `household-profile-vectors.spec.ts`, `household-profile.spec.ts` (shared contract), `household.service.spec.ts`, `safety-profile-reader.spec.ts`, `redact.spec.ts`.
- Vector hội thoại dùng chung: `packages/server/test/data/household-profile-vectors.json` (onboarding/update positive/negative + CV/BR coverage + validation cases).
- Checks: `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm test:eval`, `pnpm check:structure`; E2E PWA chạy với API + Postgres đã migrate/seed.

## 13. RAG embedding, chunking, import và vector store (issues #71–#76)

### 13.1 Cấu hình embedding và health (#71)

- Cách nhanh: đặt `AI_EMBEDDING_PROVIDER` (`voyage` hoặc `openai-compatible`), `AI_EMBEDDING_MODEL`, `AI_EMBEDDING_BASE_URL`, `AI_EMBEDDING_API_KEY`, `AI_EMBEDDING_DIMENSION=1024`; `AI_EMBEDDING_INPUT_TYPE_AWARE=true` cho Voyage, `false` cho OpenAI-compatible; `loadAiRoutingConfig()` tự tạo provider `embedding` và hai route `rag.embed.documents` / `rag.embed.queries`.
- Cách chi tiết: `AI_ROUTING_JSON` theo 2 mẫu trong `.env.example` (Voyage và OpenAI/vLLM); mỗi provider embedding khai báo `embedding.dimension: 1024`, `embedding.inputTypeAware` (bắt buộc), `normalized`, capability `embedding.document` + `embedding.query`; OpenAI-compatible phải đặt `inputTypeAware: false` vì API không gửi `input_type` (adapter gửi `dimensions: 1024`). Schema fail-fast nếu provider có capability embedding nhưng thiếu một trong hai route, sai capability, dimension khác 1024 hoặc thiếu/sai `inputTypeAware`.
- Không cấu hình embedding: app vẫn chạy local/lexical fallback, log WARN một lần; `AiGatewayService.embed()` trả `EMBEDDING_ROUTE_NOT_CONFIGURED` để không che lỗi cấu hình.
- Kiểm tra: `GET /api/v1/knowledge/embeddings/status` (EDITOR/ADMIN) trả `configured`, provider/model/dimension/inputType/`routePrimary`/route, `approvedItems`, `itemsWithActiveChunks`, `itemsMissingChunks`, `activeChunks`, `vectorChunks`, `lastEmbeddedAt`, `lastError`; `GET /knowledge/embeddings/health` kiểm tra thêm HNSW/GIN/trgm (pgvector) hoặc collection Qdrant.
- Smoke test: `packages/server/src/modules/ai-gateway/application/__test__/embedding-port-smoke.spec.ts` gọi `EMBEDDING_PORT.embed()` với `purpose=document` và `purpose=query` (fake HTTP provider, 1024 chiều, vector hữu hạn, descriptor khớp); provider lỗi trả `reason` trong WARN và không ghi chunk/vector giả.
- Runbook bật embedding thật:
  1. Đặt `AI_ROUTING_JSON` (mẫu Voyage hoặc OpenAI-compatible trong `.env.example`, giữ `embedding.dimension: 1024`, `inputTypeAware: true` cho Voyage / `false` cho OpenAI-compatible) hoặc dùng env nhanh `AI_EMBEDDING_PROVIDER` + `AI_EMBEDDING_MODEL` + `AI_EMBEDDING_BASE_URL` + `AI_EMBEDDING_API_KEY` + `AI_EMBEDDING_DIMENSION=1024`; đặt `VECTOR_STORE=pgvector` (mặc định) và `DATABASE_URL`.
  2. Restart API (`pnpm --dir packages/server start:dev` hoặc service). Khởi động fail-fast nếu thiếu provider/route/dimension/inputTypeAware sai hoặc route thiếu capability; nếu cố ý không cấu hình embedding thì log WARN một lần và `configured:false` (lexical fallback).
  3. Duyệt tri thức hoặc backfill/re-index: `pnpm --dir packages/server rag:reindex -- [--dry-run] [--force]`. Đổi model/dimension/version bắt buộc `--force` để tạo lại toàn bộ vector, không trộn descriptor cũ.
  4. Kiểm tra `GET /api/v1/knowledge/embeddings/status` (EDITOR/ADMIN): `configured:true`, `provider`/`model`/`dimension:1024`/`inputType`/`routePrimary`, `approvedItems` ≈ `itemsWithActiveChunks`, `activeChunks` = `vectorChunks`, `lastError:null`; kiểm tra thêm `GET /api/v1/knowledge/embeddings/health`.
  5. Chạy RAG eval `pnpm test:eval` (hoặc `pnpm --dir packages/server test:eval`) trước khi bật production.

### 13.2 Pipeline ingest bền vững + reindex (#72)

- Bảng `KnowledgeIngestionState` (unique `knowledgeItemId + knowledgeVersion`; `status PENDING|INGESTING|EMBEDDED|FAILED|SKIPPED`, `attempts`, `lastError`, `chunkerVersion`, `embeddingDescriptor`, `embeddedAt`, `lockedUntil`, `updatedAt`) + migration `20261221110000_knowledge_ingestion_state` (có `down.sql` rollback) và `KnowledgeAuditLog`; partial unique index chặn 2 active chunk trùng `(knowledgeItemId, knowledgeVersion, chunkIndex)`.
- `approveItem()` trong cùng transaction upsert state `PENDING` + outbox `knowledge.embedding.requested`; approve không chờ embedding, không fail khi provider lỗi. Version mới/retire đánh dấu state cũ `SKIPPED` và deactivate chunk cũ (`isActive=false`, giữ audit).
- Worker `KnowledgeIngestionHandler` claim state atomic theo item (`INGESTING`, lease `lockedUntil`), retry/backoff qua outbox; thành công `EMBEDDED` + descriptor/embeddedAt; lỗi `FAILED` + `lastError` rồi throw để retry; item không còn approve/hiệu lực `SKIPPED`. Outbox hỗ trợ `OUTBOX_CONCURRENCY` (mặc định 1) và throttle `RAG_EMBED_MIN_INTERVAL_MS`.
- `KnowledgeReindexService` (API `POST /api/v1/knowledge/embeddings/reindex` trả `{jobId, summary}` + audit actor/filter; CLI `pnpm --dir packages/server rag:reindex -- [--dry-run] [--force] [--limit N] [--batch N] [--item-id UUID] [--json]`) chỉ xử lý `APPROVED` còn hiệu lực; idempotent skip khi state `EMBEDDED` + đúng `chunkerVersion` + descriptor space khớp cấu hình; `--force` re-embed; `--dry-run` không ghi DB; `--json` parse được; resume tiếp sau item lỗi.
- `GET /knowledge/embeddings/status` trả tổng hợp (gồm `ingestionStates`); `GET /knowledge/embeddings/items` trả trạng thái theo item + `GET /knowledge/embeddings/items/:id/status`; mọi endpoint ADMIN/EDITOR validate 400/403. Search chỉ nhận chunk `isActive + APPROVED + descriptor khớp`; đổi model/dimension/version tạo descriptor mới, thay/deactivate chunk cũ, không trộn không gian vector.
- Lưu ý vận hành: approve không còn chờ embedding trong request; đợi worker xử lý rồi kiểm tra status; runbook `docs/runbook-rag.md` mô tả backup/kiểm tra, dry-run, chạy thật, kiểm tra status, retry và rollback migration.

### 13.3 Chunker (#73)

- `knowledge-chunker.ts`: policy mặc định `version=2026.12.3`, `maxChars=900`, `maxTokens=220` (xấp xỉ 4 ký tự/token), `overlapChars=120`, `maxChunks=200`, `includeTitleInChunk=true`.
- Chunker deterministic, ưu tiên heading/paragraph/câu, giữ bảng/danh sách theo dòng, overlap có kiểm soát, title dài bị rút gọn trong text nhưng giữ nguyên ở `metadata.title` và mọi chunk dài ≤ `maxChars`; metadata `chunkerVersion`/`section`/`sections`/`charCount`; text rỗng trả 0 chunk → `EMPTY_CONTENT`; vượt `maxChunks` trả `TOO_MANY_CHUNKS` (không còn `.slice(0,50)` âm thầm).
- `contentHash` = `sha256(text)` (không gộp version); `chunkerVersion` lưu trong metadata chunk và `KnowledgeIngestionState`, nên đổi `chunkerVersion` khiến reindex coi chunk/state cũ là chưa embed và re-chunk/re-embed. Test vector: bảng/list/heading, tiếng Việt có dấu/không dấu, nội dung trùng, rỗng, title dài, >50 chunk và giới hạn `maxChunks` không ghi partial.

### 13.4 Import dữ liệu embedding (#74)

- `POST /api/v1/knowledge/import/preview` (EDITOR/ADMIN) nhận `items` hoặc `content` (`format=json|jsonl|markdown`), trả chunk preview/số chunk/ước tính token/warnings/errors (thiếu nguồn, scope không tồn tại, trùng nội dung/externalId); không ghi DB.
- `POST /api/v1/knowledge/import` tạo `KnowledgeItem` ở `DRAFT`/`REVIEW`, idempotent theo `externalId` (hoặc hash nội dung `import:<sha256>`), không tự approve; `KnowledgeItem.externalId` unique được thêm bằng migration `20261221090000_knowledge_import_external_id`.
- Fixture mẫu: `packages/server/prisma/seed-data/knowledge-rag-sample.json`; lệnh `pnpm --dir packages/server rag:sample` tạo bản ghi `REVIEW`, thêm `--approve` để seed mẫu đã duyệt + xếp hàng embedding. Lệnh in rõ `activeChunks`/`pendingEmbeddingEvents`/`embeddingState`; seed không tự sinh vector, chưa cấu hình embedding thì RAG dùng lexical fallback (xem `docs/runbook-rag.md`).

### 13.5 Observability & debug RAG (#75)

- `KnowledgeSearchService` trả `diagnostics` (`vectorHits`, `lexicalHits`, `rerankApplied`, `embeddingDescriptor`) + `fallbackReason` (`EMBEDDING_UNAVAILABLE`, `EMBEDDING_SPACE_MISMATCH`, `VECTOR_ERROR`, `LEXICAL_ERROR`, `NO_CHUNKS`, `NO_MATCHING_CHUNKS`, `NO_APPROVED_KNOWLEDGE`) và log JSON (không ghi câu hỏi/PII).
- `POST /api/v1/knowledge/search/debug` (EDITOR/ADMIN) trả mode/chunk scores/fallbackReason; `rag_hybrid_eval` trong `pnpm test:eval` kiểm tra hybrid/vector/lexical/fallback.

### 13.6 Vector store & Qdrant tùy chọn (#76)

- Mặc định `VECTOR_STORE=pgvector` (PostgreSQL + `vector(1024)` + HNSW + GIN/trgm). Adapter Qdrant đặt sau `ChunkIndexPort`: `QdrantKnowledgeChunkIndex` dùng REST `/collections`, `/points`, `/points/search`, `/points/delete`; lexical leg vẫn dùng PostgreSQL FTS để hybrid RRF.
- Chọn `VECTOR_STORE=qdrant` + `QDRANT_URL`/`QDRANT_API_KEY`/`QDRANT_COLLECTION`; `validateEnv` và constructor adapter fail-fast (`QDRANT_NOT_CONFIGURED`) nếu thiếu `QDRANT_URL`. `deactivateItem` cập nhật `isActive=false` ở Postgres và xoá point Qdrant theo filter `knowledgeItemId`; upsert/xoá stale point giới hạn theo `knowledgeItemId + knowledgeVersion` để không xoá nhầm version khác.
- Sync dữ liệu active: `pnpm --dir packages/server rag:sync-qdrant -- [--dry-run] [--limit N] [--cursor TOKEN]`; `--limit` là số item tối đa mỗi trang (mặc định 10000). Kết quả JSON gồm `items`, `chunks`, `dryRun`, `done`, `nextCursor` (`null` khi hết); mỗi trang lấy trọn các chunk của item/version được chọn nên không cắt giữa item, chạy lại cùng cursor idempotent (point id hash theo `knowledgeItemId:version:chunkIndex:contentHash`) và không tạo bản ghi trùng. Resume bằng `--cursor "<nextCursor>"` cho tới `done:true`; dry-run chỉ đọc Postgres, không gọi Qdrant. Rollback: đổi `VECTOR_STORE=pgvector` (dữ liệu Postgres vẫn được ghi song song để lexical + rollback).
- Benchmark: `pnpm --dir packages/server rag:benchmark -- [--runs N] [--limit K]` (cần đã có `KnowledgeChunk` embedding) in `vectorStore/chunks/runs/limit/recallAtK/p50Ms/p95Ms/avgMs` cho vector store đang chọn. Kết quả đo local đã ghi nhận ngày 2026-12-20 trên 50 chunk tổng hợp (30 query, limit 5, pgvector): `recall@5=1`, `p50=4.12ms`, `p95=6.15ms`, `avg=4.18ms`; **giới hạn:** môi trường dev chưa có service Qdrant thật nên chưa có số liệu latency/recall Qdrant, chưa thể chốt chuyển đổi và không suy diễn số liệu Qdrant từ pgvector.
- Hướng dẫn đo Qdrant trước khi bật production:
  1. Dựng Qdrant local `docker run --rm -p 6333:6333 qdrant/qdrant` (hoặc service Qdrant staging có backup/restore; không dùng chung dữ liệu production).
  2. Dùng DB test đã migrate, có active `KnowledgeChunk` embedding 1024 và cùng tập dữ liệu cho hai store (khuyến nghị 1k–10k chunk); ghi baseline `VECTOR_STORE=pgvector pnpm --dir packages/server rag:benchmark -- --runs 30 --limit 5`.
  3. Sync sang Qdrant: `VECTOR_STORE=qdrant QDRANT_URL=http://localhost:6333 pnpm --dir packages/server rag:sync-qdrant -- --dry-run --limit 100`; bỏ `--dry-run`, lặp lệnh với `--cursor "<nextCursor>"` tới `done:true`; kiểm tra `GET /api/v1/knowledge/embeddings/health` (collection size 1024) rồi đo cùng benchmark với `VECTOR_STORE=qdrant QDRANT_URL=http://localhost:6333`.
  4. Ngưỡng chuyển đổi (đề xuất): chỉ chuyển mặc định sang Qdrant khi cùng tập dữ liệu có `recall@5` không thấp hơn pgvector, `p95` ≤ 100ms và không tệ hơn 1.5× p95 pgvector trên cùng máy, không lỗi filter/descriptor/health, và đã diễn tập rollback về `VECTOR_STORE=pgvector`. Không đạt ngưỡng hoặc chưa có số liệu Qdrant thật → giữ pgvector; ghi lại đủ 8 trường benchmark vào PR/docs khi đo.

### 13.7 Hợp đồng P0.2 — hồ sơ sản xuất, task an toàn, thông báo & cài đặt (#85)

- `GET /api/v1/farm-records/profile`: `plan` trả `{ available, items, activePlan, tasks }`, `safety` trả `{ available, profile, items, windows (ACTIVE), latestCheck }`; `available=false` chỉ khi module lỗi/không khả dụng, hộ chưa có kế hoạch vẫn `available=true` với `activePlan:null`/`tasks:[]`/`windows:[]`/`latestCheck:null`. FarmRecords đọc qua `CarePlanningService.getActivePlanContext` và `SafetyDecisionService.getLatestSafetyState`, giữ `farm/sites/care/health`.
- Task `safetyRequired`:
  - `PRE_ACTION` (bón/phun/tiêm): draft `record_input_application` nhận `careTaskId?`; validate owned/cùng unit/`safetyRequired=true`/`PENDING|OVERDUE`; transaction capture confirm cập nhật `CareTask` → `DONE`, `completedEventId`, `completedAt`, `version++` sau khi tạo `SafetyCheck`/`SafetyWindow`/`EventLog`; verdict C/thiếu dữ liệu không tạo window, không DONE.
  - `PRE_HARVEST` (thu hoạch): `POST /care/tasks/:id/complete` gọi `SafetyDecisionService.evaluatePreHarvest` trong transaction; chỉ DONE khi verdict A và `dataCompleteness=100`; thiếu dữ liệu trả `422 CARE_TASK_SAFETY_CHECK_FAILED` kèm `careTaskId`/deep-link, task giữ `PENDING/OVERDUE`.
  - `POST /care/tasks/:id/complete` generic cho task `PRE_ACTION` vẫn trả `409 CARE_TASK_SAFETY_REQUIRED` kèm `careTaskId`, `action`, `deepLink`; `skip/reschedule` giữ nguyên.
- Notification: PWA map `CARE_REMINDER` → nhóm nhắc việc/icon lịch, `SAFETY_ALERT` → nhóm an toàn/icon cảnh báo; `notificationFromApi` đọc `payloadRefs` (`caseId`, `careTaskId`, `planId`, `unitId`, `checkId`, `windowId`); tap route `DIAGNOSIS_RESULT → /capture?case=`, `CARE_REMINDER → /home?taskId=`, `SAFETY_ALERT → /farm?taskId=`, fallback về `/home`/`/farm` khi thiếu ref. Consumer bổ sung `careTaskId` vào payloadRefs của reminder/an toàn; `SAFETY_ALERT` vẫn ưu tiên và không bị quiet hours chặn.
- Đọc/xoá tất cả thông báo thao tác **theo tab đang chọn** qua query `tab=all|weather|qa|reminder|safety` (mặc định `all`): `POST /notifications/read-all?tab=` và `DELETE /notifications?tab=`; server map tab sang category (`weather→WEATHER_ALERT`, `qa→DIAGNOSIS_RESULT`, `reminder→CARE_REMINDER,CAPTURE_SAVED`, `safety→SAFETY_ALERT`) và chỉ update/xoá trong phạm vi tab + `householdId`, trả `{updated}`/`{deleted}`; PWA cập nhật cache optimistic đúng tab và rollback khi lỗi.
- Preferences: `HouseholdProfile/HouseholdRecord/UpdatePreferencesRequest` có `reminderEnabled`, `quietHoursStart`, `quietHoursEnd`; `/profile/settings` nối `NotificationSettings` + `QuietHoursSetting`, validate cặp `HH:mm` (không trùng giờ), lưu qua `PATCH /households/me/preferences`, rollback khi lỗi.

### 13.8 Hợp đồng P0.4 — hỗ trợ đủ 3 lĩnh vực (#87)

- **Schema/migration:** `ProductionUnit.stockCount`, `PestDiseaseProfile.domain`, `CareTemplate.domain`; enum `EventType` bổ sung `FEEDING`, `VACCINATION`, `WEIGHING`, `EGG_COLLECTION`, `WATER_QUALITY_CHECK`, `HARVEST`.
- **Catalog & validation:** `SPECIES_SEED` đủ `CROP/LIVESTOCK/AQUA`; `ReferenceCatalogService.listSpecies(domain)` lọc theo domain; API `GET /api/v1/knowledge/reference/species?domain=` (nếu không truyền trả cả 3) và `resolve?text=` trả `domain`. `parseNewProductionUnitInput`/`prepareUnitUpdate`/draft validator từ chối species khác domain; `PestDiseaseService.createProfile` suy ra/validate domain từ `speciesIds`.
- **Capture:** `create_crop_planting` nhận `domain`, `speciesId`, `stockCount`, tự tạo Site `CHUONG/AO/LUONG`; LIVESTOCK/AQUA dùng event bắt đầu `OBSERVATION`; `CaptureDraftBuilder` ưu tiên catalog, sau đó domain slot/prefix.
- **CarePlanning & Safety:** 4 template APPROVED theo domain; `careTemplateMatchesUnit` nhận domain khi build/confirm; `eventTypeForCareTask` map task chăn nuôi/thủy sản; Safety `ProductTargetUse` hỗ trợ `PRODUCE/MEAT/EGG/MILK/AQUA` và withhold fail-closed; checklist `STANDARDS` mặc định theo `VIETGAP_LIVESTOCK_INTERNAL`/`VIETGAP_AQUA_INTERNAL`.
- **Diagnosis/Vision:** `CreateDiagnosisCaseDto.domain`; `DiagnosisService` suy ra và kiểm tra `subjectDomain` với unit/species; `DiagnosisAnalysisHandler` lọc profile APPROVED theo domain + species; `VisionAnalysisInput.domain` và prompt OpenAI-compatible/DeepSeek nêu rõ domain; `local` vẫn fail-closed.
- **PWA (giữ UI cũ):** `CaptureScreen` có 3 tab lĩnh vực (camera thật) và truyền `field` sang `/voice?capture=1&field=...`; `/history` lọc 3 nhóm từ API thật; `UnitEditSheet` có `domain`, `speciesId`, `stockCount`; `/capture?case=` là nơi xem kết quả chẩn đoán (route `/diagnosis` đã gỡ theo yêu cầu giữ UI cũ).
- **Kiểm thử:** unit/integration `reference-catalog-domain`, `diagnosis-analysis.handler`, `openai-compatible.provider`, `capture-profile`, `farm-profile-api`, `diagnosis-profile`, `care-planning-draft` (gồm case livestock/aqua), `safety-decision.integration` (gồm AQUA + standards AQUA), `pnpm --dir packages/pwa run test:unit`, E2E capture/voice; chạy `pnpm test:eval` giữ gate 100%.
