# Task R2-01: Checklist hồ sơ vườn và hỏi từng mục

**Requirement:** R2 — Khai báo vườn theo từng mục
**Status:** pending
**Priority:** P1
**Estimated Effort:** M
**Dependencies:** none
**Spec:** specs/voice-tool-orchestration/

## Context

- **Why**: Hiện ba mục bị hỏi chung một câu, người dùng dễ trả lời sót và không biết còn thiếu gì.
- **Current state**: `plannedStartQuestion` ghép ngày trồng, đất và phân vào một câu. `missingRecommended` của hồ sơ vườn luôn rỗng. Cơ chế hoãn chỉ có cho hồ sơ hộ.
- **Target outcome**: Mỗi lượt hỏi đúng một mục, có "Để sau" và "Xem bản nháp", trạng thái suy ra từ bản nháp.

## Constraints

- **MUST**: Chỉ `confirm` mới lưu; "Xem bản nháp" chỉ chuyển phiên sang `CONFIRMING`.
- **MUST**: Giữ luật `deferPlannedStart`: hoãn ngày trồng thì tạm lấy sau 7 ngày và cảnh báo.
- **SHOULD**: Mở rộng `hasDeferredSlot` và `markSlotDeferred` cho `FARM_PROFILE` thay vì viết cơ chế mới.
- **MUST NOT**: Thêm bảng hoặc cột.
- **MUST NOT**: Hỏi thêm khi người dùng chỉ sửa một thông tin của vườn đã có.
- **SCOPE**: Chỉ làm phần được liệt kê ở mục Requirements và nằm trong `scope_lock`.

## Steps

- [ ] 1. Viết `garden-checklist.ts`
  - Mục đích: một nơi duy nhất trả lời "đã có gì, còn thiếu gì, hỏi gì tiếp".
  - `gardenChecklist(drafts, existingFarm)` và `nextGardenField(items)` theo hợp đồng trong `design.md`; cây trồng lấy từ bản nháp `PRODUCTION_UNIT` hoặc loài của đơn vị đã có.
  - _Requirements: 2.1, 2.9_

- [ ] 2. Hỏi từng mục trong `respondWithPlan`
  - Mục đích: người dùng chỉ phải trả lời một ý mỗi lần.
  - Thay `plannedStartQuestion` bằng câu hỏi riêng cho từng mục trong `capture-prompts.ts`; lưu mục đang hỏi vào `extractedSlots.slot` như hồ sơ hộ.
  - Đủ mục bắt buộc và đã hỏi 4 mục nên có thì chuyển sang `CONFIRMING`.
  - _Requirements: 2.2, 2.6, 2.8_

- [ ] 3. Nhận câu trả lời, hoãn và xem bản nháp
  - Mục đích: trả lời một câu có thể đủ nhiều mục.
  - `isDeferReplyText` chạy trước khi gọi LLM và đánh dấu mục đang hỏi; nút `defer` và `review` đi cùng câu hỏi; câu nói "xem bản nháp", "lưu luôn" cũng được nhận.
  - Câu trả lời ngắn cho mục đất hoặc phân được ghi thẳng khi LLM lỗi hoặc không nhận ra.
  - _Requirements: 2.3, 2.4, 2.5, 9.3_

- [ ] 4. Trả checklist trong phiên
  - `presentCaptureSession` thêm `gardenChecklist`; điền `missingRecommended`.
  - _Requirements: 2.1, 2.7_

- [ ] 5. Cập nhật test cũ và thêm test mới
  - Sửa kỳ vọng câu hỏi gộp trong `planned-garden.integration.spec.ts`; không xoá ca nào.
  - Thêm ca: trả lời hai mục một lúc, hoãn từng mục, "Xem bản nháp", hộ đã có vườn, sửa lẻ diện tích.
  - _Requirements: 2.2, 2.3, 2.4, 2.5, 2.9_

## Requirements

- 2.1 đến 2.6, 2.8, 2.9 — checklist phía server
- 2.7 — dữ liệu cho PWA
- 9.3 — LLM lỗi không làm mất bản nháp

## Related Files

| Path                                                                                          | Action | Description                       |
| --------------------------------------------------------------------------------------------- | ------ | --------------------------------- |
| `packages/server/src/modules/capture/domain/garden-checklist.ts`                              | Create | Suy ra trạng thái và mục hỏi tiếp |
| `packages/server/src/modules/capture/domain/__test__/garden-checklist.spec.ts`                | Create | Unit test                         |
| `packages/server/src/modules/capture/domain/household-planner.ts`                             | Modify | Hoãn cho `FARM_PROFILE`           |
| `packages/server/src/modules/capture/domain/draft-validator.ts`                               | Modify | Điền `missingRecommended`         |
| `packages/server/src/modules/capture/application/drafting/capture-prompts.ts`                 | Modify | Câu hỏi từng mục                  |
| `packages/server/src/modules/capture/application/capture.service.ts`                          | Modify | Vòng hỏi và nút                   |
| `packages/server/src/modules/capture/application/capture-presenters.ts`                       | Modify | Trả checklist                     |
| `packages/server/src/modules/capture/application/__test__/planned-garden.integration.spec.ts` | Modify | Kỳ vọng mới                       |

## Completion Criteria

- [ ] Câu 100 m² rau cải và rau muống dẫn tới ba câu hỏi riêng: ngày trồng, đất, phân đã dùng.
- [ ] "Đất thịt, trước có bón phân chuồng" điền hai mục và không hỏi lại.
- [ ] "Chưa biết" không gọi LLM và không lưu chữ "chưa biết".
- [ ] "Sửa diện tích vườn thành 200 m²" không bị hỏi thêm mục nào.

## Evidence

- [ ] Automated verification
  - Command(s): `pnpm --dir packages/server exec vitest run src/modules/capture src/eval` và `pnpm --dir packages/server run lint && pnpm --dir packages/server exec tsc --noEmit -p tsconfig.build.json` với `TEST_DATABASE_URL` trỏ tới DB có đủ migration
  - Expect: tất cả xanh, không ca nào bị bỏ qua vì thiếu DB
- [ ] Artifact / runtime verification
  - Inspect: `GET /capture/sessions/:id` sau câu khai báo
  - Expect: `gardenChecklist` có 7 mục đúng trạng thái
- [ ] Runtime reachability verification
  - Entrypoint/caller: `POST /assistant/messages` qua `captureFlow` tới `submitTurn`
  - Expect: câu trả lời chứa đúng một câu hỏi và nút "Để sau"
- [ ] Contract / negative-path verification
  - Check: hoãn mục vị trí rồi gọi `confirm`
  - Expect: bị từ chối vì thiếu mục bắt buộc

## Risk Assessment

| Risk                            | Severity | Mitigation                                       |
| ------------------------------- | -------- | ------------------------------------------------ |
| Đổi câu hỏi làm gãy golden eval | Medium   | Chạy `pnpm test:eval`, cập nhật kỳ vọng có lý do |
| `capture.service.ts` đã dài     | Low      | Logic mới nằm trong `garden-checklist.ts`        |
