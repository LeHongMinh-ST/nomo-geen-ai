# Task R14-01: Nhớ luống đang nói tới

**Requirement:** R14 — Hiểu ngữ cảnh cuộc trò chuyện
**Status:** pending
**Priority:** P1
**Estimated Effort:** M
**Dependencies:** `tasks/task-R3-01-assistant-tool-registry.md`
**Spec:** specs/voice-tool-orchestration/

## Context

- **Why**: Người dùng nói "tưới nó rồi", "thế luống kia thì sao". LLM hiểu đúng trong phép đo, nhưng server phải xác nhận được luống trước khi dùng.
- **Current state**: Có `FollowUpState` cho câu hỏi và ảnh bệnh; chưa có luống đang nói tới. `isCorrection` chưa nhận "à không".
- **Target outcome**: `resolveUnit` trả một luống kèm nguồn, hoặc `null` để hỏi lại.

## Constraints

- **MUST**: Theo đúng thứ tự trong bảng của `design.md`; câu nêu rõ luống luôn thắng ngữ cảnh.
- **MUST**: `focus` do server ghi, LLM không ghi được.
- **SHOULD**: Dùng lại `matchCareUnitByText` và `sessionTurns`.
- **MUST NOT**: Thêm bảng hoặc cột.
- **MUST NOT**: Đoán luống khi còn từ hai khả năng.
- **SCOPE**: Chỉ làm phần được liệt kê ở mục Requirements và nằm trong `scope_lock`.

## Steps

- [ ] 1. Viết `resolveUnit` và đọc, ghi `focus`
  - Hết hiệu lực sau 6 lượt hoặc 30 phút; luống đã ngừng thì bỏ.
  - _Requirements: 14.1, 14.2, 14.3, 14.4_

- [ ] 2. Nhận câu sửa
  - Bổ sung "à không", "ý tôi là" cho `isCorrection`. Bản nháp đang mở có cùng loại việc thì sửa việc đó.
  - "À không có gì" không phải câu sửa.
  - _Requirements: 14.7_

- [ ] 3. Viết test
  - Đủ các dòng trong bảng của `design.md`; hội thoại hai lượt đổi luống; câu nêu luống khác với luống đang nói tới; lịch sử có việc cũ mà câu mới chỉ là lời chào.
  - _Requirements: 14.2, 14.3, 14.4, 14.7, 14.8_

## Requirements

- 14.1 đến 14.4, 14.7, 14.8 — luống đang nói tới và câu sửa

## Related Files

| Path                                                                                       | Action | Description                |
| ------------------------------------------------------------------------------------------ | ------ | -------------------------- |
| `packages/server/src/modules/assistant/domain/conversation-focus.ts`                       | Create | `resolveUnit`, đọc `focus` |
| `packages/server/src/modules/assistant/domain/__test__/conversation-focus.spec.ts`         | Create | Unit test                  |
| `packages/server/src/modules/capture/application/drafting/capture-support.ts`              | Modify | `isCorrection`             |
| `packages/server/src/modules/capture/application/__test__/capture-support.spec.ts`         | Modify | Test câu sửa               |
| `packages/server/src/modules/assistant/application/__test__/assistant.integration.spec.ts` | Modify | Hai câu cho một việc       |

## Completion Criteria

- [ ] Mọi dòng trong bảng chọn luống có test.
- [ ] "Hôm nay tôi tưới luống cải ngọt" rồi "à không, luống rau muống cơ" cho một việc ở luống rau muống, không phải hai việc.

## Evidence

- [ ] Automated verification
  - Command(s): `pnpm --dir packages/server exec vitest run src/modules/assistant/domain src/modules/capture` với `TEST_DATABASE_URL`, và `pnpm --dir packages/server run lint && pnpm --dir packages/server exec tsc --noEmit -p tsconfig.build.json`
  - Expect: tất cả xanh
- [ ] Artifact / runtime verification
  - Inspect: bản nháp sau hai câu trên
  - Expect: một `CaptureDraft` loại chăm sóc
- [ ] Runtime reachability verification
  - Entrypoint/caller: `plan-turn.ts` ở task R4-01 gọi `resolveUnit`; `isCorrection` được capture gọi ngay
  - Expect: phần chọn luống hoãn có chủ đích sang task R4-01
- [ ] Contract / negative-path verification
  - Check: hộ có ba luống và câu "luống kia"
  - Expect: trả `null` để hỏi lại

## Risk Assessment

| Risk                                | Severity | Mitigation                                                    |
| ----------------------------------- | -------- | ------------------------------------------------------------- |
| Ghi nhầm luống vì hiểu sai ngữ cảnh | High     | Nói rõ tên luống trước khi xin xác nhận; không đoán khi mơ hồ |
