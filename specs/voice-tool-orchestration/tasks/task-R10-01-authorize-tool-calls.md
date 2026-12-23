# Task R10-01: Kiểm quyền và giới hạn lượt

**Requirement:** R10 — Phân quyền
**Status:** pending
**Priority:** P1
**Estimated Effort:** M
**Dependencies:** `tasks/task-R3-01-assistant-tool-registry.md`
**Spec:** specs/voice-tool-orchestration/

## Context

- **Why**: Quyền phải do server quyết định cho từng lời gọi, không dựa vào việc LLM nghe lời prompt.
- **Current state**: Service đã kiểm `householdId`; giới hạn tần suất hiện chỉ có 180 yêu cầu một phút theo địa chỉ mạng.
- **Target outcome**: `authorizeCall` trả cho chạy, hỏi lại hoặc từ chối kèm mã lý do; mỗi hộ có giới hạn lượt riêng.

## Constraints

- **MUST**: Lấy hộ từ `AuthenticatedActor`.
- **MUST**: Kiểm giới hạn ngay trước khi gọi LLM, sau các bước chạy bằng luật.
- **SHOULD**: Đếm bằng `AiCallLog` với chỉ mục `(householdId, createdAt)`.
- **MUST NOT**: Cho `EDITOR` hoặc `ADMIN` thêm công cụ.
- **MUST NOT**: Bỏ kiểm `householdId` trong service.
- **MUST NOT**: Thêm thư viện phân quyền.
- **SCOPE**: Chỉ làm phần được liệt kê ở mục Requirements và nằm trong `scope_lock`.

## Steps

- [ ] 1. Viết `authorizeCall`
  - Kiểm điều kiện `needs` của công cụ; luống phải thuộc hộ và đang hoạt động; kế hoạch chăm sóc phải tồn tại khi dời lịch.
  - _Requirements: 10.1, 10.3_

- [ ] 2. Giới hạn lượt
  - 20 lượt một phút, 400 lượt trong 24 giờ, là hằng số có tên. Đếm cả `assistant.plan` và `capture.intent`, theo `requestId` để lượt dự phòng không bị tính hai lần.
  - _Requirements: 10.5, 10.6_

- [ ] 3. Câu trả lời cố định
  - `UNSUPPORTED` và `RATE_LIMITED` có câu tiếng Việt riêng, đọc được thành tiếng.
  - _Requirements: 10.4, 10.6_

- [ ] 4. Viết test
  - Hai hộ trong cùng DB: hộ A nêu tên luống của hộ B. Ba vai trò cho cùng kết quả. Chạm giới hạn rồi vẫn xác nhận được bản nháp.
  - _Requirements: 10.1, 10.2, 10.3, 10.6_

## Requirements

- 10.1 đến 10.6 — phân quyền và giới hạn lượt

## Related Files

| Path                                                                                            | Action | Description               |
| ----------------------------------------------------------------------------------------------- | ------ | ------------------------- |
| `packages/server/src/modules/assistant/application/authorize-call.ts`                           | Create | Kiểm quyền, giới hạn lượt |
| `packages/server/src/modules/assistant/application/__test__/authorize-call.integration.spec.ts` | Create | Test với PostgreSQL thật  |
| `packages/server/src/modules/assistant/domain/assistant.types.ts`                               | Modify | `GuardReason`             |

## Completion Criteria

- [ ] Không câu nào làm trợ lý trả hoặc sửa dữ liệu của hộ khác.
- [ ] Lượt thứ 21 trong một phút không gọi LLM, và lệnh xác nhận vẫn chạy.

## Evidence

- [ ] Automated verification
  - Command(s): `pnpm --dir packages/server exec vitest run src/modules/assistant` với `TEST_DATABASE_URL`, và `pnpm --dir packages/server run lint && pnpm --dir packages/server exec tsc --noEmit -p tsconfig.build.json`
  - Expect: tất cả xanh, không ca nào bị bỏ qua vì thiếu DB
- [ ] Artifact / runtime verification
  - Inspect: câu truy vấn đếm lượt bằng `EXPLAIN`
  - Expect: dùng chỉ mục theo hộ
- [ ] Runtime reachability verification
  - Entrypoint/caller: `plan-turn.ts` và điểm gọi `ai.extract` ở task R4-01
  - Expect: hoãn có chủ đích sang task R4-01
- [ ] Contract / negative-path verification
  - Check: tài khoản `ADMIN` xin xem hộ khác
  - Expect: bị từ chối như `USER`

## Risk Assessment

| Risk                                           | Severity | Mitigation                                     |
| ---------------------------------------------- | -------- | ---------------------------------------------- |
| Giới hạn quá chặt với người nói nhiều câu ngắn | Medium   | Câu xử lý bằng luật không tính; chỉnh theo log |
