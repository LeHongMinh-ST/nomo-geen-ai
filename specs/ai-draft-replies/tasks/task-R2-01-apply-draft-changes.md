# Task R2-01: Đặt từng ô của bản nháp

**Requirement:** R2 — Sửa đúng chỗ
**Status:** done
**Priority:** P1
**Estimated Effort:** L
**Dependencies:** `tasks/task-R4-01-fix-existing-draft-safety.md`, `tasks/task-R1-01-update-draft-tool.md`
**Spec:** specs/ai-draft-replies/

## Context

- **Why**: Hàm điền hiện nay chỉ nhận câu sửa khi khớp luật, và bỏ qua ngày tưới, số cây, loại việc khi chỉ có đoạn chữ ngắn.
- **Current state**: `applyClarificationReply` đọc theo ô còn thiếu. Các bộ đọc nhỏ đã có sẵn và đọc được các đoạn chữ này khi gọi thẳng.
- **Target outcome**: `applyDraftChanges` điền hoặc sửa từng ô theo bảng; phần còn lại của bản nháp không đổi.

## Constraints

- **MUST**: Theo đúng bảng ô thông tin, thứ tự đọc bốn bước và cách chọn việc trong `design.md`.
- **MUST**: Làm trên bản sao; hỏng thì bản nháp giống hệt trước khi gọi.
- **MUST**: Thuốc và vắc xin không bao giờ lấy từ `option`.
- **SHOULD**: Dùng bộ đọc có sẵn; chỉ viết thêm phần nhận cụm chọn theo thứ tự và phần "mét", "độ chục mét" cho ô diện tích.
- **MUST NOT**: Gọi `applyClarificationReply` để đặt ô.
- **MUST NOT**: Đọc "mét" thành mét vuông ở ngoài ô `area`.
- **MUST NOT**: Đoán khi bộ đọc trả về rỗng.
- **SCOPE**: Chỉ làm phần được liệt kê ở mục Requirements và nằm trong `scope_lock`.

## Steps

- [x] 1. Viết `applyDraftChanges`
  - File mới `capture-draft-changes.ts`: chọn việc, sao chép, đọc, ghi khoá, chạy `refreshMissingRequired`.
  - `DEFER` dùng lại `markSlotDeferred`, `deferPlantingScale`, `deferPlannedStart`.
  - _Requirements: 1.3, 1.5, 2.1, 2.5_

- [x] 2. Chọn theo thứ tự
  - "cái thứ hai", "cái đầu tiên", "cái cuối" do server đếm trong danh sách; "thứ hai" đứng một mình ở ô ngày vẫn là thứ Hai.
  - Số thứ tự vượt danh sách thì `UNREADABLE`.
  - _Requirements: 1.4_

- [x] 3. Chọn việc
  - Thiếu `item` thì `ASK_ITEM`, trừ trường hợp mọi việc là chăm sóc và chỉ sửa ngày.
  - `item` không khớp tên luống trong câu thì `ASK_ITEM`.
  - _Requirements: 2.2, 2.3, 2.4_

- [x] 4. Đọc ngày, sản phẩm, diện tích
  - Ngày của việc đã làm theo thứ tự trong `design.md`, ngày tới trả `NOT_DONE_YET`.
  - Tên thuốc lạ trả `UNREADABLE`.
  - "bốn mét nhân năm mét" là 20, không phải 4.
  - _Requirements: 4.3, 4.4, 4.5_

- [x] 5. Viết test theo bảng
  - Mỗi dòng một ca điền, một ca sửa, so toàn bộ bản nháp.
  - _Requirements: 1.3, 2.1, 2.2, 2.3, 2.4, 2.5, 4.3, 4.4, 4.5_

## Requirements

- 1.3, 1.4, 1.5 — nhiều thông tin, chọn theo thứ tự, để sau
- 2.1 đến 2.5 — sửa đúng ô, đúng việc
- 4.3 đến 4.5 — giá trị do server đọc

## Related Files

| Path                                                                                     | Action | Description                                       |
| ---------------------------------------------------------------------------------------- | ------ | ------------------------------------------------- |
| `packages/server/src/modules/capture/application/drafting/capture-draft-changes.ts`      | Create | `applyDraftChanges`                               |
| `packages/server/src/modules/capture/application/__test__/capture-draft-changes.spec.ts` | Create | Test theo bảng ô thông tin                        |
| `packages/server/src/modules/capture/application/drafting/capture-draft-builder.ts`      | Modify | Chỉ mở các phụ thuộc cần dùng: danh mục, sản phẩm |
| `packages/server/src/shared/text/slot-extraction.ts`                                     | Read   | Bộ đọc diện tích và số lượng                      |

## Completion Criteria

- [x] Mỗi dòng của bảng ô thông tin có ca điền và ca sửa đều xanh.
- [x] "cái thứ hai" với lựa chọn "Hôm nay, Ngày mai, Tuần sau" cho ngày mai.
- [x] "Confidor" kèm `option` là AbaGreen thì không điền sản phẩm.
- [x] Sửa số con không đổi diện tích, và ngược lại.
- [x] Hai việc trên thẻ: sửa việc 2 không đổi việc 1.

## Evidence

- [x] Automated verification
  - Command(s): `pnpm --dir packages/server exec vitest run src/modules/capture` và `pnpm --dir packages/server run lint` và `pnpm --dir packages/server run typecheck`
  - Expected proof: tất cả xanh; các test capture có trước task này không phải sửa
- [x] Artifact / runtime verification
  - Inspect: bản nháp sau khi áp dụng "ba mươi con" lên đàn 20 con, 10 m²
  - Expect: 30 con, 10 m²
- [x] Runtime reachability verification
  - Entrypoint/caller: nhánh `planned` của `CaptureService.submitTurn`
  - Expect: được nối ở R3-01
- [x] Contract / negative-path verification
  - Check: sửa ngày phun bằng "ngày mai" và "ngày 30/12" khi hôm nay là 25/12
  - Expect: cả hai trả `NOT_DONE_YET`, ngày cũ còn nguyên

## Risk Assessment

| Risk                                    | Severity | Mitigation                                                 |
| --------------------------------------- | -------- | ---------------------------------------------------------- |
| Hai nơi đặt giá trị lệch nhau           | Medium   | Cùng dùng bộ đọc nhỏ và hàm chuyển nơi của R4-01           |
| Ngày phun sai làm sai thời gian cách ly | High     | Chỉ bộ đọc của server đặt ngày; không đọc chắc thì hỏi lại |

## Verification Receipt

Ngày 2026-12-25, nhánh `feat/ai-draft-replies`.

- `capture-draft-changes.spec.ts`: 75 ca xanh. Mỗi dòng của bảng ô thông tin có ca riêng, so toàn bộ khoá của bản nháp trước và sau.
- "ba mươi con" lên đàn 20 con, 10 m²: 30 con, 10 m². "Cái thứ hai" với "Hôm nay, Ngày mai, Tuần sau": ngày mai. "Confidor" kèm nhãn AbaGreen: không điền.
- Ca âm: "ngày mai", "ngày 30/12" trên lần phun ngày 24/12: `NOT_DONE_YET`, ngày cũ còn nguyên.
- Cả server không CSDL xanh; các test capture cũ không phải sửa. `lint` và `typecheck` sạch.
- Ba điểm chi tiết hơn `design.md`: câu trả lời đúng ô đang hỏi thì vào việc đang thiếu ô đó dù LLM không gửi `item`; "hai ba cân" và "dài mười mét" trả `UNREADABLE`; bộ đọc lượng chung giờ hiểu "bốn ký rưỡi" là 4,5 (trước là 4).
