# Task R1-01: Công cụ `update_draft` và ngữ cảnh bản nháp

**Requirement:** R1 — LLM đọc câu trả lời và câu sửa
**Status:** pending
**Priority:** P1
**Estimated Effort:** M
**Dependencies:** none
**Spec:** specs/ai-draft-replies/

## Context

- **Why**: LLM cần một cách để nói "câu này điền ô nào của việc nào, bằng đoạn chữ nào".
- **Current state**: `assistant-tools.ts` có 16 công cụ; khối `DRAFT` chỉ có loại bản nháp, tên ô và ô đang hỏi; `supportedBy` nhận cả đoạn bị phủ định và đoạn cắt giữa số.
- **Target outcome**: `planTurn` trả thêm `draftChanges` đã kiểm; chưa có nơi nào dùng.

## Constraints

- **MUST**: Dùng đúng schema, `DRAFT_FIELDS`, bốn bước kiểm và mã lý do trong `design.md`.
- **MUST**: Luôn gửi đủ 17 công cụ; không có bản nháp thì bỏ lời gọi với lý do `NO_DRAFT`.
- **MUST**: Kiểm từng phần tử của `changes`; phần tử sai không làm hỏng cả lượt.
- **MUST**: Bước chặn phủ định và cắt số so chữ có dấu: "bón năm cân" không được hiểu là "bốn năm cân".
- **SHOULD**: Dùng lại `checkHeard`, `supportedBy`, `latestAssistantOptions` và `dataBlock`.
- **MUST NOT**: Thêm trường số, ngày hoặc mã định danh vào công cụ.
- **MUST NOT**: Đưa giá trị của bản nháp vào khối `DRAFT`.
- **MUST NOT**: Đổi `supportedBy` cho các công cụ khác.
- **SCOPE**: Chỉ làm phần được liệt kê ở mục Requirements và nằm trong `scope_lock`.

## Steps

- [ ] 1. Khai báo công cụ
  - Thêm `DRAFT_FIELDS`, `update_draft`, loại điều kiện `DRAFT` và các mã lý do mới.
  - _Requirements: 1.2, 6.5_

- [ ] 2. Kiểm lời trích
  - Thêm hàm kiểm phủ định và cắt số vào `heard-evidence.ts`, trả `AMBIGUOUS_QUOTE`.
  - Nhãn `option` sai thì bỏ nhãn, giữ `said`.
  - _Requirements: 4.1, 4.2_

- [ ] 3. Bổ sung ngữ cảnh
  - Viết `draftItems` gom bản ghi thành việc theo `localRef`, `siteRef`, `unitRef`.
  - `findContinuableSession` trả thêm `draftVersion`, nhãn lựa chọn đang hiện và tên các việc. Đánh số cả hai danh sách.
  - _Requirements: 1.1, 1.4, 6.3_

- [ ] 4. Viết mục prompt "TRẢ LỜI VÀ SỬA BẢN NHÁP"
  - Đủ các ý liệt kê trong `design.md`. Dữ liệu của hộ vẫn nằm sau phần cố định.
  - _Requirements: 1.2, 1.5, 5.5_

- [ ] 5. Metadata và test
  - Ghi tên ô và mã lý do của thay đổi bị bỏ, không ghi `said`.
  - Sửa hai chỗ đang chốt 16 công cụ thành 17.
  - _Requirements: 4.1, 4.2, 6.4, 6.5_

## Requirements

- 1.1, 1.2, 1.4, 1.5 — đọc câu và ngữ cảnh
- 4.1, 4.2 — kiểm lời trích
- 5.5, 6.3, 6.4, 6.5 — cache, dữ liệu gửi đi, dấu vết, sai định dạng

## Related Files

| Path                                                                             | Action | Description                                |
| -------------------------------------------------------------------------------- | ------ | ------------------------------------------ |
| `packages/server/src/modules/assistant/domain/assistant-tools.ts`                | Modify | Công cụ, ô thông tin, kiểm từng thay đổi   |
| `packages/server/src/modules/assistant/domain/heard-evidence.ts`                 | Modify | Kiểm phủ định và cắt số                    |
| `packages/server/src/modules/assistant/domain/assistant.types.ts`                | Modify | Mã lý do mới                               |
| `packages/server/src/modules/assistant/application/plan-turn.ts`                 | Modify | Ngữ cảnh, `draftChanges` trong `TurnPlan`  |
| `packages/server/src/modules/assistant/application/authorize-call.ts`            | Modify | Điều kiện `DRAFT`                          |
| `packages/server/src/modules/capture/domain/draft-items.ts`                      | Create | `draftItems` và tên việc                   |
| `packages/server/src/modules/capture/domain/__test__/draft-items.spec.ts`        | Create | Test gom việc                              |
| `packages/server/src/modules/capture/application/capture.service.ts`             | Modify | `findContinuableSession` trả thêm ngữ cảnh |
| `packages/server/src/platform/ai-gateway/infrastructure/prompts/plan-system.txt` | Modify | Mục prompt mới                             |
| `packages/server/src/modules/assistant/domain/__test__/assistant-tools.spec.ts`  | Modify | Test công cụ và kiểm lời trích             |
| `packages/server/src/modules/assistant/application/__test__/plan-turn.spec.ts`   | Modify | Test ngữ cảnh                              |

## Completion Criteria

- [ ] `planTurn` trả đúng thay đổi cho câu có hai thông tin.
- [ ] Năm ca kiểm lời trích trong mục Testing Strategy của `design.md` cho đúng kết quả.
- [ ] Một lần trồng gồm khu vực và cây trồng được đếm là một việc.
- [ ] Khối `DRAFT` có nhãn lựa chọn và tên việc, không có diện tích, số lượng, ngày.

## Evidence

- [ ] Automated verification
  - Command(s): `pnpm --dir packages/server exec vitest run src/modules/assistant src/modules/capture/domain` và `pnpm --dir packages/server run lint` và `pnpm --dir packages/server run typecheck`
  - Expected proof: tất cả xanh, số test tăng
- [ ] Artifact / runtime verification
  - Inspect: tham số `user` gửi cho planner giả trong `plan-turn.spec.ts`
  - Expect: khối `DRAFT` có hai dòng mới
- [ ] Runtime reachability verification
  - Entrypoint/caller: `tryPlanTurn` gọi `planTurn`
  - Expect: kết quả `draftChanges` được nối ở R3-02
- [ ] Contract / negative-path verification
  - Check: một phần tử có `field: "plannedStart"` lạ và một phần tử đúng
  - Expect: bỏ phần tử lạ với `BAD_ARGUMENTS`, giữ phần tử đúng

## Risk Assessment

| Risk                                     | Severity | Mitigation                                                                     |
| ---------------------------------------- | -------- | ------------------------------------------------------------------------------ |
| Thêm công cụ làm LLM chọn sai công cụ cũ | High     | Chạy lại bộ 160 lượt ở R7-01 trước khi đưa lên `main`                          |
| Bước chặn phủ định bỏ nhầm câu đúng      | Medium   | Test cả câu hợp lệ như "à không phải, ba mươi con"; bỏ nhầm thì chỉ bị hỏi lại |
