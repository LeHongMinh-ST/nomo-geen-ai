# Task R3-01: Danh sách công cụ và ánh xạ sang việc sẵn có

**Requirement:** R3 — Function calling có kiểm soát
**Status:** pending
**Priority:** P1
**Estimated Effort:** M
**Dependencies:** `tasks/task-R1-01-heard-evidence.md`
**Spec:** specs/voice-tool-orchestration/

## Context

- **Why**: LLM chỉ được chọn trong một danh sách đóng, và mỗi lựa chọn phải nối vào phần thực thi đang có.
- **Current state**: Có 14 intent và `captureFlow` nhận `ExtractedIntent`; chưa có định nghĩa công cụ nào.
- **Target outcome**: `ASSISTANT_TOOLS` gồm 15 công cụ `READ`, `PROPOSE`, `ASK`, và hàm đổi lời gọi thành `ReadCall` hoặc `ExtractedIntent`.

## Constraints

- **MUST**: Mỗi công cụ có schema zod chặt (`strict`), có `heard` và `corrections`.
- **MUST**: Không có tham số `householdId`, `accountId`, ngày đã tính, số đã đổi đơn vị hoặc mã định danh.
- **SHOULD**: Sinh JSON Schema bằng `z.toJSONSchema`, bỏ khoá `$schema`.
- **MUST NOT**: Thêm công cụ lưu, xác nhận, xoá.
- **MUST NOT**: Cho LLM viết câu hỏi hiển thị cho người dùng.
- **SCOPE**: Chỉ làm phần được liệt kê ở mục Requirements và nằm trong `scope_lock`.

## Steps

- [ ] 1. Khai báo danh sách công cụ
  - Mục đích: đọc một file là biết trợ lý làm được gì.
  - File `assistant-tools.ts` với `{ name, kind, description, args, needs, records }` theo bảng trong `design.md`; `ASSISTANT_TOOLS_VERSION = 'assistant-tools.v1'`.
  - _Requirements: 3.1, 3.2, 8.1, 13.4_

- [ ] 2. Ánh xạ lời gọi sang việc sẵn có
  - Mục đích: dùng lại toàn bộ capture, không viết luồng lưu mới.
  - `toTurnWork(calls, transcript, options)` kiểm zod, gọi `checkHeard`, bỏ giá trị không có căn cứ bằng `supportedBy`, rồi tạo `ExtractedIntent` với `rawQuote` là đoạn đã hiểu và `confidence: 1`.
  - Không đưa ngày, số hay sản phẩm từ LLM vào `slots`; bộ đọc của capture lấy từ câu đã hiểu. `unit` chỉ là gợi ý cho `resolveUnit`.
  - Công cụ có `records: true` mà `notDone` thì bị bỏ với mã `NOT_DONE_YET`.
  - _Requirements: 3.2, 3.3, 3.4, 4.3, 4.6_

- [ ] 3. Giới hạn và loại trùng
  - Mục đích: một câu không thể kích hoạt hàng loạt việc.
  - Bỏ lời gọi trùng tên và trùng `heard`; giữ 5 lời gọi đầu; lời gọi bị bỏ có lý do trong `audit`.
  - _Requirements: 3.5, 3.7_

- [ ] 4. Viết test
  - Mỗi công cụ có ít nhất một ca hợp lệ và một ca bị loại.
  - Test cấu trúc: không tên công cụ nào chứa `save`, `commit`, `confirm`, `delete`; không schema nào có `householdId`; tiền tố tên khớp `kind`; mô tả không quá 200 ký tự.
  - _Requirements: 3.1, 3.2, 3.3, 8.1_

## Requirements

- 3.1 đến 3.5, 3.7 — danh sách đóng, kiểm tham số, ngân sách
- 4.6 — không nhận tên thuốc do LLM suy ra
- 4.3 — không ghi việc chưa xảy ra
- 8.1 — không nhận mã hộ
- 13.4 — mỗi công cụ khai báo ở một nơi

## Related Files

| Path                                                                            | Action | Description         |
| ------------------------------------------------------------------------------- | ------ | ------------------- |
| `packages/server/src/modules/assistant/domain/assistant-tools.ts`               | Create | Danh sách và ánh xạ |
| `packages/server/src/modules/assistant/domain/__test__/assistant-tools.spec.ts` | Create | Unit test           |

## Completion Criteria

- [ ] "Phun a ba gờ rin" tạo intent `record_input_application` và không có tên sản phẩm do LLM viết.
- [ ] Mục đích LLM chép từ bản nháp bị loại khi người dùng chỉ nói về đất.
- [ ] Danh sách có đúng 15 công cụ như `design.md`.

## Evidence

- [ ] Automated verification
  - Command(s): `pnpm --dir packages/server exec vitest run src/modules/assistant/domain` và `pnpm --dir packages/server run lint && pnpm --dir packages/server exec tsc --noEmit -p tsconfig.build.json`
  - Expect: tất cả xanh
- [ ] Artifact / runtime verification
  - Inspect: JSON Schema sinh ra cho từng công cụ
  - Expect: có `additionalProperties: false`, không có `$schema`
- [ ] Runtime reachability verification
  - Entrypoint/caller: `plan-turn.ts` ở task R4-01 dùng `ASSISTANT_TOOLS` và `toTurnWork`
  - Expect: hoãn có chủ đích sang task R4-01
- [ ] Contract / negative-path verification
  - Check: tên công cụ lạ và tham số thừa
  - Expect: ném `AI_INVALID_OUTPUT` để dùng đường dự phòng

## Risk Assessment

| Risk                                  | Severity | Mitigation                                             |
| ------------------------------------- | -------- | ------------------------------------------------------ |
| Quá nhiều công cụ làm LLM chọn nhầm   | Medium   | Mô tả ngắn, phân biệt rõ; đo từng công cụ ở task R6-01 |
| Bộ đọc của capture bỏ sót cách nói lạ | Medium   | Thiếu thì hỏi lại; ghi câu vào bộ đo                   |
