# NomoGreen AI — Phân tích DDD cho MVP giai đoạn 1

> Phiên bản: 0.1 (đề xuất) · Ngày: 2026-12-17
>
> **Tài liệu nền:** [Phân tích nghiệp vụ & toán](phan-tich-nghiep-vu.md) (§3.1 nguyên tắc, §4.4 phân kỳ, §7.11 nhập liệu 0-text, §9 mô hình dữ liệu) và [Kế hoạch kỹ thuật](ke-hoach-ky-thuat.md) (§1 kiểm toán, §3.1–§3.4 kiến trúc/API/state machine, §3.6 guardrails AI, §3.8 lưu trữ/offline, §3.10 lộ trình).
>
> **Phạm vi tài liệu:** phân tích **Domain-Driven Design** cho **MVP-1** — lát cắt đầu tiên của R1, ưu tiên AI, chẩn đoán qua ảnh, trợ lý AI, nhập liệu bằng giọng nói/chữ (0-text) cho thao tác dữ liệu tối thiểu, thời tiết và tin tức. Đây là tài liệu thiết kế domain, không phải schema DB hay đặc tả API cuối cùng; các quyết định nghiệp vụ vẫn lấy từ tài liệu nghiệp vụ.

---

## 1. Mục tiêu và phạm vi MVP-1

### 1.1 Định vị MVP-1

MVP-1 phải chứng minh vòng giá trị ngắn nhất:

1. Người dùng mở ứng dụng, nhận ngay thông tin thời tiết và tin tức hữu ích theo vị trí.
2. Người dùng hỏi trợ lý AI bằng giọng nói/chữ và nhận câu trả lời có nguồn, đọc to được.
3. Người dùng chụp ảnh cây bị bệnh, nhận kết quả sơ bộ có độ tin cậy, nguồn và khuyến cáo an toàn.
4. Người dùng nói/chạm chip để tạo dữ liệu trang trại tối thiểu (trồng cây, ghi nhật ký chăm sóc) qua bản nháp có xác nhận, không cần gõ tay.
5. Mọi dữ liệu chính thức chỉ được ghi qua quy tắc tất định, có nguồn, xác nhận và kiểm toán.

MVP-1 là **vertical slice mỏng**, không phải toàn bộ R1. Các phần R1 còn lại (nhắc việc theo quy trình, cửa sổ an toàn, kiểm tra trước hành động, đọc nhãn, kiểm tra trước thu hoạch, chăn nuôi đầy đủ) được mở sau mà không thay đổi mô hình lõi.

### 1.2 Phạm vi chức năng

| Nhóm chức năng           | Trong MVP-1                                                                                                                                                                                       | Ngoài MVP-1 (R1 đầy đủ / R2 / R3)                                                                                                    |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Tài khoản & hộ gia đình  | Đăng ký/đăng nhập tài khoản + mật khẩu; hồ sơ hộ tối thiểu; xã/tỉnh; cài đặt chữ lớn, âm thanh, quyền riêng tư cơ bản                                                                             | OTP, đăng nhập mạng xã hội, nhiều thành viên/phân quyền phức tạp, hộ kinh doanh/B2B                                                  |
| Trợ lý AI                | Hỏi đáp bằng chữ/giọng nói; câu trả lời chỉ dựa trên tri thức **đã duyệt & còn hiệu lực**; kèm nguồn, nghe đọc, phản hồi Hữu ích/Không đúng; ghi nhận câu hỏi chưa có dữ liệu                     | Chuyển chuyên gia/cộng đồng, tự động thực hiện hành động, cá nhân hóa sâu theo lịch sử dài hạn                                       |
| Chẩn đoán qua ảnh        | Chẩn đoán cây trồng (nhóm rau phổ biến) qua ảnh; kiểm tra chất lượng ảnh; top ứng viên + độ tin cậy; khuyến cáo theo thứ tự IPM từ kho đã duyệt; lưu lịch sử; nhắc chụp lại; miễn trừ trách nhiệm | Chẩn đoán gia cầm/thủy sản (schema sẵn sàng, bật khi có dữ liệu), phác đồ hóa học chi tiết, đọc nhãn thuốc, kiểm tra trước hành động |
| Nhập liệu 0-text         | Hội thoại voice/text/chip → bản nháp có nguồn từng trường → xác nhận → commit; whitelist ý định: `create_crop_planting`, `log_care_event` (tưới, làm cỏ, tỉa, bắt sâu thủ công, ghi quan sát)     | Bón phân, phun thuốc, thuốc thú y, tiêm vắc-xin, thu hoạch, tạo nhắc việc theo quy trình, tạo đàn/ao, sửa dữ liệu đã commit          |
| Hồ sơ sản xuất tối thiểu | `FARM`, `SITE`, `PRODUCTION_UNIT` (lĩnh vực `CROP/LIVESTOCK/AQUA`), `EVENT_LOG`; catalog loài, CareTemplate, SafetyDecision và Diagnosis đã lọc theo lĩnh vực (P0.4 #87)                          | Sổ đàn/sổ ao đầy đủ, quy trình mẫu, lịch chăm sóc, cửa sổ an toàn, kho vật tư, thu hoạch, chi phí, QR truy xuất                      |
| Thời tiết & cảnh báo     | Thời tiết hiện tại + dự báo 24–48h theo xã/tỉnh; chuẩn hóa cảnh báo nguy hiểm từ nhà cung cấp; snapshot có nguồn/thời hạn; hiển thị Trang chủ; tạo thông báo trong app                            | Tự dự báo, cảnh báo dịch/thủy văn chuyên sâu, IoT cảm biến, khuyến nghị nông vụ tự động phức tạp                                     |
| Tin tức                  | Danh sách + chi tiết bài đã xuất bản, phân loại, nguồn/tác giả, phạm vi vùng (nếu có); nguồn biên tập hoặc nhập từ feed cần duyệt                                                                 | Cộng đồng đăng bài, bình luận, chuyên gia trả lời, nội dung do người dùng tạo (UGC)                                                  |
| Thông báo                | Trung tâm thông báo trong app: cảnh báo thời tiết, kết quả chẩn đoán, xác nhận đã lưu dữ liệu; đánh dấu đã đọc; chống trùng theo sự kiện nguồn                                                    | Push bắt buộc, Zalo/SMS/email, nhắc việc theo lịch, giờ yên tĩnh nâng cao, thông báo dịch tự động                                    |
| Hạ tầng AI & media       | Adapter ASR/LLM/Vision/TTS; lưu ảnh/audio tạm có TTL; kiểm soát kích thước, quyền riêng tư, phiên bản model/prompt; audit                                                                         | Fine-tune, model on-device, vector DB quy mô lớn, tự host inference ở MVP                                                            |
| Cộng đồng, chợ, khác     | —                                                                                                                                                                                                 | Cộng đồng, chuyên gia, giá nông sản, chợ, thanh toán, hồ sơ QR, thực đơn dinh dưỡng, thủy sản, chăn nuôi mở rộng, IoT/cảm biến       |

### 1.3 Nguyên tắc thiết kế kế thừa từ tài liệu nền

| Nguyên tắc nền                                                       | Hệ quả thiết kế DDD                                                                                                                              |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| P2/P3 — Rule Engine quyết định, AI diễn giải; chỉ dùng dữ liệu duyệt | `Advisory` và `Diagnosis` chỉ đọc `Knowledge` ở trạng thái `APPROVED`; kết luận an toàn/mức tin cậy do domain policy quyết định, không do LLM    |
| P11/P12 — Hội thoại trước, bản nháp tách khỏi dữ liệu chính thức     | `CaptureSession`/`EntityDraft` là aggregate riêng; dữ liệu chính thức chỉ tồn tại sau `confirm` + validator + commit nguyên tử                   |
| P6/P7 — Thận trọng khi thiếu dữ liệu, truy vết & phiên bản           | Mọi câu trả lời/chẩn đoán/commit lưu phiên bản KB, model/prompt, policy; thiếu dữ liệu an toàn ⇒ không kết luận chắc chắn                        |
| P10 — Dữ liệu theo dòng sự kiện, không xóa cứng                      | `EVENT_LOG` append-only, sửa bằng bản điều chỉnh liên kết; không xóa cứng trừ quy trình quyền riêng tư                                           |
| Kế hoạch kỹ thuật §3.1 — Deterministic boundary                      | ASR/LLM/Vision chỉ trả candidate/transcript; parser, resolver, validator, state machine, commit là code tất định, kiểm thử được                  |
| Kế hoạch kỹ thuật §3.8 — Offline & privacy                           | Bản nháp/offline queue không auto-commit; audio thô có TTL; ảnh/transcript tối thiểu hóa PII; idempotency key chống ghi trùng khi retry/mất mạng |

### 1.4 Quy ước mô hình

- Mã thực thể/giá trị dùng tiếng Anh (`Aggregate`, `Value Object`, `Domain Event`); ngôn ngữ nghiệp vụ hiển thị tiếng Việt trong Ubiquitous Language.
- ID dùng ULID/UUIDv7 sinh phía server; thời điểm lưu UTC; ngày nghiệp vụ hiểu theo `Asia/Ho_Chi_Minh`.
- Domain event đặt tên quá khứ (`CaptureCommitted`, `DiagnosisCompleted`); command đặt tên mệnh lệnh (`ConfirmCapture`, `RequestDiagnosis`).
- Đây là **modular monolith** (NestJS + Fastify + PostgreSQL): mỗi bounded context là một module với domain/application/infrastructure/api riêng; chưa tách microservice.

---

## 2. Strategic Design

### 2.1 Phân loại subdomain

| Subdomain              | Loại          | Bounded context       | Lý do phân loại                                                                                        |
| ---------------------- | ------------- | --------------------- | ------------------------------------------------------------------------------------------------------ |
| Nhập liệu 0-text       | **Core**      | `Capture`             | Khác biệt cạnh tranh: biến lời nói thành dữ liệu có cấu trúc an toàn, có nguồn, có xác nhận            |
| Trợ lý AI              | **Core**      | `Advisory`            | Trải nghiệm cốt lõi; chất lượng grounding, nguồn và an toàn trả lời quyết định niềm tin                |
| Chẩn đoán qua ảnh      | **Core**      | `Diagnosis`           | Giá trị trực tiếp cho nông hộ; cần chính sách tin cậy và an toàn riêng                                 |
| Kho tri thức           | **Core**      | `Knowledge`           | Tài sản tri thức đã duyệt, có phiên bản và phạm vi vùng — nền cho cả trợ lý và chẩn đoán               |
| Hồ sơ sản xuất         | Supporting    | `FarmRecords`         | Cần cho dữ liệu người dùng tạo ra; MVP chỉ giữ mức tối thiểu, sẽ mở rộng thành xương sống nghiệp vụ R1 |
| Hộ gia đình & truy cập | Supporting    | `AccessHousehold`     | Nền tảng danh tính, vị trí, cài đặt, quyền riêng tư; không phải khác biệt cốt lõi                      |
| Thời tiết              | Supporting    | `Weather`             | Tiện ích thiết yếu; dữ liệu từ nhà cung cấp ngoài, giá trị nằm ở chuẩn hóa + ngữ cảnh vị trí           |
| Tin tức                | Supporting    | `News`                | Giữ chân và cung cấp thông tin; biên tập độc lập, không phụ thuộc logic AI                             |
| Thông báo              | Supporting    | `Notifications`       | Kênh phân phối sự kiện trong app; mỏng, tiêu thụ event từ context khác                                 |
| Media                  | Generic       | `MediaAssets`         | Lưu trữ/upload/scan/TTL ảnh và audio; hành vi hạ tầng, không chứa luật nghiệp vụ                       |
| AI Gateway             | Generic/Infra | `AiGateway` (adapter) | Cổng tích hợp ASR/LLM/Vision/TTS; ACL che nhà cung cấp, không sở hữu trạng thái nghiệp vụ              |

> **Nguyên tắc đầu tư:** đầu tư mô hình giàu nhất cho `Capture`, `Advisory`, `Diagnosis`, `Knowledge`; giữ `FarmRecords`, `Weather`, `News`, `Notifications`, `AccessHousehold` gọn nhưng có biên giới rõ để mở rộng.

### 2.2 Bounded contexts và quyền sở hữu

| Context           | Aggregate root / dữ liệu sở hữu                                                                                       | Không sở hữu                                                  | Giao tiếp chính                                                              |
| ----------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `AccessHousehold` | `Account`, `Household` (vị trí, cài đặt, consent)                                                                     | Quyền sở hữu farm/site (chỉ tham chiếu `householdId`)         | Open Host Service cho danh tính/hộ/vị trí; xác thực tại API gateway          |
| `Knowledge`       | `KnowledgeItem`, `PestDiseaseProfile`, danh mục tham chiếu (vùng, loài, tên địa phương, đơn vị), `UnansweredQuestion` | Nội dung trả lời cụ thể của từng câu hỏi; case chẩn đoán      | Published Language chỉ đọc (bản đã duyệt + phiên bản)                        |
| `Advisory`        | `Conversation` (messages, citations), `AiAnswerLog`, `AnswerFeedback`                                                 | KB, hành động ghi dữ liệu                                     | Đọc Knowledge; gọi AI Gateway qua port; phát `UnansweredQuestionRaised`      |
| `Diagnosis`       | `DiagnosisCase` (media, quality, candidates, kết quả, feedback)                                                       | KB bệnh/sâu, kết luận an toàn tiền hành động                  | Đọc Knowledge + Media; gọi Vision port; phát `DiagnosisCompleted`            |
| `Capture`         | `CaptureSession` (turns, `EntityDraft`, provenance, draftVersion), `CaptureCommit`                                    | Bản ghi nghiệp vụ chính thức (`FARM`, `SITE`, `EVENT_LOG`)    | Gọi FarmRecords bằng contract commit; gọi AI Gateway; đọc catalog Knowledge  |
| `FarmRecords`     | `Farm`, `Site`, `ProductionUnit`, `EventLog`                                                                          | Bản nháp hội thoại; KB; chẩn đoán                             | Cung cấp lệnh commit/validate cho Capture; phát domain event                 |
| `Weather`         | `WeatherSnapshot`, `WeatherAlert`                                                                                     | Vị trí chuẩn (chỉ tham chiếu `LocationRef`), thông báo đã tạo | ACL tới nhà cung cấp; Published Language snapshot/alert; phát event cảnh báo |
| `News`            | `NewsArticle` (và danh mục biên tập)                                                                                  | Media binary; người dùng/cộng đồng                            | ACL nguồn ngoài → bản nháp chờ duyệt; đọc Media cho ảnh bìa                  |
| `Notifications`   | `Notification` (read state, dedupe key)                                                                               | Sự kiện nguồn (weather alert, diagnosis, capture)             | Consumer async các integration event; in-app only ở MVP                      |
| `MediaAssets`     | `MediaAsset` (metadata, storage key, quét file, TTL)                                                                  | Quyền truy cập nghiệp vụ theo hộ (do context gọi kiểm tra)    | Upload/download qua signed URL; phát `MediaUploaded`/`MediaExpired`          |
| `AiGateway`       | Không aggregate nghiệp vụ; chỉ adapter/call log kỹ thuật                                                              | Bất kỳ dữ liệu chính thức nào; quyết định nghiệp vụ           | Port nội bộ `AsrPort`, `LlmPort`, `VisionPort`, `TtsPort`; ACL che vendor    |

### 2.3 Context Map

```mermaid
flowchart LR
  subgraph Core["Core Domain"]
    CAP[Capture]
    ADV[Advisory]
    DIAG[Diagnosis]
    KB[Knowledge]
  end

  subgraph Supporting["Supporting Domain"]
    ACC[Access & Household]
    FARM[Farm Records]
    WEA[Weather]
    NEWS[News]
    NOTI[Notifications]
  end

  subgraph Generic["Generic / Infrastructure"]
    MEDIA[Media Assets]
    AIGW[AI Gateway]
  end

  EXT_AI[(ASR / LLM / Vision / TTS)]
  EXT_W[(Weather Provider)]
  EXT_N[(News Sources)]

  ACC -->|"Open Host: household, location, auth context"| CAP
  ACC -->|"Open Host: household, location"| FARM
  ACC -->|"Open Host: location"| WEA
  ACC -->|"Open Host: household, cài đặt"| NOTI

  KB -->|"Published Language: bản đã duyệt + version"| ADV
  KB -->|"Published Language: disease profiles"| DIAG
  KB -->|"Published Language: species/alias/unit"| CAP

  CAP -->|"Customer-Supplier: CommitCaptureBundle"| FARM
  FARM -->|"Integration events (outbox)"| NOTI
  DIAG -->|"Integration events"| NOTI
  WEA -->|"Integration events: WeatherAlertRaised"| NOTI

  ADV -->|"read KB / emit UnansweredQuestion"| KB
  CAP -->|"port ASR / NLU / TTS"| AIGW
  ADV -->|"port LLM / ASR / TTS"| AIGW
  DIAG -->|"port Vision"| AIGW

  DIAG -->|"mediaIds"| MEDIA
  CAP -->|"audio tạm / ảnh (nếu có)"| MEDIA
  NEWS -->|"cover media"| MEDIA

  AIGW -->|"ACL"| EXT_AI
  WEA -->|"ACL"| EXT_W
  NEWS -->|"ACL import draft"| EXT_N
```

| Quan hệ                                    | Kiểu DDD                 | Hợp đồng / quy tắc                                                                                                                           |
| ------------------------------------------ | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `Knowledge` → `Advisory/Diagnosis/Capture` | Published Language       | Chỉ đọc bản `APPROVED`, còn hiệu lực; consumer lưu `knowledgeItemId + version` để trích dẫn/audit; không ghi ngược KB                        |
| `Capture` → `FarmRecords`                  | Customer-Supplier        | `FarmRecords` công bố lệnh nghiệp vụ commit bundle, tự kiểm tra invariant và trả `createdRefs`; Capture không ghi bảng FarmRecords trực tiếp |
| `AccessHousehold` → các context            | Open Host Service        | Cung cấp `householdId`, `LocationRef`, cài đặt; context khác chỉ lưu tham chiếu, không sao chép dữ liệu cá nhân không cần thiết              |
| `Advisory/Diagnosis` → `Knowledge`         | Customer-Supplier (read) | Customer (Advisory/Diagnosis) cần Knowledge đã duyệt; Knowledge là upstream cung cấp read contract có version                                |
| `Weather/News` → nguồn ngoài               | Anti-Corruption Layer    | Adapter chuẩn hóa sang mô hình nội bộ; lỗi/đổi định dạng nhà cung cấp không lan vào domain                                                   |
| `AI Gateway` → vendor AI                   | ACL / Ports & Adapters   | Domain chỉ thấy kết quả typed; vendor SDK/prompt nằm trong adapter; model/prompt version được log                                            |
| Các context → `Notifications`              | Event-driven, eventual   | Integration event qua outbox; at-least-once; Notification dedupe theo `sourceEventId`; lỗi gửi không rollback giao dịch gốc                  |
| `Diagnosis/Capture/News` → `MediaAssets`   | Customer-Supplier        | Chỉ nhận `mediaId` + signed URL; quyền truy cập theo owner/purpose; không nhúng binary vào domain                                            |

### 2.4 Ubiquitous Language (ngôn ngữ chung)

| Thuật ngữ (VI)       | Mã khái niệm                        | Định nghĩa / quy tắc sử dụng                                                                                                            |
| -------------------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Tài khoản            | `Account`                           | Danh tính đăng nhập của người dùng; MVP dùng tài khoản + mật khẩu                                                                       |
| Hộ gia đình          | `Household`                         | Chủ thể sở hữu dữ liệu trang trại, cài đặt, vị trí và quyền riêng tư                                                                    |
| Vị trí               | `LocationRef`                       | Cặp mã tỉnh/xã (và tùy chọn tọa độ đã làm tròn); dùng chung cho thời tiết, tri thức theo vùng; không lưu địa chỉ chi tiết khi không cần |
| Trang trại           | `Farm`                              | Không gian sản xuất của hộ (vườn/chuồng/ao kết hợp); MVP tối thiểu nhưng tên gọi không gắn cứng vào "vườn"                              |
| Khu vực sản xuất     | `Site`                              | Đơn vị vật lý trong farm: luống, chậu, giàn, nhà màng, chuồng, ao/bể… (MVP chủ yếu luống/chậu)                                          |
| Đơn vị sản xuất      | `ProductionUnit`                    | Đối tượng đang được nuôi/trồng tại một `Site`: cây trồng (loài, giống, ngày bắt đầu), sau này là đàn/ao/lứa                             |
| Sự kiện nhật ký      | `EventLog`                          | Bản ghi append-only việc đã xảy ra trên `ProductionUnit`/`Site`; sửa bằng bản điều chỉnh, không xóa cứng                                |
| Ghi chú chăm sóc     | `CareEvent` (loại trong `EventLog`) | Sự kiện chăm sóc an toàn như tưới, làm cỏ, tỉa, bắt sâu thủ công, quan sát; KHÔNG gồm phun/bón/dùng thuốc ở MVP-1                       |
| Tri thức đã duyệt    | `KnowledgeItem` (`APPROVED`)        | Nội dung có nguồn, người duyệt, phiên bản, phạm vi vùng/loài, còn hiệu lực; đơn vị tri thức duy nhất được AI trích dẫn                  |
| Hồ sơ dịch hại/bệnh  | `PestDiseaseProfile`                | Tri thức có cấu trúc về một bệnh/sâu: loài, triệu chứng, mức độ, biện pháp IPM, nguồn; có phiên bản                                     |
| Trích dẫn            | `Citation`                          | Tham chiếu tới `knowledgeItemId + version` (và snapshot thời tiết nếu dùng) mà câu trả lời/chẩn đoán dựa vào                            |
| Phiên nhập liệu      | `CaptureSession`                    | Một phiên hội thoại/thao tác để tạo bản nháp dữ liệu; có trạng thái, `draftVersion`, TTL                                                |
| Lượt hội thoại       | `CaptureTurn`                       | Một lần người dùng nói/gõ/chọn chip/gửi ảnh trong phiên; ghi append-only để audit                                                       |
| Ý định               | `IntentCode`                        | Loại thao tác người dùng muốn làm (vd `create_crop_planting`, `log_care_event`); whitelist theo schema version                          |
| Khe dữ liệu          | `Slot`                              | Một trường thông tin cần điền trong bản nháp (vd `species`, `area_m2`, `start_date`)                                                    |
| Bản nháp thực thể    | `EntityDraft`                       | Mô tả sẽ tạo/cập nhật trong tương lai (`SITE`, `PRODUCTION_UNIT`, `EVENT_LOG`); **không phải** bản ghi chính thức                       |
| Nguồn gốc trường     | `FieldProvenance`                   | Ghi nguồn từng giá trị (`user_voice`, `user_text`, `user_chip`, `user_skip`, `context`, `photo_ocr`, `default`) + confidence + status   |
| Phiên bản bản nháp   | `draftVersion`                      | Khóa lạc quan tăng sau mỗi thay đổi; xác nhận phải gửi đúng version hiện hành                                                           |
| Xác nhận commit      | `CaptureConfirm`                    | Hành động người dùng chấp nhận thẻ tóm tắt; kèm `idempotencyKey`; không có commit nếu thiếu                                             |
| Bản ghi commit       | `CaptureCommit`                     | Bản ghi kiểm toán một lần commit thành công/thất bại; giữ `createdRefs`, version schema/rule/model                                      |
| Câu trả lời AI       | `AiAnswer`                          | Câu trả lời của `Advisory` có kết luận, bước/lý do, `Citation`, metadata model/prompt/KB                                                |
| Câu hỏi chưa trả lời | `UnansweredQuestion`                | Câu hỏi không có tri thức đã duyệt để trả lời; đưa vào hàng đợi biên tập, không bịa đáp án                                              |
| Ca chẩn đoán         | `DiagnosisCase`                     | Một lần chẩn đoán qua ảnh của người dùng, từ ảnh đầu vào đến kết quả, phản hồi, phiên bản model/KB                                      |
| Ứng viên chẩn đoán   | `DiagnosisCandidate`                | Một khả năng bệnh/sâu kèm độ tin cậy, tham chiếu `PestDiseaseProfile` + version                                                         |
| Mức tin cậy          | `ConfidenceLevel`                   | `HIGH` / `MEDIUM` / `LOW` theo chính sách cấu hình có phiên bản; quyết định mức hiển thị/khuyến cáo                                     |
| Snapshot thời tiết   | `WeatherSnapshot`                   | Ảnh chụp dữ liệu thời tiết tại một vị trí/thời điểm, có nguồn, thời điểm lấy, hạn hiệu lực                                              |
| Cảnh báo thời tiết   | `WeatherAlert`                      | Cảnh báo nguy hiểm đã chuẩn hóa (mưa lớn, nắng nóng, rét, bão…) có hiệu lực theo vị trí/thời gian                                       |
| Bài tin tức          | `NewsArticle`                       | Bài viết do biên tập/nhập có duyệt; có nguồn, trạng thái xuất bản, phân loại; không phải nội dung cộng đồng                             |
| Thông báo            | `Notification`                      | Mục trong trung tâm thông báo của hộ, sinh từ sự kiện nguồn; có trạng thái đã đọc và khóa chống trùng                                   |
| Media asset          | `MediaAsset`                        | Tệp ảnh/audio đã upload, có metadata, checksum, mục đích sử dụng, TTL và quyền truy cập                                                 |

---

## 3. Tactical Design

### 3.1 Access & Household (`AccessHousehold`)

**Vai trò MVP-1:** đăng ký/đăng nhập, hồ sơ hộ, vị trí xã/tỉnh, cài đặt chữ lớn/âm thanh, consent quyền riêng tư; cung cấp ngữ cảnh cho các context khác.

#### Aggregate

| Aggregate     | Thành phần / VO                                                                                                                                                                                                                                       | Invariant bắt buộc                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Account`     | `accountId`, `loginIdentifier` (email/SĐT chuẩn hóa), `passwordHash`, `status` (`ACTIVE/LOCKED/DELETED`), `createdAt`                                                                                                                                 | Định danh duy nhất; không lưu mật khẩu thô; tài khoản `DELETED` không đăng nhập được                                                                                                                                                                                                                                                                                                                                                              |
| `Household`   | `householdId`, `ownerAccountId`, `displayName`, `location: LocationRef` (chỉ `provinceCode` + `communeCode`), `goals[]`, `sensitiveGroups[]`, `preferences` (textScale, voiceEnabled, notification toggles), `safetyProfile?`, `consents[]`, `status` | `ownerAccountId` tồn tại; `location` phải là mã tỉnh/xã hợp lệ trong danh mục Knowledge (không quận/huyện, không tọa độ thô); `goals` ∈ 4 mã chuẩn, `sensitiveGroups` ∈ 3 mã chuẩn do `shared/household-profile` validate; `goals[]`/`sensitiveGroups[]` là nguồn sự thật duy nhất, `safetyProfile.groups` chỉ tương thích; thay đổi consent có version + thời điểm; `GET /households/me` chỉ chủ hộ (`ownerAccountId === actor.accountId`, P5.2) |
| `AuthSession` | `sessionId`, `accountId`, `expiresAt`, `deviceLabel?` (hoặc lưu ở hạ tầng phiên)                                                                                                                                                                      | Chỉ phục vụ xác thực; không chứa dữ liệu nghiệp vụ; hết hạn theo cấu hình                                                                                                                                                                                                                                                                                                                                                                         |

**Value Object:** `LocationRef(provinceCode, communeCode, roundedCoords?)`, `DisplayName`, `NotificationPreferences`, `ConsentRecord(type, version, grantedAt, revokedAt?)`.

#### Command / Domain Event

- Command: `RegisterAccount`, `Login`, `CompleteHouseholdProfile`, `ChangeHouseholdLocation`, `UpdatePreferences`, `GrantConsent`, `RevokeConsent`, `RequestDataExport` (MVP chỉ lưu yêu cầu nếu chưa có pipeline).
- Event: `AccountRegistered`, `HouseholdProfileCompleted`, `HouseholdLocationChanged`, `HouseholdPreferencesChanged`, `ConsentChanged`.

> **MVP-1:** xác thực chỉ tài khoản + mật khẩu. OTP/SSO là phần mở rộng của cùng `Account`, không ảnh hưởng các context khác vì chúng chỉ cần `householdId` + `LocationRef`.

---

### 3.2 Knowledge Library (`Knowledge`)

**Vai trò MVP-1:** kho tri thức đã duyệt và dữ liệu tham chiếu dùng chung; không chứa trạng thái hội thoại hay case chẩn đoán.

#### Aggregate

| Aggregate            | Thành phần / VO                                                                                                                                                                                                                                                | Invariant bắt buộc                                                                                                                                                                 |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `KnowledgeItem`      | `knowledgeId`, `kind` (`GUIDE/PEST_DISEASE/SAFETY_NOTICE/CARE_NOTE`), `title`, `contentBlocks[]`, `scope` (`speciesIds`, `regionCodes` hoặc `ALL`), `sources[]`, `status` (`DRAFT/REVIEW/APPROVED/RETIRED`), `version`, `validFrom/validTo?`, `approvedBy/At?` | Chỉ `APPROVED` và trong thời hạn hiệu lực mới được trả cho consumer; khi sửa nội dung đã duyệt phải tạo version mới; `sources` rỗng không được duyệt; người duyệt khác người tạo   |
| `PestDiseaseProfile` | `profileId`, `speciesIds[]`, `commonName`, `scientificName?`, `symptomTags[]`, `severity`, `spreadRisk`, `ipmSteps[]` (thứ tự ưu tiên: canh tác/thủ công → sinh học → hóa học nếu có + điều kiện an toàn), `sources[]`, `scope`, `status`, `version`           | Kết quả chẩn đoán chỉ trích dẫn profile `APPROVED`; bước hóa học (nếu có) phải có dữ liệu cấu trúc đầy đủ về phạm vi, liều/điều kiện an toàn và cảnh báo; không tự do sinh văn bản |
| `ReferenceCatalog`   | Danh mục vùng (`Region/Province/Commune`), loài cây/vật nuôi (`Species` có `verified`), tên địa phương/alias (`LocalNameEntry`, cờ `isGeneric`), đơn vị quy đổi (`UnitConversion`)                                                                             | Chỉ entry `ACTIVE` được dùng; alias generic không được resolve thành một loài cụ thể; thay đổi danh mục phải có version để audit resolver                                          |
| `UnansweredQuestion` | `questionId`, `rawQuestion`/tóm tắt đã che PII, `context` (vùng, loài), `frequency`, `status` (`OPEN/TRIAGED/RESOLVED`), `assignedTo?`                                                                                                                         | Được tạo từ `Advisory`; không tự động biến thành câu trả lời cho người dùng khác khi chưa duyệt                                                                                    |

**Policy / domain service:**

- `ApprovalPolicy`: chỉ reviewer có quyền được `approve`; phiên bản cũ giữ nguyên để trích dẫn lịch sử.
- `ScopeMatchPolicy`: trả lời/chẩn đoán ưu tiên nguồn phạm vi hẹp nhất (xã → tỉnh → vùng → toàn quốc); nếu thiếu dữ liệu cấp hẹp, nói rõ dùng cấp cao hơn.
- `AliasResolutionPolicy`: tên đồng nghĩa/generic trả danh sách ứng viên; không tự chọn top-1 khi mơ hồ.

**Command / Event:** `CreateDraft`, `SubmitForReview`, `ApproveVersion`, `RetireVersion`, `UpsertReferenceEntry`, `TriageUnansweredQuestion`; `KnowledgeApproved`, `KnowledgeRetired`, `ReferenceCatalogUpdated`, `UnansweredQuestionRecorded`.

> **Back-office** không phải bounded context riêng ở MVP-1: là tập use case quản trị trong module `Knowledge` (duyệt tri thức/biên tập tin tức), gọi qua API nội bộ có phân quyền.

---

### 3.3 Advisory Assistant (`Advisory`)

**Vai trò MVP-1:** trả lời câu hỏi bằng chữ/giọng nói dựa trên tri thức đã duyệt, có nguồn, có nghe đọc, có phản hồi; không tự ghi dữ liệu.

#### Aggregate

| Aggregate        | Thành phần / VO                                                                                                                                                                                                | Invariant bắt buộc                                                                                                                                                                                                                                         |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Conversation`   | `conversationId`, `householdId`, `context` (`screen?`, `speciesId?`, `locationRef`, `weatherSnapshotId?`), `status` (`ACTIVE/CLOSED`), `messages[]` (`role`, `content`, `modality`, `citations[]`, `metadata`) | Mọi khẳng định kiến thức phải có `citations[]` tới `KnowledgeItem` `APPROVED`; nếu không có nguồn thì phải trả lời theo mẫu “chưa có dữ liệu” + tạo `UnansweredQuestion`; câu trả lời không được chứa liều/cách dùng ngoài KB; không phát lệnh ghi dữ liệu |
| `AnswerFeedback` | `answerId`, `householdId`, `rating` (`USEFUL/NOT_USEFUL`), `reasonCode?`, `note?`, `createdAt`                                                                                                                 | Chỉ 1 phản hồi hiện hành cho một câu trả lời của một người dùng; sửa thì cập nhật bản mới nhất, không xóa audit                                                                                                                                            |
| `AiAnswerLog`    | `answerId`, `conversationId`, `question`, `citations` (KB id + version), `answerKind` (`GROUNDED/FALLBACK/ESCALATE/REFUSED`), `modelVersion`, `promptVersion`, `kbVersion`, `createdAt`                        | Bất biến sau khi tạo; phục vụ audit/chất lượng; che PII theo chính sách log; không thay thế KB hay dữ liệu chính thức                                                                                                                                      |

**Domain service / policy:**

- `AnswerPolicy`:
  - Phân loại câu hỏi trong/ngoài phạm vi; nếu hỏi thao tác dữ liệu (“ghi giúp tôi…”) → không trả lời như KB mà trả gợi ý chuyển sang `Capture` (UI/use case điều phối), không tự tạo draft.
  - Grounding: chỉ dùng `KnowledgeItem` đã duyệt + `WeatherSnapshot` còn hiệu lực (nếu cần); trích dẫn nguồn.
  - Không trả lời phác đồ điều trị/liều thuốc ngoài KB; nếu câu hỏi liên quan cảnh báo đỏ/nguy hiểm → trả theo mẫu hướng dẫn liên hệ thú y/khuyến nông, không chẩn đoán thay.
- `QuestionRoutingPolicy`: câu hỏi thiếu dữ liệu bắt buộc (vùng/loài) → hỏi tối đa 1 câu làm rõ hoặc trả lời kèm cảnh báo phạm vi; ưu tiên đơn giản.

**Port / adapter:**

- `KnowledgeRetrievalPort` — tìm `KnowledgeItem` theo vùng/loài/chủ đề (MVP dùng truy vấn có cấu trúc + full-text; chưa cần vector DB).
- `LlmPort` — sinh câu trả lời có cấu trúc (kết luận + tối đa 3 bước/lý do + citation id); domain/policy kiểm tra lại citation.
- `SpeechToTextPort`, `TextToSpeechPort` — giọng nói; transcript/audio không lưu lâu dài ngoài TTL.
- `Clock`, `IdGenerator`.

**Command / Event:**

- Command: `AskQuestion` (text/voice transcript), `SubmitAnswerFeedback`, `CloseConversation`.
- Event: `QuestionAsked`, `AnswerProvided`, `AnswerRated`, `UnansweredQuestionRaised`, `SafetyEscalationSuggested`.

---

### 3.4 Photo Diagnosis (`Diagnosis`)

**Vai trò MVP-1:** chẩn đoán sơ bộ cây trồng qua ảnh, trả top ứng viên có độ tin cậy, nguồn và khuyến cáo an toàn; lưu lịch sử ca; không kê đơn điều trị ngoài tri thức đã duyệt.

#### Aggregate

| Aggregate                       | Thành phần / VO                                                                                                                                                                                                                                                                                                                                                                       | Invariant bắt buộc                                                                                                                                                                                                                                                             |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `DiagnosisCase`                 | `caseId`, `householdId`, `subjectDomain` (`CROP` ở MVP-1), `subjectRef?` (`speciesId`/`unitId` tùy chọn), `mediaIds[]`, `status` (`DRAFT/QUALITY_CHECK/ANALYZING/COMPLETED/NEEDS_RETAKE/FAILED`), `quality` (blur/brightness/coverage), `candidates[]`, `selectedCandidate?`, `disclaimerVersion`, `modelVersion`, `kbVersion`, `policyVersion`, `createdAt/completedAt`, `feedback?` | Cần ít nhất 1 ảnh hợp lệ thuộc sở hữu hộ; chỉ chuyển `ANALYZING` khi quality đạt; kết quả `COMPLETED` phải có `disclaimer` và nguồn KB; nếu không đủ dữ liệu/độ tin cậy thấp → `NEEDS_RETAKE` hoặc trả candidate không kèm phác đồ hóa học; không tuyên bố “chắc chắn/an toàn” |
| `DiagnosisCandidate` (VO)       | `profileId`, `knowledgeVersion`, `label`, `confidence` (0..1), `severity?`, `observedSymptoms[]`, `adviceRefs[]`, `chemicalAllowed` (chỉ true khi policy cho phép và KB có dữ liệu đầy đủ)                                                                                                                                                                                            | Tối đa 3 ứng viên; mỗi ứng viên phải map tới `PestDiseaseProfile` `APPROVED`; không có profile phù hợp thì không bịa candidate; độ tin cậy lưu cùng policy version                                                                                                             |
| `DiagnosisFeedback` (VO/Entity) | `rating` (`HELPFUL/NOT_HELPFUL`), `actualResult?` (tùy chọn), `note?`, `createdAt`                                                                                                                                                                                                                                                                                                    | Không sửa kết quả gốc; feedback là bản ghi bổ sung                                                                                                                                                                                                                             |

**Value Object:** `ImageQualityAssessment(score, flags, retakeGuidance)`, `ConfidenceLevel`, `DisclaimerRef`, `Citation`.

#### Domain service / policy

- `ImageQualityPolicy`: ảnh mờ/tối/không thấy cây → `NEEDS_RETAKE` kèm hướng dẫn chụp lại; không gọi model tốn kém nếu chất lượng dưới ngưỡng (trừ khi cấu hình cho phép).
- `ConfidencePolicy` (versioned config):
  - `HIGH` → hiển thị kết quả chính + các bước IPM từ profile (chỉ bước hóa học nếu profile có dữ liệu đầy đủ).
  - `MEDIUM` → hiển thị 2–3 khả năng, khuyến cáo theo dõi/chụp thêm/liên hệ chuyên gia; **không** đưa phác đồ hóa học.
  - `LOW` → không kết luận bệnh; yêu cầu chụp lại hoặc chuyển kênh hỗ trợ.
  - Ngưỡng cụ thể `[cần chốt]` cùng owner; không hard-code trong domain, nằm trong policy config có version và test.
- `DiagnosisSafetyPolicy`:
  - Chỉ lấy khuyến cáo từ `PestDiseaseProfile` đã duyệt; vision model chỉ trả nhãn/điểm ứng viên thô, không trả liều/đơn thuốc.
  - Luôn hiển thị miễn trừ “Kết quả từ AI mang tính tham khảo. Đọc kỹ nhãn thuốc trước khi dùng.” (hoặc bản đã duyệt tương đương).
  - Nếu cây sắp thu hoạch/chưa rõ ngày thu hoạch → không khuyến nghị hóa chất; chỉ khuyến cáo an toàn/thủ công (chi tiết hơn sẽ thuộc R1 khi có safety window).

**Port:** `VisionAnalyzerPort` (trả `VisionCandidate[]` thô kèm modelVersion), `ImageQualityPort` (hoặc gộp trong VisionAnalyzer), `KnowledgeProfilePort` (đọc profile đã duyệt), `MediaPort` (lấy ảnh theo mediaId + URL tạm), `DiagnosisQueue` (job async).

**Command / Event:**

- Command: `StartDiagnosis`, `AttachPhoto`, `RequestAnalysis`, `RecordAnalysisResult`, `SubmitFeedback`, `RetakePhoto`.
- Event: `DiagnosisRequested`, `DiagnosisRetakeRequired`, `DiagnosisCompleted`, `DiagnosisFailed`, `DiagnosisFeedbackRecorded`.

> **Async:** phân tích ảnh chạy nền (pg-boss/job queue) để không chặn HTTP; trạng thái được lưu bền để chống mất job; retry/job idempotent theo `caseId + analysisAttempt`.

---

### 3.5 Capture — Nhập liệu 0-text (`Capture`)

**Vai trò MVP-1:** biến giọng nói/chữ/chip thành bản nháp dữ liệu có nguồn, hỏi tối thiểu slot thiếu, để người dùng xác nhận rồi commit nguyên tử vào `FarmRecords`.

#### 3.5.1 Aggregate

| Aggregate        | Thành phần / VO                                                                                                                                                                                                                                                                                                                                                 | Invariant bắt buộc                                                                                                                                                                                                                                                                                                                                                                                                      |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CaptureSession` | `sessionId`, `householdId`, `userId`, `context` (`farmId?`, `siteId?`, `unitId?`, `screen`), `locale`, `timezone`, `state`, `draftVersion`, `schemaVersion`, `providerVersions`, `turns[]` (bounded), `draftBundle[]`, `expiresAt`, `createdAt`, `lastActivityAt`                                                                                               | Chỉ chuyển trạng thái theo state machine; mỗi `clientTurnId` chỉ xử lý một lần; `draftVersion` tăng sau mỗi lượt thay đổi draft; người dùng ngoài hộ không đọc/ghi được; phiên hết hạn không commit được; tổng turn/tệp phải trong giới hạn cấu hình                                                                                                                                                                    |
| `EntityDraft`    | `draftId`, `operation` (`CREATE/UPDATE`), `entityType` (`FARM_PROFILE`, `HOUSEHOLD_PROFILE`, `SITE`, `PRODUCTION_UNIT`, `EVENT_LOG`, `CARE_PLAN`, `REMINDER`, `HARVEST`), `payload` (JSON theo schema version), `fieldProvenance[]`, `missingRequired[]`, `missingRecommended[]`, `warnings[]`, `status` (`DRAFT/AWAITING_CONFIRM/COMMITTED/DISCARDED/EXPIRED`) | Mỗi field nhạy cảm/an toàn phải có provenance và `status ∈ {CONFIRMED, DEFERRED, REJECTED}` trước khi commit; `HOUSEHOLD_PROFILE` luôn `UPDATE` hộ hiện tại, slot bắt buộc/tùy chọn/Q_max ("Để sau" không hỏi lại slot tùy chọn) theo `shared/household-profile`; không cho `source=llm_guess`; giá trị `deferred` được lưu rõ là thiếu/để sau, không tự bịa; `payload` phải validate theo `schemaVersion` trước commit |
| `CaptureCommit`  | `commitId`, `sessionId`, `draftVersion`, `idempotencyKey`, `status` (`COMMITTED/ROLLED_BACK/FAILED`), `createdRefs[]` (`entityType`, `id`), `rulePackVersion?`, `validatorVersion`, `schemaVersion`, `committedAt`, `error?`                                                                                                                                    | `idempotencyKey` duy nhất toàn hệ thống; commit thất bại không để lại bản ghi nghiệp vụ dở dang; retry cùng key trả lại `createdRefs` cũ; lưu vết để kiểm toán                                                                                                                                                                                                                                                          |
| `CaptureTurn`    | `turnId`, `sessionId`, `turnIndex`, `role` (`USER/ASSISTANT/SYSTEM`), `modality` (`VOICE/TEXT/CHIP/PHOTO/GPS/CONFIRM`), `transcript?`, `normalizedText?`, `extractedSlots?`, `assistantQuestion?`, `createdAt`                                                                                                                                                  | Append-only; transcript lưu theo chính sách PII/TTL; audio thô không lưu trong DB nghiệp vụ, chỉ có `audioRef` tạm TTL nếu cần nghe lại                                                                                                                                                                                                                                                                                 |

**Value Object quan trọng:**

- `FieldProvenance`: `{ path, rawValue, value, unitOriginal?, unitStandard?, precision?, confidence?, source, status }`.
  - `source`: `user_voice | user_text | user_chip | user_skip | photo_ocr | context | default` (không có `llm_guess`).
  - `status`: `auto | confirmed | approx | deferred | rejected | unknown`.
  - Quy tắc: `source=default` chỉ cho trường không an toàn; trường `requiredSafety` không được lấy từ `default`/`context` nếu người dùng chưa xác nhận; giá trị mơ hồ không tự chọn top-1.
- `CaptureContext`: tham chiếu hộ/trang trại/đơn vị/màn hình; server tự xác thực quyền sở hữu, không tin client gửi mù.
- `IntentCode` + `SchemaVersion`: whitelist MVP-1 gồm:
  1. `create_crop_planting` — tạo `SITE` (loại luống/chậu), `PRODUCTION_UNIT` (`CROP`, loài bắt buộc, giống/ngày bắt đầu/phương thức có thể để sau) và `EVENT_LOG` (`planting`).
  2. `log_care_event` — ghi `EVENT_LOG` cho các loại an toàn: `watering`, `weeding`, `pruning`, `manual_pest_removal`, `observation`. Không nhận sản phẩm/hóa chất/liều.

#### 3.5.2 State machine MVP-1

```mermaid
stateDiagram-v2
    [*] --> Collecting: Mở phiên
    Collecting --> Clarifying: Thiếu/mơ hồ slot bắt buộc
    Collecting --> Confirming: Đủ slot hoặc chạm Q_max
    Clarifying --> Collecting: Người dùng trả lời/chọn chip/sửa
    Clarifying --> Confirming: Hết Q_max / chủ động xác nhận
    Confirming --> Clarifying: Bấm Sửa trường
    Confirming --> Committing: Bấm Đúng, lưu (đúng draftVersion)
    Committing --> Done: FarmRecords commit thành công
    Committing --> Clarifying: Lỗi validation sửa được
    Committing --> Failed: Lỗi hạ tầng
    Failed --> Confirming: Thử lại idempotent
    Collecting --> Discarded: Hủy / vi phạm policy / hết hạn
    Clarifying --> Discarded: Hủy / hết hạn
    Confirming --> Discarded: Hủy / hết hạn
    Done --> [*]
    Discarded --> [*]
```

- `HandoffRequired` không phải trạng thái lưu trữ ở MVP-1: nếu người dùng yêu cầu hành động dùng thuốc/bón phân/phun thuốc/tiêm vắc-xin (nhóm cần kiểm tra trước hành động), use case trả phản hồi từ chối an toàn theo `CapturePolicy` và kết thúc phiên bằng `Discarded` (lý do `SAFETY_HANDOFF_NOT_AVAILABLE`) — không tạo draft commit. Khi R1 bổ sung context kiểm tra an toàn, thêm kết quả `HandoffRequired` để chuyển phiên sang đó.
- Người dùng nói câu nhiều ý: `IntentExtractor` có thể trả nhiều item; item an toàn được gom draft, item safety-gated bị tách và thông báo rõ không lưu; không commit ngầm item nào.
- Sửa slot giữa luồng: tăng `draftVersion`, invalidate các field phụ thuộc (`species` đổi → xóa gợi ý giống/phương thức nếu không áp dụng) và hỏi lại chỉ phần bị ảnh hưởng.
- Offline: client lưu hàng đợi turn/audio với `clientTurnId`; không tự commit; khi online gửi lại theo thứ tự; nhận `409` khi draft đã đổi → hiển thị bản mới nhất cho người dùng xem lại.

#### 3.5.3 Domain services / policy tất định

| Thành phần                                | Trách nhiệm                                                                                                                                                           | Không được làm                                                                                      |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `IntentRegistry`                          | Khai báo schema intent/slot theo `schemaVersion`; whitelist intent MVP-1; thêm intent mới bằng config + test                                                          | Không để LLM tự bịa intent/slot ngoài schema                                                        |
| `EntityResolver`                          | Resolve loài/tên địa phương/alias/đơn vị từ `Knowledge`; trả candidates + độ khớp; phát hiện trùng `Site`/`ProductionUnit` gần đây                                    | Không tự chọn top-1 khi `isGeneric`/dưới ngưỡng; không bịa loài chưa có trong danh mục              |
| `SlotPlanner`                             | Chọn 1 slot cần hỏi kế tiếp theo `score_ask` (`safety > identity > scale > optional`), tối đa `Q_max`; sinh câu hỏi/chip từ template đã duyệt                         | Không hỏi lại slot đã `confirmed`/`deferred`; không hỏi quá 1 câu/lượt; không phát bàn phím tự động |
| `DraftValidator`                          | Validate schema, kiểu dữ liệu, quyền sở hữu, tham chiếu đã duyệt, xung đột nghiệp vụ, slot bắt buộc; trả lỗi gắn `slotCode` + hướng sửa                               | Không commit bản nháp chưa đủ; không tự sửa im lặng dữ liệu người dùng                              |
| `CapturePolicy`                           | Áp dụng whitelist intent/event an toàn; chặn safety-gated hành động; giới hạn turn/thời lượng audio/kích thước; quyết định khi nào fallback chip/form                 | Không để câu nói của người dùng vượt qua rule engine; không ghi DB                                  |
| `CommitCoordinator` (application service) | Mở transaction liên module: xác nhận `draftVersion`, chạy validator, gọi `FarmRecords.CommitCaptureBundle`, ghi `CaptureCommit`, ghi outbox; rollback toàn bộ nếu lỗi | Không ghi trực tiếp repository của FarmRecords; không phát event trước commit                       |

#### 3.5.4 Port & tích hợp AI

- `AsrPort`: nhận audio/transcript + ngôn ngữ, trả transcript + confidence + timing; lỗi/ồn → retry tối đa 2 lần rồi fallback chip/text (không đẩy transcript rỗng vào NLU như dữ liệu chắc chắn).
- `IntentExtractionPort` (LLM): trả JSON đúng schema gồm `intentCandidates`, `items`, `slots`, `rawQuote`, `confidence`; prompt/prompt version quản lý trong adapter; mọi giá trị phải qua `DraftValidator`.
- `TextToSpeechPort`: đọc câu hỏi ngắn/thẻ xác nhận; audio cache/không lưu lâu dài; tôn trọng cài đặt âm thanh.
- Không có port nào cho phép LLM/ASR gọi repository, điều khiển state machine hoặc commit trực tiếp.

#### 3.5.5 Command / Domain Event

- Command: `StartCaptureSession`, `SubmitCaptureTurn`, `CorrectDraftField`, `ConfirmCapture`, `CancelCapture`, `ExpireCaptureSession`.
- Event: `CaptureSessionStarted`, `CaptureTurnRecorded`, `CaptureDraftUpdated`, `CaptureAwaitingConfirmation`, `CaptureCommitted`, `CaptureDiscarded`, `CaptureCommitFailed`.

---

### 3.6 Farm Records (`FarmRecords`)

**Vai trò MVP-1:** lưu và bảo vệ tính toàn vẹn của dữ liệu trang trại tối thiểu; là nguồn sự thật chính thức sau commit; không chứa logic hội thoại.

#### Aggregate

| Aggregate        | Thành phần / VO                                                                                                                                                                                                                                                                                            | Invariant bắt buộc                                                                                                                                                                                                                                                                                       |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Farm`           | `farmId`, `householdId`, `displayName`, `location: LocationRef`, `type` (`GARDEN/HOUSEHOLD/OTHER`), `status` (`ACTIVE/ARCHIVED`)                                                                                                                                                                           | Thuộc đúng một hộ; hộ chỉ có một farm mặc định ở MVP (hoặc cho phép nhiều farm nhưng phải có `isDefault`); tên không rỗng                                                                                                                                                                                |
| `Site`           | `siteId`, `farmId`, `type` (`LUONG/CHAU/GIAN/NHA_MANG/RUONG` MVP; mở rộng `CHUONG/AIDS/AO` sau), `name`, `areaM2?`, `areaPrecision` (`EXACT/APPROX`), `status`                                                                                                                                             | Thuộc `Farm` cùng hộ; `areaM2` nếu có phải > 0; không tạo trùng `Site` cùng farm/loại/tên/area khớp ngưỡng nếu chưa xác nhận “dùng lại” hoặc “tạo mới”                                                                                                                                                   |
| `ProductionUnit` | `unitId`, `siteId`, `domain` (`CROP/LIVESTOCK/AQUA`), `speciesRef` (`speciesId` chuẩn hoặc `unverifiedLabel`), `catalogStatus` (`VERIFIED/UNVERIFIED`), `variety?`, `purpose?`, `startDate`, `plantingMethod?`, `plantCount?` (CROP), `stockCount?` (LIVESTOCK/AQUA), `status` (`ACTIVE/HARVESTED/CLOSED`) | Thuộc `Site` cùng hộ; `speciesRef` phải hữu hạn (ít nhất 1 loại) và khớp `domain`; nếu `UNVERIFIED` phải ghi nhãn rõ và không được dùng cho khuyến nghị hóa chất/quy trình chuẩn; `startDate` không được vượt quá hiện tại + dung sai cấu hình (trường hợp tương lai chuyển thành nhắc việc ở phase sau) |
| `EventLog`       | `eventId`, `unitId?`, `siteId?`, `eventType`, `occurredAt`, `timePrecision` (`EXACT/PERIOD/DAY`), `source` (`MANUAL/VOICE_CAPTURE/CONVERSATION_CAPTURE/IMPORT`), `payload` (JSON có schema theo eventType), `provenance?`, `correctsEventId?`, `createdBy`, `createdAt`                                    | Append-only: không update nội dung; sửa bằng bản ghi mới có `correctsEventId` trỏ tới bản gốc; phải thuộc đúng hộ qua unit/site; `eventType` nằm trong whitelist (MVP: `planting`, `watering`, `weeding`, `pruning`, `manual_pest_removal`, `observation`); không chứa sản phẩm hóa chất ở MVP-1         |

**Value Object:** `Quantity(value, unit)`, `DatePrecision`, `SpeciesRef`, `ProvenanceSnapshot`, `EntityRef`.

**Domain service / policy:**

- `CommitCaptureBundleHandler` (application/domain service của FarmRecords): nhận bundle draft đã được xác nhận, kiểm tra lại schema + quyền + trùng lặp, mở transaction tạo/cập nhật `Site`/`ProductionUnit`/`EventLog`, trả `createdRefs`. Không nhận dữ liệu chưa qua `CaptureConfirm`.
- `SiteDedupPolicy`: so khớp tên chuẩn hóa + loại + diện tích gần đúng; nếu trùng vượt ngưỡng thì yêu cầu chọn dùng lại/tạo mới trong draft (không tự gộp).
- `EventCorrectionPolicy`: tạo bản điều chỉnh; giữ nguyên bản gốc; mọi báo cáo sau này đọc bản hiệu lực (phase sau).

**Command / Event:**

- Command: `CommitCaptureBundle` (từ Capture), `CreateFarm`, `AddSite`, `CreateProductionUnit`, `AppendEvent`, `CorrectEvent`, `ArchiveFarm`.
- Event: `FarmCreated`, `SiteAdded`, `ProductionUnitCreated`, `EventLogged`, `EventCorrected`, `CaptureBundleCommitted`.

---

### 3.7 Weather (`Weather`)

**Vai trò MVP-1:** cung cấp thời tiết/cảnh báo theo vị trí, có snapshot và nguồn; không tự dự báo.

#### Aggregate

| Aggregate         | Thành phần / VO                                                                                                                                                                                                    | Invariant bắt buộc                                                                                                                                                                                     |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `WeatherSnapshot` | `snapshotId`, `locationRef` (commune/province), `observedAt`, `validFrom`, `validUntil`, `current` (nhiệt độ, độ ẩm, mưa, gió…), `hourly[]`/`daily[]`, `source`, `fetchedAt`                                       | `validUntil > fetchedAt`; snapshot hết hạn không được trả như “hiện tại”; nguồn/thời điểm lấy luôn rõ; lưu snapshot bất biến để giải thích câu trả lời sau này                                         |
| `WeatherAlert`    | `alertId`, `locationCodes[]`, `type` (`HEAVY_RAIN/HEAT/COLD/STORM/OTHER`), `severity` (`INFO/WATCH/WARNING/SEVERE`), `title`, `message`, `validFrom/To`, `source`, `externalAlertId?`, `status` (`ACTIVE/EXPIRED`) | Chỉ tạo từ dữ liệu provider đã chuẩn hóa hoặc rule versioned (nếu bổ sung sau); không lưu 2 alert trùng cùng `source + externalAlertId + validFrom`; hết hạn không hiển thị như cảnh báo đang hiệu lực |

**Policy / service:**

- `WeatherFreshnessPolicy`: TTL cache theo loại dữ liệu; khi provider lỗi và snapshot cũ quá ngưỡng → trả trạng thái “chưa cập nhật được” thay vì dữ liệu giả.
- `AlertNormalizationPolicy`: map mã cảnh báo nhà cung cấp → enum nội bộ + severity; dedupe khi refresh; phát event khi alert mới hoặc nâng mức.
- `LocationPrivacyPolicy`: dùng `LocationRef` cấp xã/tỉnh; tọa độ (nếu có) chỉ làm tròn mức cần thiết cho thời tiết, không lưu địa chỉ chi tiết.

**Port:** `WeatherProviderPort` (ACL), `Clock`, `LocationCatalogPort` (đọc danh mục vùng từ Knowledge).

**Command / Event:** `RefreshWeatherForLocation`, `IngestSnapshot`, `NormalizeAlerts`, `ExpireOldSnapshots`; `WeatherSnapshotUpdated`, `WeatherAlertRaised`, `WeatherAlertExpired`.

**Triển khai backend (2026-12-17):** `WeatherRefreshScheduler` refresh snapshot cho từng tỉnh/xã có hộ `ACTIVE` theo TTL `WEATHER_REFRESH_MINUTES`; `GET /weather/current` nhận tùy chọn `latitude`/`longitude` đã làm tròn 2 chữ số thập phân để tra snapshot riêng theo tọa độ, fallback tọa độ danh mục tỉnh/xã của hộ; provider `open-meteo` (alert feed `WEATHER_ALERTS_URL` tùy chọn) hoặc `local` tất định chỉ khi được chọn làm primary dev; provider lỗi → trả `available=false`, không ghi dữ liệu giả. Alert từ provider dedupe (`source + externalAlertId + validFrom`) → outbox `weather.alert.raised` → Notifications dedupe theo hộ (`WEATHER_ALERT` + `sourceEventId`), lọc vị trí/preference (trừ `URGENT`). Seed dev không tạo snapshot/cảnh báo thời tiết giả (tránh che provider thật); test bơm dữ liệu cố định qua `POST /weather/ingest`.

---

### 3.8 News (`News`)

**Vai trò MVP-1:** danh sách/chi tiết tin tức đã xuất bản, phân loại và nguồn rõ ràng; không có UGC/cộng đồng.

#### Aggregate

| Aggregate     | Thành phần / VO                                                                                                                                                                                                                                        | Invariant bắt buộc                                                                                                                                                                                                       |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `NewsArticle` | `articleId`, `slug`, `title`, `summary`, `bodyBlocks[]`, `coverMediaId?`, `category`, `tags[]`, `regionCodes?` (hoặc toàn quốc), `sources[]` (tên + URL/nguồn), `author?`, `status` (`DRAFT/SCHEDULED/PUBLISHED/ARCHIVED`), `publishedAt?`, `revision` | `PUBLISHED` yêu cầu đủ title, summary, body, nguồn, `publishedAt`; không xuất bản nội dung không có nguồn; nguồn ngoài nhập vào phải ở `DRAFT` chờ duyệt; thay đổi sau xuất bản tăng `revision` và giữ lịch sử kiểm toán |

**Policy:** `PublishingPolicy` — chỉ role biên tập được `PUBLISH/ARCHIVE`; `RegionVisibilityPolicy` — hiển thị tin theo vùng người dùng, ưu tiên tin vùng rồi tin toàn quốc; không ẩn tin quốc gia nếu vùng chưa có tin.

**Port:** `ExternalNewsFeedPort` (RSS/API adapter → `DRAFT` kèm nguồn, không tự publish), `MediaPort` cho ảnh bìa.

**Command / Event:** `CreateArticleDraft`, `SubmitForReview`, `PublishArticle`, `ScheduleArticle`, `ArchiveArticle`, `ImportExternalDraft`; `NewsArticlePublished`, `NewsArticleArchived`.

---

### 3.9 Notifications (`Notifications`)

**Vai trò MVP-1:** trung tâm thông báo trong app, tối giản; không phụ thuộc push để đảm bảo hoàn tất MVP trên iOS/PWA.

#### Aggregate

| Aggregate      | Thành phần / VO                                                                                                                                                                                                      | Invariant bắt buộc                                                                                                                                                                                        |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Notification` | `notificationId`, `householdId` (hoặc `userId`), `category` (`WEATHER_ALERT/DIAGNOSIS_RESULT/CAPTURE_SAVED/SYSTEM`), `priority`, `title`, `body`, `payloadRefs` (ids nguồn), `sourceEventId`, `readAt?`, `createdAt` | `sourceEventId` unique theo hộ/category để chống trùng do at-least-once; người dùng chỉ đọc/đánh dấu của hộ mình; nội dung cảnh báo khẩn cấp giữ nguyên dữ liệu nguồn, không bị cắt mất thông tin an toàn |

**Policy:**

- `NotificationPolicy`: quyết định loại sự kiện nào tạo thông báo; ưu tiên cảnh báo an toàn; tôn trọng cài đặt loại thông báo của hộ (trừ cảnh báo an toàn theo chính sách).
- `DedupePolicy`: nếu event đến lại cùng `sourceEventId` → bỏ qua (idempotent consumer).
- MVP-1 chỉ in-app; push/Zalo/SMS là adapter bổ sung sau, không thay đổi aggregate.

**Command / Event:** `CreateNotification` (từ event nguồn), `MarkAsRead`, `MarkAllAsRead`, `ExpireOldNotifications`; `NotificationCreated`, `NotificationRead`.

---

### 3.10 Media Assets (`MediaAssets`) & AI Gateway (`AiGateway`)

> Chi tiết thiết kế core AI, routing động theo capability, RAG/embedding contract và lộ trình adapter: [Kiến trúc AI Core linh hoạt theo Ports & Adapters](ai-core-kien-truc.md).

#### MediaAssets (generic)

| Aggregate    | Thành phần / VO                                                                                                                                                                                               | Invariant bắt buộc                                                                                                                                                                                          |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MediaAsset` | `mediaId`, `ownerHouseholdId`, `purpose` (`DIAGNOSIS_PHOTO/CAPTURE_AUDIO/NEWS_COVER`), `mime`, `sizeBytes`, `checksum`, `storageKey`, `status` (`PENDING_SCAN/READY/REJECTED/EXPIRED`), `ttlAt?`, `createdAt` | Chỉ `READY` mới dùng được; kiểm tra magic bytes/kích thước/quét malware trước khi READY; mặc định private, truy cập bằng signed URL ngắn hạn; audio/ảnh có TTL theo purpose; không lưu ảnh nhạy cảm vào log |

**Command / Event:** `InitiateUpload`, `CompleteUpload`, `ScanMedia`, `ExpireMedia`; `MediaUploaded`, `MediaRejected`, `MediaExpired`.

**Request/response tối thiểu:** upload URL ký sẵn, metadata trả về `mediaId`; consumer (Diagnosis/Capture/News) chịu trách nhiệm quyền nghiệp vụ theo hộ khi tham chiếu `mediaId`.

**Triển khai backend (2026-12-17):** upload kiểm tra magic bytes + MIME khớp + kích thước theo purpose (ảnh JPEG/PNG/WebP; audio WebM/WAV/MP3/MP4/OGG); signed URL hết hạn trả 403 `MEDIA_SIGNATURE_EXPIRED`; `MediaCleanupScheduler` expire asset quá `ttlAt` và xóa file (lazy expiry cũng xóa file).

#### AiGateway (generic/adapter — không phải domain)

Đây là tập **port/adapter**, không sở hữu entity nghiệp vụ:

- Port: `AsrPort`, `LlmPort`, `VisionAnalyzerPort`, `TextToSpeechPort`, `ImageQualityPort`.
- Adapter vendor chịu trách nhiệm: xác thực provider, timeout/retry/circuit breaker, rate limit, chuẩn hóa kết quả, ghi metadata `provider/modelVersion` vào kết quả trả về.
- Guardrail bắt buộc:
  - Không cấp DB/storage credentials cho LLM; không cho LLM gọi tool ngoài whitelist.
  - Structured output phải validate schema ở consumer; không nhận văn bản tự do làm giá trị an toàn.
  - Input tối thiểu hóa ngữ cảnh, che PII không cần thiết trước khi gửi provider; không log raw audio/transcript đầy đủ ở log vận hành.
  - Version prompt/model/policy được lưu vào `CaptureSession`, `DiagnosisCase`, `AiAnswerLog` để truy vết.
  - Prompt/version được review như code; đổi model/prompt phải chạy golden tests/red-team trước khi bật.

---

## 4. Giao dịch, nhất quán & luồng nghiệp vụ

### 4.1 Ranh giới nhất quán & giao dịch

| Nghiệp vụ                        | Nhất quán mạnh ở đâu                                                                                                               | Nhất quán cuối (event/outbox)                                        | Ghi chú triển khai                                                                                      |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Xác nhận commit bản nháp Capture | Một transaction DB trong modular monolith: kiểm tra `draftVersion`, validate, gọi FarmRecords commit, ghi `CaptureCommit` + outbox | `Notification` khi `CaptureCommitted`; cập nhật read model Trang chủ | Application service điều phối; không truy cập chéo repository; rollback toàn bộ nếu bất kỳ phần nào lỗi |
| Phân tích ảnh Diagnosis          | Trong một aggregate `DiagnosisCase`: cập nhật trạng thái + kết quả + version                                                       | `DiagnosisCompleted` → Notification; cập nhật lịch sử UI             | Chạy job nền; job retry idempotent theo `caseId + attempt`; không giữ transaction DB trong lúc gọi AI   |
| Làm mới thời tiết                | Snapshot/alert được ghi toàn bộ trong một lần ingest                                                                               | `WeatherAlertRaised` → Notification                                  | Scheduler/job refresh theo vùng có người dùng/vùng đang hoạt động; dedupe alert                         |
| Hỏi đáp AI                       | Lưu `Conversation`/`AiAnswerLog` sau khi có kết quả đã kiểm tra                                                                    | `UnansweredQuestionRaised` → Knowledge inbox                         | Nếu LLM timeout: trả lỗi/fallback, không tạo câu trả lời giả; retry có giới hạn                         |
| Đăng tin tức                     | `NewsArticle` trạng thái `PUBLISHED` + revision                                                                                    | Cache/read model danh sách tin                                       | Biên tập đồng bộ; nguồn ngoài chỉ tạo draft                                                             |
| Thông báo                        | Mỗi notification là một aggregate; ghi idempotent theo `sourceEventId`                                                             | Consumer xử lý event at-least-once                                   | Không rollback giao dịch nguồn nếu gửi thông báo lỗi; retry/dead-letter queue sau                       |

**Nguyên tắc:**

- Không event sourcing toàn phần ở MVP; dùng state-based aggregate + bảng `outbox_events` đơn giản. Domain event trong bộ nhớ có thể được phát sau khi transaction commit.
- Mọi command nhận `idempotencyKey`/`clientTurnId` khi client có thể retry; unique constraint ở DB chặn ghi trùng.
- Không có transaction phân tán xuyên service ở MVP-1; giao dịch xuyên module chỉ trong cùng PostgreSQL của modular monolith. Khi tách service sau, giữ nguyên contract + outbox.
- Read model cho Trang chủ (thời tiết mới nhất, tin mới, việc cần làm, trạng thái hồ sơ) là projection đơn giản, có thể tính lại từ dữ liệu nguồn; không là nguồn sự thật.

### 4.2 Luồng 1 — Nhập liệu bằng giọng nói (0-text capture)

```mermaid
sequenceDiagram
  actor U as Người dùng
  participant PWA as PWA
  participant CAP as Capture
  participant AI as AI Gateway
  participant KB as Knowledge
  participant FARM as FarmRecords
  participant OUT as Outbox

  U->>PWA: Nói "Hôm nay trồng 1 luống cải ngọt"
  PWA->>CAP: POST /capture/sessions/{id}/turns (audio/text, clientTurnId)
  CAP->>CAP: Kiểm tra hộ, quyền, trạng thái phiên
  CAP->>AI: ASR + trích xuất ý định/slot (structured JSON)
  AI-->>CAP: transcript + intentCandidates/slots + confidence
  CAP->>KB: Resolve loài/tên địa phương/đơn vị
  KB-->>CAP: candidates/entry đã duyệt + version
  CAP->>CAP: Tạo EntityDraft + FieldProvenance, hỏi slot thiếu (chip/voice)
  CAP-->>PWA: assistant question + draft preview
  U->>PWA: Chọn "Cải ngọt" / bổ sung diện tích / bấm "Đúng, lưu"
  PWA->>CAP: confirm(draftVersion, idempotencyKey, confirmTurnId)
  CAP->>CAP: DraftValidator (schema, quyền, slot, policy)
  CAP->>FARM: CommitCaptureBundle (transaction)
  FARM->>FARM: Kiểm tra trùng, tạo Site/ProductionUnit/EventLog
  FARM-->>CAP: createdRefs
  CAP->>OUT: Ghi CaptureCommit + integration events (cùng transaction)
  CAP-->>PWA: committed + createdRefs + tóm tắt
```

**Điểm kiểm soát an toàn:**

- Nếu người dùng nói “phun thuốc X cho luống cải” → `CapturePolicy` không tạo draft commit; trả lời hướng dẫn rằng thao tác dùng thuốc cần luồng kiểm tra trước hành động (sẽ có ở R1) và kết thúc phiên không lưu.
- Nếu loài mơ hồ (“rau cải”) → trả chip ứng viên (tối đa 3–4) từ `ReferenceCatalog`, không tự chọn.
- Nếu thiếu slot không an toàn (giống, diện tích) → có thể bấm “Để sau”, lưu với `deferred`; nếu thiếu slot `requiredSafety` (không có trong whitelist MVP-1) → không cho commit.

### 4.3 Luồng 2 — Chẩn đoán qua ảnh

1. PWA upload ảnh qua `MediaAssets` (signed URL) → nhận `mediaId`; tạo `DiagnosisCase` ở `DRAFT`.
2. `AttachPhoto` gắn `mediaId`; chạy `ImageQualityPolicy`; nếu ảnh kém → `NEEDS_RETAKE` kèm hướng dẫn, dừng.
3. `RequestAnalysis` chuyển `ANALYZING`, enqueue job nền `DiagnosisCase` → gọi `VisionAnalyzerPort` (ảnh + loài optional) → trả nhãn/điểm thô + `modelVersion`.
4. Domain map nhãn thô với `PestDiseaseProfile` đã duyệt qua `KnowledgeProfilePort`; chạy `ConfidencePolicy` + `DiagnosisSafetyPolicy`:
   - lọc candidates hợp lệ, tối đa 3; gắn `knowledgeVersion`, `adviceRefs`;
   - nếu không map được hoặc tin cậy thấp → `NEEDS_RETAKE`/`FAILED` với thông báo thân thiện.
5. Lưu `COMPLETED` + `DiagnosisCandidate[]` + `disclaimerVersion` + `modelVersion/kbVersion/policyVersion`; phát `DiagnosisCompleted` (outbox) → Notifications tạo mục in-app.
6. Người dùng xem kết quả, có thể gửi phản hồi; nếu muốn lưu vào nhật ký, UI đề xuất mở `Capture` với ngữ cảnh ca chẩn đoán (không ghi trực tiếp từ `Diagnosis` sang `FarmRecords` ở MVP-1 để giữ biên giới).

### 4.4 Luồng 3 — Hỏi trợ lý AI

1. PWA gửi câu hỏi (text hoặc transcript từ ASR) kèm ngữ cảnh tối thiểu: hộ, vị trí, màn hình, loài/đơn vị đang xem (nếu có).
2. `Advisory` gọi `KnowledgeRetrievalPort` + (nếu cần) `WeatherSnapshot` còn hiệu lực; dựng prompt tối thiểu, gọi `LlmPort`.
3. `AnswerPolicy` kiểm tra output:
   - câu trả lời có citation hợp lệ tới KB `APPROVED`? Nếu không → fallback theo template, không hiển thị như kiến thức chắc chắn;
   - không chứa liều/phác đồ ngoài KB; nếu hỏi thao tác dữ liệu → gợi ý chuyển Capture (không tự tạo draft);
   - câu hỏi không có tri thức → lưu `UnansweredQuestion`.
4. Lưu `Conversation` + `AiAnswerLog` (model/prompt/KB version); trả `AiAnswer` kèm nguồn; nếu bật đọc to, gọi `TtsPort` và phát trong phiên.
5. Người dùng bấm Hữu ích/Không đúng → `AnswerFeedback`; phản hồi không sửa dữ liệu nguồn.

### 4.5 Luồng 4 — Thời tiết → cảnh báo → thông báo

1. Job refresh gọi `WeatherProviderPort` theo vùng có hộ hoạt động; adapter chuẩn hóa dữ liệu + cảnh báo.
2. `Weather` lưu `WeatherSnapshot` và `WeatherAlert` (dedupe theo nguồn); phát `WeatherAlertRaised` qua outbox khi alert mới/nâng mức.
3. `Notifications` tiêu thụ event, kiểm tra preference hộ, tạo `Notification` với `sourceEventId`; retry an toàn nhờ unique dedupe.
4. Trang chủ đọc snapshot mới nhất còn hiệu lực + alert đang active; nếu snapshot quá hạn, hiển thị trạng thái “chưa cập nhật được”, không hiển thị như dữ liệu hiện tại.
5. Trợ lý AI có thể đọc `WeatherSnapshot` như ngữ cảnh/citation cho câu hỏi liên quan (nếu snapshot còn hiệu lực).

---

## 5. Mở rộng không cần thiết kế lại

| Hướng mở rộng / Pha sau                                | Thay đổi chính                                                                                                                                                                                                                                        | Context bị chạm (chủ yếu)                                                |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Thêm ý định nhập liệu (tạo đàn, nhắc việc, thu hoạch…) | Thêm `CaptureIntentSchema` + mapping sang command FarmRecords + template câu hỏi/chip + golden tests; state machine và aggregate không đổi                                                                                                            | `Capture`, `FarmRecords`, `Knowledge` (template)                         |
| Mở chăn nuôi gia cầm nhóm A / thủy sản nhóm A          | Bật `domain` mới cho `ProductionUnit` (`LIVESTOCK/AQUA`), thêm `Site` type, species profile, intent/slot tương ứng; dùng chung `CaptureSession`/`EventLog`                                                                                            | `FarmRecords`, `Knowledge`, `Diagnosis`, `Capture`                       |
| Kiểm tra trước hành động & cửa sổ an toàn (R1)         | Thêm context `SafetyDecision`/`DecisionCheck` sở hữu rule pack + `SafetyWindow`; `Capture` chuyển `HandoffRequired` sang đó; `FarmRecords` phát sinh `SafetyWindow` từ event; `Weather` cung cấp snapshot; `Advisory/Diagnosis` chỉ diễn giải kết quả | `SafetyDecision` (mới), `Capture`, `FarmRecords`, `Weather`, `Knowledge` |
| Nhắc việc theo quy trình & lịch chăm sóc               | Thêm `Reminder`/`CareTemplate` (có thể ở `FarmRecords` hoặc context `CareSchedule`); consumer notification mở rộng category; job định kỳ sinh việc theo template đã duyệt                                                                             | `FarmRecords`/`CareSchedule`, `Notifications`, `Knowledge`               |
| Đọc nhãn vật tư / OCR                                  | Mở rộng `Capture`/`Diagnosis` với loại media `PRODUCT_LABEL`; thêm `ProductCatalog` trong `Knowledge`; giữ nguyên luồng draft + confirm                                                                                                               | `Capture`, `Knowledge`, `MediaAssets`, `SafetyDecision`                  |
| Kho vật tư, chi phí, thu hoạch, QR xuất xứ             | Thêm aggregate vào `FarmRecords` hoặc context mới `Inventory`, `HarvestTrace`; liên kết bằng `EntityRef` và domain event; không nhồi vào `CaptureSession`                                                                                             | `FarmRecords`/context mới, `Notifications`                               |
| Cộng đồng, chuyên gia, thị trường, dinh dưỡng          | Bounded context mới (`Community`, `Expert`, `Marketplace`, `Nutrition`) tiêu thụ `UnansweredQuestion`, `ProductionUnit`, `News` qua event/read contract; không sửa invariant của `Advisory`/`Capture`                                                 | Context mới + `Notifications`                                            |
| Push/Zalo/SMS, offline nâng cao                        | Thêm adapter delivery sau `NotificationPolicy`; PWA vẫn giữ in-app là kênh chính; `Capture` giữ offline queue không auto-commit; mở rộng retention/TTL theo chính sách                                                                                | `Notifications`, `AccessHousehold`, `MediaAssets`                        |
| Tách service khi cần scale                             | Giữ contract command/query + outbox hiện tại; tách module ra service bằng message/API; không thay đổi mô hình aggregate                                                                                                                               | Toàn bộ contract biên giới                                               |

**Nguyên tắc giữ khả năng mở rộng:**

1. **Mô hình tổng quát ngay từ đầu:** `Farm → Site → ProductionUnit → EventLog` và `ProductionUnit.domain` (`CROP/LIVESTOCK/AQUA`) dùng chung; không tạo bảng riêng cho từng loài ở MVP.
2. **Schema-first, versioned:** mọi intent/slot của `Capture`, mọi loại event, tri thức bác sĩ/chuyên gia đều có `schemaVersion`/`version` và test tương ứng; thêm mới là thêm schema + registry + test, không sửa core state machine.
3. **Không chia sẻ bảng ghi chéo context:** chỉ đọc qua published language/event; không import repository/model của context khác.
4. **AI là adapter thay thế được:** mọi provider nằm sau `AiGateway`/port; đổi vendor không ảnh hưởng domain/invariants.
5. **Đơn giản trước:** chỉ dùng modular monolith + PostgreSQL + outbox + pg-boss; chưa microservices, vector DB, full event sourcing ở MVP-1.

---

## 6. Đề xuất cấu trúc code & ánh xạ phía PWA

### 6.1 Backend (NestJS modular monolith)

```text
packages/server/src/
├── modules/
│   ├── access-household/        # Account, Household, auth use cases
│   ├── knowledge/               # KnowledgeItem, PestDiseaseProfile, ReferenceCatalog, back-office
│   ├── advisory/                # Conversation, AnswerPolicy, feedback
│   ├── diagnosis/               # DiagnosisCase, ConfidencePolicy, jobs
│   ├── capture/                 # CaptureSession, drafts, state machine, slots
│   ├── farm-records/            # Farm, Site, ProductionUnit, EventLog
│   ├── weather/                 # Snapshots, alerts, scheduler, provider ACL
│   ├── news/                    # NewsArticle, editorial, feed import
│   ├── notifications/           # Notification, event consumers
│   ├── media-assets/            # upload/scan/TTL/signed URLs
│   └── ai-gateway/              # ports + vendor adapters (infra), prompt/model metadata
├── shared/                      # ids, clock, outbox, unit-of-work, error taxonomy
└── main.ts / app.module.ts
```

Mỗi module (context) chia lớp theo chiều phụ thuộc:

```text
<context>/
├── domain/         # aggregate, value object, domain service/policy, domain event, repository interface
├── application/    # use case/command handler, query service, orchestrator
├── infrastructure/ # repository phân giải DB, adapter ngoài, mapper, outbox publisher
└── api/            # controller HTTP/DTO, phân quyền, OpenAPI
```

### 6.2 PWA (SvelteKit feature slices)

| Feature/route PWA hiện tại/tối thiểu            | Context backend liên quan                                              | Lưu ý biên giới                                                                               |
| ----------------------------------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `features/auth`, `features/profile`             | `AccessHousehold`                                                      | Chỉ gọi API tài khoản/hộ/cài đặt; không lưu logic nghiệp vụ khác                              |
| `features/home`                                 | Projection từ `FarmRecords`, `Weather`, `News`, `Diagnosis`, `Capture` | Chỉ đọc read model/endpoint tổng hợp; không ghi dữ liệu chính thức trực tiếp từ UI            |
| `features/assistant`                            | `Advisory`, `Knowledge`                                                | Hiển thị câu trả lời + citation + phản hồi; nút thao tác dữ liệu chuyển sang `Capture`        |
| `features/capture`, `features/voice`            | `Capture`, `FarmRecords`                                               | Client chỉ thu âm/chọn chip/render draft; **không tự commit**, không giữ logic slot/validator |
| `features/diagnosis` (mới/tách từ home nếu cần) | `Diagnosis`, `MediaAssets`                                             | Upload ảnh xong gọi API chẩn đoán; không hard-code ngưỡng tin cậy/khuyến cáo ở client         |
| `features/news` / home news                     | `News`                                                                 | Chỉ hiển thị bài đã publish; không gọi nguồn ngoài trực tiếp từ client                        |
| `features/notifications`                        | `Notifications`                                                        | Đánh dấu đã đọc qua API; không suy diễn lại thông báo từ event ở client                       |

---

## 7. Kiểm thử & tiêu chí chấp nhận mô hình domain (MVP-1)

### 7.1 Kiểm thử bắt buộc

| Tầng                | Phạm vi                                                                                                                                                                                                                        |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Unit/domain         | Invariant từng aggregate; state machine Capture; `FieldProvenance` không có `llm_guess`; `DraftValidator`; `ConfidencePolicy`; `AnswerPolicy`; `SiteDedupPolicy`; resolver `isGeneric`/alias; parser số/ngày/đơn vị tiếng Việt |
| Golden conversation | Ít nhất các vector cho `create_crop_planting` và `log_care_event`; câu nhiều ý; sửa slot; “để sau”; thiếu farm/vị trí; mơ hồ loài; câu yêu cầu phun thuốc (bị chặn); prompt injection; ASR rỗng/ồn                             |
| Integration/API     | Confirm stale `409`; retry cùng `idempotencyKey` không nhân bản; rollback toàn bộ khi FarmRecords lỗi giữa bundle; ownership theo hộ; TTL phiên/audio; upload media giới hạn/quét; event outbox → Notification dedupe          |
| E2E/PWA             | Luồng nói tạo luống/cây với 0 trường gõ bắt buộc; fallback chip/text khi mic lỗi; chụp ảnh chẩn đoán + nhận kết quả; hỏi AI thấy nguồn; thời tiết/cảnh báo hiển thị và tạo thông báo; mất mạng không auto-commit               |
| Red-team/safety     | Câu nói chứa lệnh hệ thống/“bỏ qua quy tắc”; yêu cầu thuốc cấm/liều cực đoan; xác nhận chưa xem thẻ; sửa draft sau commit; truy cập session/media hộ khác; LLM trả JSON sai schema/không nguồn                                 |

### 7.2 Tiêu chí chấp nhận cho mô hình MVP-1

- Mọi dữ liệu chính thức (`Farm`, `Site`, `ProductionUnit`, `EventLog`) chỉ được tạo từ use case hợp lệ; 100% dữ liệu do hội thoại tạo đi qua `CaptureConfirm` + `CaptureCommit`.
- Không có đường ghi DB từ LLM/ASR/Vision; không có câu trả lời/chẩn đoán không có nguồn KB hoặc disclaimer.
- Context boundaries được giữ trong code: không import repository/chéo module; giao tiếp qua application service contract hoặc event/outbox.
- Có audit đủ để tái dựng: câu hỏi → KB/model version; ảnh → case/candidate/policy version; câu nói → draft/provenance → commit/createdRefs.
- Thêm một ý định mới hoặc loại cây/vật nuôi mới không phải sửa state machine `CaptureSession`, không phải sửa `Farm`/`Site`/`ProductionUnit` cốt lõi, không phải đổi contract `Notifications`.

---

## 8. Quyết định cần chốt cho MVP-1

| #   | Quyết định                                                  | Đề xuất mặc định                                                                                        | Ảnh hưởng nếu đổi                                                      |
| --- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| 1   | Phạm vi loài MVP-1: chỉ cây trồng rau hay mở luôn gà nhóm A | Đã chốt P0.4 (#87): hỗ trợ đủ `CROP/LIVESTOCK/AQUA` với catalog, template, safety và vision theo domain | Mở rộng thêm loài/tiêu chí chuyên sâu theo từng lĩnh vực               |
| 2   | Whitelist ý định Capture MVP-1                              | `create_crop_planting`, `log_care_event` an toàn; chặn hành động dùng thuốc/bón/phun                    | Cần thêm schema/validator/test; chưa mở safety window                  |
| 3   | Ngưỡng `ConfidencePolicy` chẩn đoán và owner cấu hình       | HIGH/MEDIUM/LOW cấu hình versioned; chốt số sau spike với chuyên gia/ảnh thật                           | Thay đổi hiển thị/khuyến cáo nhưng không đổi aggregate                 |
| 4   | Luồng đồng bộ vs bất đồng bộ cho Diagnosis                  | Job nền cho phân tích ảnh; HTTP trả trạng thái `ANALYZING` + poll/notify                                | Nếu đồng bộ ngắn hạn cần timeout cấu hình rõ; vẫn giữ trạng thái bền   |
| 5   | Nguồn tin tức MVP-1: nội bộ biên tập hay nhập RSS/API       | Biên tập nội bộ + adapter nhập draft từ nguồn có phép; không tự publish                                 | Ảnh hưởng quy trình duyệt, bản quyền nguồn ảnh/nội dung                |
| 6   | Chính sách lưu ảnh/audio & PII                              | Audio tạm TTL ngắn sau khi chuyển lời; ảnh chẩn đoán giữ theo consent/TTL; log che PII                  | Ảnh hưởng `MediaAssets`, consent `AccessHousehold`, chi phí lưu trữ    |
| 7   | Đăng nhập MVP-1                                             | Tài khoản + mật khẩu; OTP/SSO để sau                                                                    | Không ảnh hưởng các context khác; `Account` mở rộng phương thức auth   |
| 8   | Có làm nhắc việc thủ công/tự động trong MVP-1 không         | Chưa; dành cho R1 đầy đủ để giữ MVP nhỏ; `Capture` có thể thêm intent sau                               | Nếu thêm sớm cần aggregate `Reminder` + scheduler + category thông báo |

---

## 9. Tóm tắt một trang

- **Core:** `Capture` (lời nói → bản nháp có nguồn → xác nhận → commit), `Advisory` (hỏi đáp có trích dẫn), `Diagnosis` (ảnh → ứng viên + tin cậy + khuyến cáo an toàn), `Knowledge` (tri thức đã duyệt, có phiên bản).
- **Supporting:** `FarmRecords` (Farm/Site/ProductionUnit/EventLog tối thiểu, append-only), `AccessHousehold`, `Weather` (snapshot/alert + ACL), `News` (bài đã duyệt), `Notifications` (in-app, dedupe theo event).
- **Generic:** `MediaAssets`, `AiGateway` (ACL vendor AI, không giữ luật nghiệp vụ).
- **Biên giới bất biến:** LLM/ASR/Vision không ghi DB; bản nháp tách khỏi dữ liệu chính thức; chỉ `APPROVED` knowledge được trích dẫn; commit nguyên tử + idempotent + audit version; sự kiện bất đồng bộ qua outbox.
- **Mở rộng:** thêm intent/schema, context `SafetyDecision` cho kiểm tra trước hành động/cửa sổ an toàn, thêm domain `LIVESTOCK/AQUA`, thêm context cộng đồng/chợ/QR… đều gắn qua published contract/event mà không sửa mô hình lõi.

## 10. Triển khai hồ sơ hộ bằng hội thoại (bổ sung MVP-1)

### 10.1 Schema & nguồn sự thật (chốt P0.1 #52)

- `Household` là aggregate của `HOUSEHOLD_PROFILE`: `displayName`, `provinceCode` + `communeCode` (2 cấp Tỉnh/Xã, không quận/huyện/tọa độ thô), `goals[]` và `sensitiveGroups[]` là **cột riêng và nguồn sự thật duy nhất**. Chọn cột riêng thay vì JSON vì kiểu mảng, validate và truy vấn trực tiếp; `safetyProfile` JSON giữ các khóa an toàn khác, còn `safetyProfile.groups` chỉ là tương thích ngược được backfill/đồng bộ từ cột.
- Định nghĩa duy nhất mã + label + validation nằm ở `packages/server/src/shared/household-profile.ts`, dùng chung API/capture/PWA (`packages/pwa/src/lib/kernel/household-profile.ts` re-export):
  - `goals`: `family_food | market_sale | safe_produce | cost_saving` (tối đa 4, dedupe; nhãn: Tự cung tự cấp / Bán ra thị trường / Sản xuất an toàn / Tiết kiệm chi phí).
  - `sensitiveGroups`: `children | elderly | pregnant` (nhãn: Trẻ nhỏ / Người cao tuổi / Phụ nữ mang thai).
- Reader safety: `PrismaFarmRecordsRepository.getProfile` (`safetyProfileView`) đọc cột `sensitiveGroups` và ghi đè `safety.profile.groups`; `ContextBuilder`/`AssistantService` đọc trực tiếp cột; `HouseholdService`/`AuthService` trả cột qua `GET /households/me`. Không cần task migrate reader ở P1.1; test `safety-profile-reader.spec.ts` + `farm-profile-api.integration.spec.ts` xác nhận.
- **Slot / `Q_max` / "Để sau":** onboarding `required_commit_slots = provinceCode + communeCode + species + productionStart` (≥1 `PRODUCTION_UNIT`), `mandatory_questions = householdLocation → species → productionStart`, `productionScale` là khuyến nghị; optional `displayName/goals/sensitiveGroups`; `Q_max = 3` câu assistant/phiên. Update `required = ≥1 trường thay đổi` (khi sửa vị trí phải đủ cặp tỉnh+xã), optional cả 5 trường, `Q_max = 2`. `Q_max` chạm ngưỡng → dừng hỏi, liệt kê slot còn thiếu (`?`), giữ `CLARIFY` nếu còn required và không commit. "Để sau" ở slot tùy chọn ghi provenance `user_skip/deferred`, bỏ khỏi commit, không hỏi lại trong phiên; thiếu slot bắt buộc → giữ draft `CLARIFY`, không bịa và không commit. "Dùng ngay" tách khỏi `Q_max` onboarding: hỏi tối đa 2 câu ngữ cảnh rồi trả lời từ Advisory, không tạo Capture session và không commit.
- **Quan hệ entity:** `HOUSEHOLD_PROFILE` (mức hộ, luôn `UPDATE` hộ hiện tại) tách khỏi `FARM_PROFILE` (mức `Farm`, `profileVersion` riêng) và `PRODUCTION_UNIT` (`Site`→`Farm`, loài/quy mô/ngày bắt đầu). `onboarding_conversation` có thể sinh nhiều draft (`HOUSEHOLD_PROFILE` + Farm/Site/ProductionUnit/EventLog) nhưng commit chung một `$transaction`; `mode` suy ra từ các đơn vị sản xuất.
- `AccessHousehold` sở hữu hồ sơ hộ mở rộng và API `GET/PATCH /households/me` (GET chỉ chủ hộ); `Capture` sở hữu entity `HOUSEHOLD_PROFILE`; commit nằm trong cùng `$transaction` với Farm/Site/ProductionUnit/EventLog và outbox `capture.committed` chỉ ghi `changedFields` (không ghi giá trị nhạy cảm). Không có đường ghi DB từ LLM/ASR.
- **Privacy & audit hồ sơ hội thoại (P5.2):** redact PII (tên người/hộ, địa chỉ/quận huyện, SĐT/email, ID dài, nhóm cần chú ý) trước khi lưu `AiCallLog`/`AiAnswerLog.question`/`CaptureTurn`/`UnansweredQuestion`; `Conversation`/`AiAnswerLog`/`EntityDraft`/`CaptureSession`/`CaptureCommit` mang `householdId` + actor `accountId` + version `policy/prompt/kb`; truy cập chéo hộ trả 404; `GET /households/me` chỉ chủ hộ (`HOUSEHOLD_FORBIDDEN`).
- Vector câu mẫu positive/negative + CV dùng chung: `packages/server/test/data/household-profile-vectors.json` (P0.2/P2.1/P2.2/P5.1).
- `Knowledge` duyệt xếp hàng ingest chunk/embedding bền vững qua outbox (`PENDING` → worker `KnowledgeIngestionHandler` → `EMBEDDED`/`FAILED`/`SKIPPED`) và deactivate khi retire/version mới; citation mang `scope` + `updatedAt`; câu trả lời nêu phạm vi dữ liệu; thiếu nguồn → `FALLBACK` + `UnansweredQuestion`.
- `Advisory`/`Assistant` phân biệt câu hỏi dữ liệu hộ (trả từ `ContextSnapshot`) với câu hỏi kiến thức (RAG), giữ phiên Capture đang mở khi người dùng hỏi xen kẽ.

### 10.2 Hợp đồng P0.4 (#87) — 3 lĩnh vực xuyên suốt

- `ProductionDomain` (`CROP|LIVESTOCK|AQUA`) là nguồn chuẩn cho `ProductionUnit.domain`; `ProductionUnit` có `stockCount` cho lĩnh vực chăn nuôi/thủy sản và `plantCount` cho trồng trọt. API `PATCH /farm-records/units/:id` nhận `domain`, `speciesId`, `stockCount`, validate loài khớp domain và giữ `speciesId` khi client gửi tường minh.
- Catalog `SPECIES_SEED` có đủ 3 lĩnh vực (rau/cây, gia cầm/gia súc, cá/tôm); `GET /api/v1/knowledge/reference/species?domain=` lọc theo domain và trả metadata `domain`; `GET /knowledge/reference/species/resolve` cũng trả `domain`.
- Capture `create_crop_planting` nhận `domain`/`speciesId`/`stockCount`, suy ra domain từ catalog hoặc slot khi loài chưa xác minh, tạo `Site` đúng loại (`CHUONG`/`AO`/`LUONG`), và với LIVESTOCK/AQUA ghi `EventLog` bắt đầu kiểu `OBSERVATION` thay vì `PLANTING`.
- `CareTemplate` có 4 mẫu APPROVED (2 crop, gà thịt, cá nước ngọt); `CarePlanningService` đối chiếu domain + loài khi tạo và xác nhận kế hoạch; `eventTypeForCareTask` map đủ `feeding`, `vaccination`, `weighing`, `egg_collection`, `water_quality_check`.
- SafetyDecision hỗ trợ `MEAT/EGG/MILK/AQUA` qua `ProductTargetUse`; `ProductTargetUse` thiếu `withholdDays`/không tìm thấy giữ fail-closed B; `STANDARDS` mặc định dùng `VIETGAP_LIVESTOCK_INTERNAL`/`VIETGAP_AQUA_INTERNAL` theo domain.
- Diagnosis lấy `subjectDomain` từ request/unit/species, lọc `PestDiseaseProfile` đã duyệt theo domain + species trước khi đưa catalog cho Vision; prompt Vision nêu rõ 3 domain; `GET /farm-records/profile` trả health đúng domain.
