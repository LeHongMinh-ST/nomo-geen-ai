# Task R0-01: Thêm bước lập kế hoạch công cụ vào AI gateway

**Requirement:** R9 — Reliability & Rollback, nền cho R3
**Status:** pending
**Priority:** P1
**Estimated Effort:** M
**Dependencies:** `tasks/task-R13-01-system-prompt-standard.md`
**Spec:** specs/voice-tool-orchestration/

## Context

- **Why**: LLM cần gọi được công cụ, và phải tắt được bằng cấu hình.
- **Current state**: Gateway chỉ có `response_format: json_object`; `chat()` trong `openai-compatible.provider.ts` là private và `ChatResponse` chưa có `tool_calls`.
- **Target outcome**: `AiGatewayService.plan()` trả về các lời gọi chưa kiểm chứng; thiếu route thì báo rõ để bên gọi dùng luồng cũ.

## Constraints

- **MUST**: Gửi `tool_choice: required` cùng `textChatOptions()` (tắt suy luận, `temperature: 0`).
- **MUST**: Ghi `AiCallLog` với use case `assistant.plan` như các use case khác.
- **SHOULD**: Dùng lại `chat()`, `readUsage()` và cách bắt lỗi hiện có.
- **MUST NOT**: Viết tên hay ý nghĩa của công cụ cụ thể trong code gateway; chỉ file prompt được nhắc tới chúng.
- **MUST NOT**: Gửi `user_id` cho nhà cung cấp.
- **MUST NOT**: Sửa tham số hỏng bằng một lần gọi LLM nữa.
- **MUST NOT**: Cho `assistant.plan` fallback sang provider `local`.
- **SCOPE**: Chỉ làm phần được liệt kê ở mục Requirements và nằm trong `scope_lock`.

## Steps

- [ ] 1. Dùng chế độ không strict
  - Mục đích: phép đo 3 cho hai cách cùng 75/75 và thời gian tương đương; không strict tránh phụ thuộc đường dẫn `/beta`.
  - Tham số vẫn được kiểm bằng zod ở server. Đọc `prompt_cache_hit_tokens` vào `usage.cachedInputTokens`.
  - _Requirements: 9.2, 12.6_

- [ ] 2. Khai báo port, capability và route
  - Mục đích: tách việc gọi LLM khỏi nghiệp vụ.
  - Thêm `ToolPlannerPort`, `ToolPlanInput`, `ToolPlan` vào `ai.ports.ts` đúng như `design.md`; thêm `tool.plan` và `assistant.plan` vào `ai-capabilities.ts`; thêm token `TOOL_PLANNER_PORT`.
  - Thêm `assistant.plan` vào `FORBIDDEN_LOCAL_FALLBACK_USE_CASES`; không thêm vào `LEGACY_ROUTES`.
  - _Requirements: 9.1_

- [ ] 3. Cài `plan()` cho provider tương thích OpenAI
  - Mục đích: DeepSeek kế thừa lớp này nên chạy được ngay.
  - System prompt là `plan-system.txt` nối với `vocabulary`; không có dữ liệu hộ ở phần này.
  - Gửi `tools` dạng `{type:'function',function:{...}}`; đọc `choices[0].message.tool_calls`; `JSON.parse` từng `arguments`.
  - Tham số không phải JSON hoặc không có lời gọi nào thì ném `AI_INVALID_OUTPUT`.
  - _Requirements: 3.2, 9.2_

- [ ] 4. Viết test và cập nhật `.env.example`
  - Test bằng `fetch` giả ở biên HTTP: thân yêu cầu, tham số hỏng, 429, quá giờ, thiếu route.
  - Thêm mẫu route `assistant.plan` có chú thích cách tắt; không sửa `.env`.
  - _Requirements: 9.1, 9.2_

## Requirements

- 3.2 — kiểm lời gọi trước khi chạy (phần đọc JSON)
- 12.6 — phần đầu giống nhau cho mọi hộ
- 9.1 — thiếu route thì giữ luồng cũ
- 9.2 — lỗi hoặc quá giờ thì có đường dự phòng

## Related Files

| Path                                                                                            | Action | Description                 |
| ----------------------------------------------------------------------------------------------- | ------ | --------------------------- |
| `packages/server/src/modules/ai-gateway/domain/ai.ports.ts`                                     | Modify | Thêm port và kiểu dữ liệu   |
| `packages/server/src/modules/ai-gateway/domain/ai-capabilities.ts`                              | Modify | Thêm capability và use case |
| `packages/server/src/modules/ai-gateway/domain/ai-provider.adapter.ts`                          | Modify | Thêm `plan` tuỳ chọn        |
| `packages/server/src/modules/ai-gateway/domain/ai.tokens.ts`                                    | Modify | Thêm token                  |
| `packages/server/src/modules/ai-gateway/ai-gateway.module.ts`                                   | Modify | Đăng ký token               |
| `packages/server/src/modules/ai-gateway/application/ai-gateway.service.ts`                      | Modify | Thêm `plan()`               |
| `packages/server/src/modules/ai-gateway/application/model-router.service.ts`                    | Modify | Cấm fallback local          |
| `packages/server/src/modules/ai-gateway/infrastructure/openai-compatible.provider.ts`           | Modify | Gọi có công cụ              |
| `packages/server/src/modules/ai-gateway/infrastructure/__test__/openai-compatible-plan.spec.ts` | Create | Test ở biên HTTP            |
| `.env.example`                                                                                  | Modify | Mẫu route                   |

## Completion Criteria

- [ ] `plan()` trả đúng tên và tham số cho phản hồi có nhiều lời gọi.
- [ ] Tham số hỏng, quá giờ và thiếu route đều ném lỗi có mã, không trả danh sách rỗng.
- [ ] Không có route thì mọi test hiện có của gateway vẫn xanh.
- [ ] Hai hộ khác nhau cho phần đầu lời gọi giống nhau từng ký tự.

## Evidence

- [ ] Automated verification
  - Command(s): `pnpm --dir packages/server exec vitest run src/modules/ai-gateway` và `pnpm --dir packages/server run lint && pnpm --dir packages/server exec tsc --noEmit -p tsconfig.build.json`
  - Expect: tất cả xanh, có test mới cho `plan`
- [ ] Artifact / runtime verification
  - Inspect: `AiCallLog` sau một lần gọi thật ở dev
  - Expect: có dòng `assistant.plan` kèm thời gian và token
- [ ] Runtime reachability verification
  - Entrypoint/caller: `AiGatewayService.plan`, được `plan-turn.ts` gọi ở task R4-01
  - Expect: hoãn có chủ đích sang task R4-01
- [ ] Contract / negative-path verification
  - Check: route `assistant.plan` trỏ fallback sang provider `local`
  - Expect: bị từ chối như `speech.asr`

## Risk Assessment

| Risk                           | Severity | Mitigation                                          |
| ------------------------------ | -------- | --------------------------------------------------- |
| Tham số không phải JSON hợp lệ | Medium   | Kiểm bằng zod; lỗi thì dùng đường dự phòng          |
| Đổi file provider dùng chung   | Medium   | Chỉ thêm phương thức, chạy lại toàn bộ test gateway |
