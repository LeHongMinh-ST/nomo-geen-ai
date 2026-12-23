# Task R12-01: Dùng lại câu trả lời kiến thức chung

**Requirement:** R12 — Cache router
**Status:** pending
**Priority:** P2
**Estimated Effort:** M
**Dependencies:** `tasks/task-R8-01-minimise-model-context.md`
**Spec:** specs/voice-tool-orchestration/

## Context

- **Why**: Câu kiến thức chung giống nhau vẫn gọi LLM lại, trung vị 3,8 giây trong dữ liệu dev.
- **Current state**: `KnowledgeSearchService.prepared` chỉ giữ vector dùng một lần. Chưa có cache cho câu trả lời.
- **Target outcome**: Câu chung hỏi lại được trả từ cache sau khi tra tài liệu; câu có dữ liệu hộ luôn tính mới.

## Constraints

- **MUST**: Tra tài liệu trước khi xem cache; khoá có mã băm nội dung các đoạn tài liệu.
- **MUST**: Câu trả lời dùng chung được viết không kèm ngữ cảnh hộ.
- **MUST**: Chạy `validateGroundedAnswer` lại khi lấy từ cache.
- **SHOULD**: Dùng `Map` theo khuôn `prepared`, có chú thích `ponytail:` nói rõ cache riêng từng tiến trình.
- **MUST NOT**: Lưu kết luận an toàn, câu từ chối, câu không có tài liệu, hoặc câu có dữ liệu hộ.
- **MUST NOT**: So khoá theo độ giống nghĩa.
- **MUST NOT**: Thêm Redis.
- **SCOPE**: Chỉ làm phần được liệt kê ở mục Requirements và nằm trong `scope_lock`.

## Steps

- [ ] 1. Hàm `isGeneralQuestion`
  - Theo bốn điều kiện trong `design.md`. Không chắc thì coi là không chung.
  - _Requirements: 12.2, 12.4_

- [ ] 2. Cache câu trả lời
  - Khoá gồm câu hỏi có dấu, loài, tỉnh, xã, mã băm nội dung tài liệu; 24 giờ, 500 mục.
  - _Requirements: 12.1, 12.3, 12.5_

- [ ] 3. Giữ vector câu hỏi
  - `prepared` không xoá mục sau khi dùng, tăng lên 200 mục; mục lỗi bị xoá.
  - _Requirements: 12.1_

- [ ] 4. Ghi nguồn trả lời
  - `AiAnswerLog` vẫn có một dòng cho mỗi câu; metadata thêm `cache: "ANSWER"` để tính tỷ lệ trúng.
  - _Requirements: 12.1_

- [ ] 5. Viết test
  - Hai hộ hỏi cùng câu chung: một lần gọi LLM. Một hộ đang trồng loài đó: gọi riêng. Sửa hoặc thu hồi tài liệu: không trả câu cũ. "Tưới" và "không tưới": hai khoá khác nhau.
  - _Requirements: 12.2, 12.3, 12.4_

## Requirements

- 12.1 đến 12.5 — thứ tự nguồn, điều kiện dùng lại, vô hiệu, kiểm lại

## Related Files

| Path                                                                             | Action | Description                    |
| -------------------------------------------------------------------------------- | ------ | ------------------------------ |
| `packages/server/src/modules/advisory/application/answer-cache.ts`               | Create | Điều kiện và cache             |
| `packages/server/src/modules/advisory/application/__test__/answer-cache.spec.ts` | Create | Unit test                      |
| `packages/server/src/modules/advisory/application/advisory.service.ts`           | Modify | Xem cache sau khi tra tài liệu |
| `packages/server/src/modules/knowledge/application/knowledge-search.service.ts`  | Modify | Giữ vector                     |

## Completion Criteria

- [ ] Không giá trị nào của hộ A xuất hiện trong câu trả lời của hộ B.
- [ ] Thu hồi tài liệu thì câu kế tiếp không dùng câu trả lời cũ.

## Evidence

- [ ] Automated verification
  - Command(s): `pnpm --dir packages/server exec vitest run src/modules/advisory src/modules/knowledge src/eval` và `pnpm --dir packages/server run lint && pnpm --dir packages/server exec tsc --noEmit -p tsconfig.build.json`
  - Expect: tất cả xanh
- [ ] Artifact / runtime verification
  - Inspect: `AiCallLog` sau khi hỏi hai lần cùng câu chung ở dev
  - Expect: một dòng `assistant.answer`
- [ ] Runtime reachability verification
  - Entrypoint/caller: `POST /assistant/messages` → `AdvisoryService.generateAnswer`
  - Expect: chạy ở cả luồng cũ và mới
- [ ] Contract / negative-path verification
  - Check: câu "rau của tôi" và câu có "hôm nay"
  - Expect: không đọc, không ghi cache

## Risk Assessment

| Risk                                | Severity | Mitigation                                                 |
| ----------------------------------- | -------- | ---------------------------------------------------------- |
| Lẫn dữ liệu giữa các hộ             | High     | Không gửi ngữ cảnh hộ khi viết câu dùng chung; test hai hộ |
| Tỷ lệ trúng thấp nên không đáng giữ | Medium   | Đo hai tuần; dưới 5% thì gỡ bỏ                             |
