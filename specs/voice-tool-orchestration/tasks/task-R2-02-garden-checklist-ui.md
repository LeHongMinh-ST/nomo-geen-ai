# Task R2-02: Hiện checklist trên thẻ bản nháp

**Requirement:** R2 — Khai báo vườn theo từng mục
**Status:** pending
**Priority:** P2
**Estimated Effort:** S
**Dependencies:** `tasks/task-R2-01-garden-checklist-server.md`
**Spec:** specs/voice-tool-orchestration/

## Context

- **Why**: Người dùng cần thấy mục nào đã có và mục nào còn thiếu khi đang nói.
- **Current state**: `ProposalCard.svelte` hiện các dòng dữ liệu; `missing_recommended` có trong model nhưng luôn rỗng với hồ sơ vườn.
- **Target outcome**: Thẻ có danh sách mục đã có, còn thiếu và để sau.

## Constraints

- **MUST**: Trạng thái có chữ, không chỉ dùng màu hoặc biểu tượng.
- **MUST**: Không tự suy ra trạng thái ở PWA; dùng `gardenChecklist` của server.
- **SHOULD**: Dùng component sẵn có trong `#lib/components` và chữ trong file constants.
- **MUST NOT**: Đọc to cả checklist mỗi lượt; chỉ đọc câu hỏi.
- **SCOPE**: Chỉ làm phần được liệt kê ở mục Requirements và nằm trong `scope_lock`.

## Steps

- [ ] 1. Thêm kiểu và phần hiển thị
  - Mục đích: nhìn một lần là biết còn thiếu gì.
  - Thêm `gardenChecklist` vào `types.ts`; hiện trong `ProposalCard.svelte` khi phiên có checklist.
  - Ba nhóm chữ: "Đã có", "Còn thiếu", "Để sau".
  - _Requirements: 2.7_

- [ ] 2. Nối nút "Để sau" và "Xem bản nháp"
  - Mục đích: trả lời bằng một chạm khi đang bận tay.
  - Dùng cơ chế nút lựa chọn sẵn có của `clarification.options`; vùng chạm tối thiểu 44 px.
  - _Requirements: 2.4, 2.5_

- [ ] 3. Viết test
  - Test component cho ba trạng thái; E2E đi từ câu khai báo tới thẻ xác nhận.
  - _Requirements: 2.7_

## Requirements

- 2.4, 2.5 — hoãn và xem bản nháp bằng nút
- 2.7 — hiện checklist

## Related Files

| Path                                                                     | Action | Description            |
| ------------------------------------------------------------------------ | ------ | ---------------------- |
| `packages/pwa/src/lib/kernel/api/types.ts`                               | Modify | Kiểu `gardenChecklist` |
| `packages/pwa/src/lib/features/ai-center/components/ProposalCard.svelte` | Modify | Hiện checklist         |
| `packages/pwa/src/lib/features/ai-center/ai-center-constants.ts`         | Modify | Chữ hiển thị           |
| `packages/pwa/src/lib/features/ai-center/__test__/ProposalCard.test.ts`  | Modify | Test ba trạng thái     |
| `packages/pwa/tests/e2e/ai/voice.spec.ts`                                | Modify | Luồng khai báo         |

## Completion Criteria

- [ ] Thẻ hiện đủ 7 mục với đúng trạng thái.
- [ ] Bấm "Để sau" thì mục đó chuyển nhóm và câu hỏi kế tiếp hiện ra.
- [ ] Không tràn ngang ở màn rộng 320 px.

## Evidence

- [ ] Automated verification
  - Command(s): `pnpm --dir packages/pwa run test:unit`, `pnpm --dir packages/pwa run check`, `pnpm --dir packages/pwa run test:e2e tests/e2e/ai/voice.spec.ts`
  - Expect: tất cả xanh
- [ ] Artifact / runtime verification
  - Inspect: ảnh chụp màn 320 px và 390 px
  - Expect: chữ không bị cắt, trạng thái đọc được
- [ ] Runtime reachability verification
  - Entrypoint/caller: `voice-assistant-screen.svelte` dựng `ProposalCard`
  - Expect: checklist hiện trong hội thoại thật
- [ ] Contract / negative-path verification
  - Check: phiên không phải khai báo vườn
  - Expect: không có phần checklist

## Risk Assessment

| Risk                 | Severity | Mitigation                                                       |
| -------------------- | -------- | ---------------------------------------------------------------- |
| Thẻ dài trên màn nhỏ | Medium   | Chỉ hiện tên mục và trạng thái; giá trị đã có ở các dòng dữ liệu |
