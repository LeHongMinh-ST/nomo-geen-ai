# Task R5-01: Cho người dùng thấy và sửa điều trợ lý nghe

**Requirement:** R6 — Cho người dùng thấy điều trợ lý đã hiểu
**Status:** pending
**Priority:** P2
**Estimated Effort:** S
**Dependencies:** `tasks/task-R4-01-orchestrate-plan-in-assistant.md`
**Spec:** specs/voice-tool-orchestration/

## Context

- **Why**: Khi máy tự hiểu lại một từ, người dùng phải biết để sửa trước khi lưu.
- **Current state**: PWA hiện câu STT trong bong bóng và gửi ngay; không có cách sửa câu đã gửi. `clarification` và `answer` chưa từng cùng xuất hiện.
- **Target outcome**: Dưới câu của người dùng có dòng "Mình hiểu: cải ngon → cải ngọt" và nút "Sửa câu này".

## Constraints

- **MUST**: Dòng này dùng được với trình đọc màn hình và không chỉ dựa vào màu.
- **SHOULD**: Dùng lại ô nhập và `sendText` sẵn có.
- **MUST NOT**: Tự gửi lại câu sau khi sửa mà người dùng chưa bấm gửi.
- **SCOPE**: Chỉ làm phần được liệt kê ở mục Requirements và nằm trong `scope_lock`.

## Steps

- [ ] 1. Hiện từ đã sửa
  - Mục đích: thấy ngay máy nghe nhầm chỗ nào.
  - Thêm `understanding` vào `types.ts` và `AssistantTurn`; hiện dưới bong bóng người dùng; đọc lại được khi mở hội thoại cũ.
  - Luống lấy từ ngữ cảnh hiện kèm chữ "theo câu trước".
  - _Requirements: 6.1, 14.5_

- [ ] 2. Nút "Sửa câu này"
  - Mục đích: sửa nhanh hơn nói lại.
  - Đưa câu gốc vào ô nhập và đặt con trỏ; gửi lại là một tin nhắn gõ phím bình thường.
  - _Requirements: 6.2_

- [ ] 3. Hiện cả câu trả lời và câu hỏi tiếp
  - Mục đích: câu nhiều ý không bị mất phần nào.
  - `assistant-conversation.ts` và `turn-speech.ts` hiện và đọc `answer` trước, `clarification.question` sau.
  - _Requirements: 5.1_

- [ ] 4. Viết test
  - Unit cho `assistant-conversation`, `turn-speech`; E2E cho hiện từ sửa và sửa câu.
  - _Requirements: 6.1, 6.2_

## Requirements

- 5.1 — hiện đủ phần trả lời và phần cần xác nhận
- 6.1, 6.2 — hiện và sửa điều đã hiểu
- 14.5 — nói rõ luống lấy từ ngữ cảnh

## Related Files

| Path                                                                               | Action | Description              |
| ---------------------------------------------------------------------------------- | ------ | ------------------------ |
| `packages/pwa/src/lib/kernel/api/types.ts`                                         | Modify | Kiểu `understanding`     |
| `packages/pwa/src/lib/features/ai-center/assistant-conversation.ts`                | Modify | Đưa vào lượt hội thoại   |
| `packages/pwa/src/lib/features/ai-center/turn-speech.ts`                           | Modify | Đọc trả lời rồi câu hỏi  |
| `packages/pwa/src/lib/features/ai-center/components/voice-assistant-screen.svelte` | Modify | Dòng hiểu lại và nút sửa |
| `packages/pwa/src/lib/features/ai-center/ai-center-constants.ts`                   | Modify | Chữ hiển thị             |
| `packages/pwa/src/lib/features/ai-center/__test__/turn-speech.test.ts`             | Modify | Test đọc                 |
| `packages/pwa/tests/e2e/ai/voice.spec.ts`                                          | Modify | E2E                      |

## Completion Criteria

- [ ] Có từ sửa thì dòng giải thích hiện đúng cặp; không có thì không hiện gì.
- [ ] "Sửa câu này" đưa đúng câu gốc vào ô nhập và chưa gửi.
- [ ] Lượt có cả trả lời và câu hỏi hiện đủ hai phần.

## Evidence

- [ ] Automated verification
  - Command(s): `pnpm --dir packages/pwa run test:unit`, `pnpm --dir packages/pwa run check`, `pnpm --dir packages/pwa run test:e2e tests/e2e/ai`
  - Expect: tất cả xanh
- [ ] Artifact / runtime verification
  - Inspect: ảnh chụp màn 320 px và 390 px
  - Expect: dòng hiểu lại không đẩy nút micro khỏi màn hình
- [ ] Runtime reachability verification
  - Entrypoint/caller: `voice-assistant-screen.svelte`
  - Expect: dòng hiểu lại hiện sau một lượt nói
- [ ] Contract / negative-path verification
  - Check: tin nhắn cũ không có `understanding`
  - Expect: hiện như trước, không lỗi

## Risk Assessment

| Risk                     | Severity | Mitigation                                             |
| ------------------------ | -------- | ------------------------------------------------------ |
| Màn trợ lý đã 1.355 dòng | Low      | Tách dòng hiểu lại thành component nhỏ nếu quá 40 dòng |
