# Task R8-01: Chỉ gửi LLM dữ liệu cần để trả lời

**Requirement:** R8 — Security & Privacy
**Status:** pending
**Priority:** P1
**Estimated Effort:** S
**Dependencies:** none
**Spec:** specs/voice-tool-orchestration/

## Context

- **Why**: Câu hỏi kiến thức đang gửi cả họ tên chủ hộ, nhóm người cần chú ý và mã định danh cho nhà cung cấp LLM.
- **Current state**: `assistant.service.ts` truyền nguyên `ContextSnapshot`; `openai-compatible.provider.ts` ghi bằng `JSON.stringify(input.context)`.
- **Target outcome**: LLM chỉ nhận loài, tên luống, ngày trồng, diện tích, đất, việc gần đây, việc sắp tới và thời tiết.

## Constraints

- **MUST**: Dùng danh sách trường được phép, để trường mới mặc định không bị gửi.
- **MUST**: Giữ nguyên `ContextSnapshot` cho phần xử lý ở server.
- **SHOULD**: Một hàm thuần, gọi ở một chỗ trong `AdvisoryService` trước `generateAnswer`.
- **MUST NOT**: Chỉ dựa vào che chữ bằng `redactPii`; phải bỏ hẳn trường.
- **SCOPE**: Chỉ làm phần được liệt kê ở mục Requirements và nằm trong `scope_lock`.

## Steps

- [ ] 1. Viết `modelContext(snapshot)`
  - Bỏ `householdId`, `displayName` của hộ, `sensitiveGroups`, `provinceCode`, `communeCode`, `refs` và mọi `id`.
  - _Requirements: 8.2_

- [ ] 2. Gọi trước `generateAnswer`
  - Cả đường stream và không stream dùng cùng một giá trị.
  - _Requirements: 8.2_

- [ ] 3. Viết test
  - Dựng snapshot đủ mọi trường với giá trị đánh dấu, bắt thân yêu cầu ở biên HTTP, kiểm không có giá trị nào bị cấm.
  - _Requirements: 8.2_

## Requirements

- 8.2 — chỉ gửi dữ liệu cần thiết

## Related Files

| Path                                                                         | Action | Description                |
| ---------------------------------------------------------------------------- | ------ | -------------------------- |
| `packages/server/src/modules/advisory/domain/model-context.ts`               | Create | Danh sách trường được phép |
| `packages/server/src/modules/advisory/domain/__test__/model-context.spec.ts` | Create | Unit test                  |
| `packages/server/src/modules/advisory/application/advisory.service.ts`       | Modify | Gọi `modelContext`         |
| `packages/server/src/modules/ai-gateway/domain/ai.ports.ts`                  | Modify | Kiểu của `context`         |

## Completion Criteria

- [ ] Thân yêu cầu gửi LLM không chứa họ tên, nhóm cần chú ý, mã hộ hay bất kỳ `id` nào của hộ.
- [ ] Câu trả lời dùng ngày trồng và việc chăm sóc của hộ vẫn đúng trong golden eval.

## Evidence

- [ ] Automated verification
  - Command(s): `pnpm --dir packages/server exec vitest run src/modules/advisory src/modules/ai-gateway src/eval` và `pnpm --dir packages/server run lint && pnpm --dir packages/server exec tsc --noEmit -p tsconfig.build.json`
  - Expect: tất cả xanh
- [ ] Artifact / runtime verification
  - Inspect: thân yêu cầu bắt được trong test
  - Expect: chỉ có các trường được phép
- [ ] Runtime reachability verification
  - Entrypoint/caller: `POST /assistant/messages` với câu hỏi kiến thức
  - Expect: đi qua `modelContext` ở luồng đang bật
- [ ] Contract / negative-path verification
  - Check: thêm một trường lạ vào snapshot trong test
  - Expect: trường đó không có trong thân yêu cầu

## Risk Assessment

| Risk                                      | Severity | Mitigation                                                            |
| ----------------------------------------- | -------- | --------------------------------------------------------------------- |
| Câu trả lời kém sát vườn vì thiếu dữ liệu | Medium   | Giữ dữ liệu canh tác; chạy golden eval và `test:injection` trước, sau |
