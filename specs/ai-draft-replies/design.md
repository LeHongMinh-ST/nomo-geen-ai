# Design Document

## Overview

**Purpose**: Người dùng trả lời câu trợ lý hỏi và sửa bản nháp bằng lời nói tự nhiên.
**Users**: Nông hộ dùng giọng nói hoặc gõ chữ trong màn Trợ lý.
**Impact**: Câu nói khi có bản nháp đang mở chuyển từ luật sang LLM. Luật ở lại làm đường dự phòng. API và giao diện không đổi.

### Goals

- Ít nhất 95% câu trong bộ đo cho ra đúng bản nháp.
- Không câu nào làm LLM tự viết được số, ngày hoặc tên thuốc vào hồ sơ.
- Mất LLM thì trợ lý vẫn nhận được các câu mà luật nhận được hôm nay.

### Non-Goals

- So khớp danh mục có dấu trước (bước 2) và gỡ luật đoán ý (bước 3).
- Đổi giao diện, STT, model hoặc luồng `/capture/sessions/{id}/turns` mà PWA gọi trực tiếp.
- Hỏi đáp nhiều bước do LLM tự điều khiển.
- Đổi ngày hoặc mẫu của kế hoạch chăm sóc bằng câu sửa: `buildCaptureDraft` lấy ngày từ nơi trồng, không từ câu nói.
- Nới bước chặn kê đơn.

## Architecture

### Existing Architecture Analysis

- `sendMessage` gọi bước lập kế hoạch một lần; LLM trả danh sách công cụ, server kiểm rồi chạy.
- `CaptureService.submitTurn` giữ bản nháp và câu hỏi tiếp theo.
- Các bộ đọc nhỏ nằm ở `capture-support.ts`, `planned-crop.ts`, `shared/text/slot-extraction.ts`, `shared/text/edit-command.ts` và `shared/text/unit-match.ts`.

### Architecture Pattern & Boundary Map

```mermaid
flowchart TD
  U["Câu của người dùng<br/>đang có bản nháp mở"] --> S{"Chặn kê đơn, thuốc cho người,<br/>vượt quyền"}
  S -->|chặn| R["Câu từ chối"]
  S --> Q{"Cả câu là lệnh,<br/>nút bấm hoặc nhãn?"}
  Q -->|có| F["Xử lý ngay, không gọi LLM"]
  Q -->|không| P["LLM lập kế hoạch<br/>17 công cụ"]
  P -->|lỗi, quá giờ, hết lượt| L["Đường dự phòng: luật hiện nay"]
  P --> V["Kiểm đoạn chữ:<br/>có trong câu, không bị phủ định,<br/>không cắt giữa số"]
  V --> A["Bỏ việc sai, đặt từng ô<br/>trên bản sao"]
  A --> N["Thêm việc mới"]
  N --> X["Trả lời câu hỏi kèm theo"]
  X --> D["Đọc lại bản nháp<br/>hoặc hỏi lại đúng ô"]
  L --> D
  F --> D
  D --> C["Người dùng xác nhận<br/>rồi mới lưu"]
```

### Technology Stack

| Layer   | Choice / Version                     | Role in Feature                                     | Notes               |
| ------- | ------------------------------------ | --------------------------------------------------- | ------------------- |
| Backend | NestJS, zod                          | Khai báo và kiểm công cụ                            | Không thêm thư viện |
| AI      | Route `assistant.plan` đang cấu hình | Đọc câu, trả thay đổi                               | Không đổi model     |
| Data    | Không đổi                            | Lựa chọn và ô đang hỏi đọc từ lượt capture gần nhất | Không có migration  |

## Canonical Contracts & Invariants

| Contract Area    | Canonical Decision                                                                                                                                                                                                | Applies To              | Must Stay Consistent In |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- | ----------------------- |
| Công cụ          | Tên `update_draft`, loại `PROPOSE`, `needs: 'DRAFT'`, luôn gửi trong danh sách 17 công cụ kể cả khi không có bản nháp                                                                                             | Lập kế hoạch            | R1-01, R3-02, R7-01     |
| Bản nháp đang mở | Phiên `COLLECTING`, `CLARIFYING` hoặc `CONFIRMING` của cuộc trò chuyện, lấy bằng `findContinuableSession`. Lệnh lưu và huỷ vẫn chỉ nhận khi thẻ đang hiện                                                         | Trả lời, sửa, thêm việc | R1-01, R3-01, R3-02     |
| Việc             | Nhóm bản ghi nối nhau bằng `localRef`, `siteRef`, `unitRef`. Mỗi `FARM_PROFILE`, `HOUSEHOLD_PROFILE` hoặc bản ghi không nối là một việc. Một hàm `draftItems` dùng chung cho danh sách gửi LLM và cho lúc áp dụng | Đánh số việc            | R1-01, R2-01, R3-01     |
| Ô thông tin      | Danh sách đóng `DRAFT_FIELDS` trong bảng dưới                                                                                                                                                                     | Công cụ và hàm áp dụng  | R1-01, R2-01            |
| Giá trị          | LLM chỉ gửi `said` nguyên văn và `option` là nhãn đang hiện. `said` luôn bắt buộc với `SET`                                                                                                                       | Mọi thay đổi            | R1-01, R2-01            |
| Thứ tự đọc       | (1) `said` là cụm chọn theo thứ tự thì server tự đếm trong danh sách. (2) Phân bón có `option` hợp lệ thì dùng `option`. (3) Bộ đọc đọc `said`. (4) Không đọc được mới dùng `option`, trừ thuốc                   | Hàm áp dụng             | R2-01                   |
| Ghi dữ liệu      | Chỉ `CaptureService.confirm` ghi dữ liệu nghiệp vụ                                                                                                                                                                | Toàn luồng              | Mọi task                |
| Đường dự phòng   | `applyClarificationReply` và ba lối cũ, giữ điều kiện nhận câu cũ. Chỉ thay đổi do các bản vá ở R4-01                                                                                                             | Khi LLM không dùng được | R3-01, R3-02            |
| API              | `POST /assistant/messages` giữ nguyên request và response                                                                                                                                                         | PWA                     | R3-02                   |

### Ô thông tin

Mỗi dòng dùng cho cả điền và sửa. "Khoá ghi" là mọi khoá bị thay; khoá khác giữ nguyên. Ghi bằng `setProfileDraftField` để giữ nguồn gốc, rồi chạy `refreshMissingRequired`.

| `field`                        | Loại bản nháp                                       | Bộ đọc trên `said`                                                                    | Khoá ghi                                                                                                           |
| ------------------------------ | --------------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `unit`                         | Chăm sóc, bón, phun, tiêm, thu hoạch, lịch chăm sóc | `matchCareUnitByText`                                                                 | `unitId`, `siteId`, `unitLabel`; tính lại `outputType`; bỏ `careTaskId`, `careTaskIds`, `careTaskLabel` của nơi cũ |
| `activity`                     | Chỉ chăm sóc                                        | `careTaskTypesFromText`, đổi mã sang `CARE_EVENT_TYPES` (`check` thành `observation`) | `eventType`. Bón, phun, tiêm, thu hoạch trả `UNREADABLE`; LLM phải dùng `DROP`                                     |
| `date`                         | Chăm sóc, thu hoạch                                 | Bộ đọc ngày đã làm                                                                    | `occurredAt`, `timePrecision`                                                                                      |
| `date`                         | Bón, phun, tiêm                                     | Bộ đọc ngày đã làm                                                                    | `appliedAt`, `occurredAt`, `timePrecision`                                                                         |
| `date`                         | Trồng, nuôi                                         | `plannedStartFromText`, rồi bộ đọc ngày đã làm                                        | `startDate`, `planned`                                                                                             |
| `date`                         | Dời lịch                                            | `parseVietnameseDate`                                                                 | `dueDate`, `dueTime` khi câu có giờ                                                                                |
| `date`                         | Kế hoạch chăm sóc                                   | Không hỗ trợ                                                                          | Trả `UNSUPPORTED_FIELD`                                                                                            |
| `product`                      | Phân bón                                            | `option` hoặc tên người dùng nói                                                      | `productText`; bỏ `productKey`, `productVersion` cũ                                                                |
| `product`                      | Thuốc, vắc xin                                      | `findApprovedProductByText`                                                           | `productKey`, `productVersion`, `productText`; tính lại `outputType` nếu nó suy từ sản phẩm cũ                     |
| `quantity`                     | Bón, phun, tiêm                                     | `parseQuantityFromText`                                                               | `quantity`                                                                                                         |
| `quantity`                     | Thu hoạch                                           | `parseHarvestAmount`                                                                  | `quantity`, `quantityUnit`, `quantityApprox`; bỏ `quantityUnknown`                                                 |
| `area`                         | Trồng, nuôi, sửa nơi trồng                          | `parseAreaFromText`, hiểu "mét" và "độ chục mét" là mét vuông                         | `areaM2` của khu vực                                                                                               |
| `area`                         | Khai báo vườn                                       | Như trên                                                                              | `areaM2` của vườn                                                                                                  |
| `count`                        | Vật nuôi, thuỷ sản                                  | `parseCountFromText`, số trần thì hiểu là con                                         | `stockCount`                                                                                                       |
| `count`                        | Cây trồng                                           | `parsePlantCountFromText`                                                             | `plantCount`                                                                                                       |
| `species`                      | Trồng, nuôi                                         | `resolveSpeciesText`, `applySpeciesToDrafts`                                          | Loài; tên khu vực chỉ khi do hệ thống tự đặt                                                                       |
| `outputType`, `quality`        | Bón, phun, tiêm, thu hoạch                          | `inferOutputTypeFromText`; chữ chất lượng có sẵn                                      | Ô tương ứng; bỏ `qualityUnknown`                                                                                   |
| `location`                     | Vườn, hộ                                            | `resolveLocationText`                                                                 | `provinceCode`, `communeCode`                                                                                      |
| `soil`, `pastInput`, `purpose` | Vườn                                                | Lưu `said`, tối đa 200 ký tự                                                          | `soilType`, `baselineInputNote`, `purpose`                                                                         |
| `name`                         | Vườn, hộ                                            | Lưu `said`, tối đa 100 ký tự                                                          | `displayName`                                                                                                      |
| `goals`, `sensitiveGroups`     | Hộ                                                  | Hàm đọc hiện có của hồ sơ hộ                                                          | Ô tương ứng                                                                                                        |
| `choice`                       | Đang hỏi chỗ trồng, việc trong lịch, mẫu kế hoạch   | Chọn theo thứ tự hoặc `option`                                                        | Chạy như khi bấm nút đó                                                                                            |

Bộ đọc ngày đã làm, theo thứ tự: có "mai", "ngày kia", "tuần sau", "tuần tới", "tháng sau" hoặc ngày không kèm năm rơi vào 31 ngày tới thì trả `NOT_DONE_YET`; rồi `pastDateFromText`; rồi `parseAppliedAtFromText`. "Thứ hai tuần trước", "hôm thứ hai" và "mùng 3 tháng trước" chưa đọc đúng được thì trả `UNREADABLE`, không đoán.

Khi có cả khai báo vườn và nơi trồng trong bản nháp, `area` áp dụng cho việc đang được hỏi; không có ô đang hỏi thì theo `item`.

## System Flows

**Kiểm một thay đổi (assistant)**

1. Đúng schema, nếu không thì bỏ riêng thay đổi đó.
2. `said` có nguyên văn trong câu sau khi áp dụng `corrections`, nếu không thì `NOT_HEARD`.
3. `said` không phải phần bị phủ định: không chứa "không phải", "có phải", "đâu phải"; không đứng ngay sau "chứ không phải", "chứ có phải", "đâu có phải"; không nằm giữa "không phải" và "mà", "đâu", "chứ". "À không phải, ba mươi con" vẫn hợp lệ.
4. Với `quantity`, `count`, `area`: chữ ngay trước `said` không phải số, và `said` chỉ có một cụm số, trừ dạng dài nhân rộng mà `parseAreaFromText` hiểu.
5. Bước 3 và 4 so chữ có dấu. Vi phạm thì `AMBIGUOUS_QUOTE`.

**Áp dụng (capture)**

1. Kiểm phiên còn mở và `draftVersion` đúng bản đã gửi cho LLM. Sai thì báo `DRAFT_VERSION_CONFLICT`, không tạo phiên mới.
2. `DROP`: bỏ việc theo `item`; bản nháp một việc thì không cần `item`.
3. Chọn việc cho mỗi `SET`. Một việc: việc đó. Nhiều việc: theo `item`. Thiếu `item` thì trả `ASK_ITEM`, trừ khi mọi việc là chăm sóc, ô là `date`, và câu không nhắc tên việc hay tên luống. `item` trỏ tới việc khác với tên luống trong câu thì cũng `ASK_ITEM`, trừ ô `unit`.
4. Đặt ô trên bản sao của việc. Đọc được thì thay vào bản nháp; không thì bỏ bản sao và ghi `problems`.
5. Thêm việc mới: dựng từ `heard` của công cụ `propose_*`, đã cắt các đoạn `said` ở trên. Nếu vừa `DROP` đúng một việc thì việc mới lấy luống và ngày của việc bị bỏ khi `heard` không nói.
6. Việc mới cùng loại và cùng nơi với việc đang mở, hoặc cùng loại mà chưa rõ nơi, là nhắc lại việc cũ: đọc `heard` bằng `applyClarificationReply` trên riêng việc đó như hiện nay, không thêm việc.
7. Còn `problems` thì phiên về `CLARIFYING` và hỏi lại. Hết `problems` và đủ ô thì về `CONFIRMING` và đọc lại toàn bộ bản nháp.

LLM chỉ gọi `propose_*` cho một câu mà luật hiện nay nhận là câu sửa (`isCorrection`) thì đi đường hiện nay, để không biến câu sửa thành việc mới. Khi đang khai hồ sơ hộ, giữ hành vi hiện nay: chưa nhận việc mới.

**Nhiều công cụ trong một lượt (assistant)**

- Có thay đổi hợp lệ thì luôn áp dụng trước. Câu "chưa làm nên chưa ghi" hoặc "chưa hỗ trợ" ghép vào trước kết quả, không thay cho nó.
- `update_draft` hoặc `propose_*` cùng `check_harvest_safety`: nếu trước hoặc sau khi áp dụng bản nháp có lần bón, phun hoặc tiêm thì bỏ phần kiểm tra thu hoạch với lý do `UNSAVED_SPRAY`, bất kể luống nào.
- Vừa trả lời vừa có bản nháp: `answer` là chữ của bản nháp, `readAnswer` là câu trả lời, nội dung lưu gồm cả hai. PWA đã đọc `readAnswer` trước, `answer` sau.
- Trả lời câu hỏi xen ngang: mọi công cụ đọc đều ghép thêm lời nhắc có câu đang hỏi dở.

**Câu "Bạn muốn sửa việc nào?"**

- Trả `CLARIFY` với nhãn các việc làm nút, metadata có `awaitingItem: true`, không lưu `said`.
- Lượt sau, nói hay bấm nút, câu gửi cho LLM là câu trước của người dùng ghép với câu mới, ngăn bằng dấu chấm. Lời trích kiểm trên câu ghép.

**Lối nhanh** gồm: nút bấm; `draftCommand`; cả câu là để sau; cả câu là xem bản nháp hoặc "lưu đi" khi thẻ không còn hiện (hiện lại thẻ); cả câu trùng một nhãn đang hiện, so có dấu, bỏ hoa thường và dấu câu. `isSoftDeferReplyText` và `isReviewReplyText` tìm cụm từ giữa câu nên chỉ dùng ở đường dự phòng. Không thêm mẫu câu khác vào lối này.

## Requirements Traceability

| Requirement   | Summary                                   | Components                                 | Interfaces          | Task                |
| ------------- | ----------------------------------------- | ------------------------------------------ | ------------------- | ------------------- |
| 1.1, 1.2      | LLM đọc câu và trả thay đổi               | `assistant-tools`, `plan-turn`             | `update_draft`      | R1-01               |
| 1.3, 1.4, 1.5 | Nhiều thông tin, chọn theo thứ tự, để sau | `applyDraftChanges`                        | `DraftChange`       | R2-01               |
| 2.1 đến 2.5   | Sửa đúng ô, đúng việc                     | `applyDraftChanges`                        | `DraftChangeResult` | R2-01               |
| 2.6, 2.7      | Đọc lại, đổi loại việc                    | `submitTurn`, `assistant-plan-runner`      | `PlannedTurn`       | R3-01, R3-02        |
| 2.8           | "ừ" khi còn câu sửa dở                    | `sendMessage`                              | `draftCommand`      | R4-01, R3-02        |
| 3.1 đến 3.4   | Câu khác chủ đề, thêm việc, câu nhiều ý   | `submitTurn`, `assistant-plan-runner`      | `PlannedTurn`       | R3-01, R3-02        |
| 4.1, 4.2      | Kiểm lời trích                            | `heard-evidence`                           | `GuardReason`       | R1-01               |
| 4.3, 4.4      | Đọc giá trị phía server                   | `applyDraftChanges`                        | Bộ đọc hiện có      | R2-01               |
| 4.5, 4.8, 4.9 | Ngày, loại nông sản, câu xác nhận         | `capture-support`, `capture-draft-builder` | Không đổi           | R4-01               |
| 4.6           | Không tự lưu                              | `submitTurn`                               | Không đổi           | R3-01, R7-01        |
| 4.7           | Chặn trước mọi cách đổi bản nháp          | `sendMessage`                              | Không đổi           | R4-01, R3-02        |
| 4.10          | Lần phun chưa lưu                         | `assistant-plan-runner`                    | `UNSAVED_SPRAY`     | R3-02               |
| 4.11          | Bản nháp đổi trong lúc chờ                | `submitTurn`                               | `draftVersion`      | R3-01               |
| 5.1 đến 5.5   | Tốc độ, chi phí, cache                    | `sendMessage`, `plan-turn`                 | Không đổi           | R1-01, R3-02, R7-01 |
| 6.1, 6.2      | Dự phòng                                  | `assistant-plan-runner`, `sendMessage`     | Không đổi           | R3-02               |
| 6.3, 6.4, 6.5 | Dữ liệu gửi đi, dấu vết, sai định dạng    | `plan-turn`                                | Metadata `plan`     | R1-01               |
| 7.1 đến 7.5   | Bộ đo                                     | `draft-reply-cases`, script đo             | `pnpm test:tools`   | R7-01               |

## Components and Interfaces

| Component                        | Domain/Layer                 | Intent                                    | Req Coverage             | Key Dependencies              | Contracts |
| -------------------------------- | ---------------------------- | ----------------------------------------- | ------------------------ | ----------------------------- | --------- |
| `update_draft`                   | assistant/domain             | LLM chỉ ra ô và đoạn chữ                  | 1.2, 4.1, 4.2            | `heard-evidence` (P0)         | Service   |
| Khối `DRAFT` trong ngữ cảnh      | assistant/application        | Cho LLM biết lựa chọn và việc đang mở     | 1.1, 6.3                 | `findContinuableSession` (P0) | Service   |
| `applyDraftChanges`              | capture/application/drafting | Đặt từng ô trên bản sao                   | 1.3 đến 1.5, 2, 4.3, 4.4 | Bộ đọc nhỏ (P0)               | Service   |
| Nhánh `planned` của `submitTurn` | capture/application          | Bỏ việc, đặt ô, thêm việc, đổi trạng thái | 2.6, 2.7, 3.2, 4.11      | `applyDraftChanges` (P0)      | Service   |
| Định tuyến câu trả lời           | assistant/application        | Chọn lối nhanh, LLM hoặc dự phòng         | 3, 5.2, 6.1, 6.2         | `tryPlanTurn` (P0)            | Service   |

### assistant/domain

#### `update_draft`

```typescript
const changeSchema = z
  .object({
    field: z.enum(DRAFT_FIELDS),
    action: z.enum(["SET", "DEFER", "DROP"]).default("SET"),
    said: z.string().min(1).max(200).nullable().optional(),
    option: z.string().min(1).max(160).nullable().optional(),
    item: z.number().int().min(1).max(20).nullable().optional(),
  })
  .strict();
// args: heard, corrections (dùng chung), changes từ 1 đến 6 phần tử.
// JSON Schema gửi LLM mô tả đủ changeSchema; server kiểm từng phần tử,
// phần tử sai bị bỏ với BAD_ARGUMENTS, không ném AI_INVALID_OUTPUT.
// DROP gửi kèm field 'activity'.
```

- Mã lý do mới trong `GuardReason`: `AMBIGUOUS_QUOTE`, `NOT_AN_OPTION`, `NO_DRAFT`, `UNREADABLE`, `ASK_ITEM`, `UNSUPPORTED_FIELD`.
- `option` chỉ hợp lệ khi `field` ứng với ô đang hỏi và nhãn nằm trong danh sách đang hiện. Nhãn sai thì bỏ nhãn, giữ `said`.

#### Ngữ cảnh bản nháp gửi LLM

Trong khối `<<<DRAFT>>>` hiện có, thêm hai dòng; mọi nhãn đi qua `dataBlock`:

```text
việc trong bản nháp: 1. Tưới nước - Rau muống - Luống 2; 2. Bón phân - Cải ngọt - Luống 1
lựa chọn đang hiện: 1. Phân chuồng | 2. Phân NPK | 3. Phân đạm | 4. Phân hữu cơ
```

Mục mới "TRẢ LỜI VÀ SỬA BẢN NHÁP" của `plan-system.txt` phải nói đủ các ý đã đo: `said` là đoạn ngắn nhất chỉ chứa giá trị đúng, bỏ phần bị phủ định; chọn theo thứ tự thì chép cả cụm "cái thứ hai"; `item` để trống khi câu không nói việc nào; không biết thì `DEFER`; việc thật ra không làm thì `DROP`, và đổi sang hoặc từ bón, phun, tiêm, thu hoạch thì `DROP` rồi gọi `propose_*`; kể thêm việc thì chỉ gọi `propose_*`; vừa trả lời vừa hỏi thì gọi cả hai.

### capture/application

```typescript
interface DraftChange {
  field: DraftField;
  action: "SET" | "DEFER" | "DROP";
  said?: string;
  /** Nhãn đã đối chiếu với danh sách đang hiện. */
  option?: { value: string; label: string };
  item?: number;
}

/** turnOptions.planned: chỉ đường LLM truyền; vắng mặt thì submitTurn chạy như hiện nay. */
interface PlannedTurn {
  draftVersion: number;
  changes: DraftChange[];
  /** rawQuote của mỗi mục là heard của công cụ propose_*. */
  newItems: ExtractedIntent[];
}

interface DraftChangeResult {
  changed: boolean;
  problems: Array<{
    field: DraftField;
    reason: "UNREADABLE" | "ASK_ITEM" | "NOT_DONE_YET" | "UNSUPPORTED_FIELD";
  }>;
}
```

- Preconditions: phiên thuộc hộ của người gọi, còn mở, đúng `draftVersion`.
- Postconditions: khoá ngoài cột "Khoá ghi" giữ nguyên; việc không được nhắc tới giữ nguyên.
- Invariants: `applyDraftChanges` không ghi CSDL; mỗi thay đổi áp dụng trọn hoặc không đổi gì.

## Error Handling

| Tình huống                                                             | Hành vi                                                                                                                                            |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| LLM quá 6 giây, lỗi mạng, cả phản hồi sai định dạng                    | Đường dự phòng trong cùng lượt                                                                                                                     |
| Hộ chạm giới hạn 20 lượt mỗi phút, 400 mỗi 24 giờ, hoặc 200 lời gọi AI | Câu thoả điều kiện của ba lối cũ thì đi đường dự phòng, không gọi `ai.extract`. Câu khác thì báo hết lượt kèm câu đang hỏi dở; bản nháp giữ nguyên |
| `UNREADABLE`, `AMBIGUOUS_QUOTE`, `NOT_HEARD`                           | `CLARIFY`: "Mình chưa nghe rõ {tên ô}." rồi hỏi lại ô đó. Metadata `awaitingFix: true` nếu ô đang có giá trị                                       |
| `ASK_ITEM`                                                             | `CLARIFY`: "Bạn muốn sửa việc nào?" kèm nhãn các việc                                                                                              |
| `NOT_DONE_YET`                                                         | `CLARIFY`: câu "Việc này chưa làm nên mình chưa ghi" kèm "Bạn làm việc này ngày nào?"                                                              |
| `UNSUPPORTED_FIELD`                                                    | "Mình chưa đổi được mục này bằng lời. Bạn nói 'hủy' rồi kể lại giúp mình nhé."                                                                     |
| Mọi việc bị `DROP`, không có việc mới                                  | Không bỏ gì; hỏi "Bạn muốn hủy bản nháp này không? Nói 'hủy' để bỏ."                                                                               |
| "ừ", "đồng ý" khi `awaitingFix`                                        | Không lưu; hiện lại thẻ và xin xác nhận lại                                                                                                        |
| Có thay đổi nhưng bản nháp không đổi gì                                | Nói rõ giá trị đang có, không hiện lại thẻ như thể đã nhận                                                                                         |
| Bản nháp vừa được lưu, huỷ hoặc đổi ở nơi khác                         | Câu có sẵn của `DRAFT_VERSION_CONFLICT` hoặc "Bản này đã lưu vào hồ sơ rồi"; không tạo phiên mới                                                   |

Hai lượt `submitTurn` ghi cùng lúc vào một phiên là rủi ro có sẵn, không do spec này; bước kiểm `draftVersion` thu hẹp nó về khoảng thời gian như hiện nay.

### Monitoring

Metadata `plan.calls` của tin nhắn đã có tên công cụ và mã lý do; thêm tên ô của thay đổi bị bỏ. Không ghi `said`.

## Testing Strategy

- Unit: mỗi dòng bảng ô thông tin một ca điền và một ca sửa, so toàn bộ bản nháp trước và sau.
- Unit: bước kiểm lời trích với "không phải năm cân đâu", "1,5 kg" trích "5 kg", "mười hai kg" trích "hai kg", "bón năm cân" trích "năm cân" (hợp lệ), "à không phải, ba mươi con" (hợp lệ).
- Unit: "cái thứ hai" khi đang hỏi ngày trồng và ngày dời lịch; "Confidor" kèm `option` là một thuốc khác.
- Service: bốn hội thoại nhiều lượt trong R3-02, LLM lỗi, hết lượt, bản nháp đổi giữa chừng.
- Integration với CSDL thử: bón phân, trồng dự kiến, nuôi đàn và phun thuốc, từ câu đầu đến lúc lưu.
- Đo với LLM thật từ `sendMessage`.

## Security Considerations

- LLM không gửi được mã, số hay ngày đã chuẩn hoá. Câu chèn lệnh tối đa chỉ trỏ tới chữ người dùng vừa nói hoặc một nhãn đang hiện, và thuốc không nhận nhãn khi tên nói ra không khớp danh mục.
- Nhãn lựa chọn và tên việc đi qua `dataBlock` trước khi vào prompt, như tên luống hiện nay.
- Câu trợ lý vừa nói đã được gửi cho LLM từ trước, có thể chứa ngày và tên thuốc; họ tên và nhóm nhạy cảm vẫn được che như hiện nay.
- Thời gian cách ly vẫn do bộ quy tắc tính; spec chỉ bảo đảm ngày, sản phẩm và loại nông sản đưa vào là đúng.

## Performance & Scalability

- Câu trả lời đang đi qua bước lập kế hoạch: không thêm lời gọi LLM. Phần khai báo vườn và quy mô đàn thêm một lời gọi mỗi câu, khoảng 7 câu cho một lần khai đủ.
- Độ trễ đo được: trung vị 1,2 giây, p95 2,4 giây.

## Migration Strategy

Không có thay đổi dữ liệu. Bản nháp đang mở lúc deploy đọc được như cũ. R4-01 đưa lên trước, độc lập. Phần LLM (R1-01 đến R3-02) đưa lên cùng nhau sau khi R7-01 đạt; quay lại bằng cách hoàn tác các commit này, không có dữ liệu phải chuyển ngược.
