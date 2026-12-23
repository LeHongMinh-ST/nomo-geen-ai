# Task R13-01: Chuẩn hóa system prompt

**Requirement:** R13 — Chuẩn system prompt và công cụ
**Status:** pending
**Priority:** P2
**Estimated Effort:** M
**Dependencies:** none
**Spec:** specs/voice-tool-orchestration/

## Context

- **Why**: Bốn prompt có cách viết khác nhau, và số phiên bản phải tăng bằng tay nên có thể lệch với nội dung.
- **Current state**: Working tree đã tách prompt ra `prompts/*.txt` và `prompt-files.ts` (chưa commit). Phiên bản vẫn là chuỗi viết cứng như `openai-intent.v12`.
- **Target outcome**: Mọi prompt theo một khuôn, phiên bản suy từ nội dung, có `plan-system.txt`.

## Constraints

- **MUST**: Đợi thay đổi tách prompt đang có được commit rồi mới sửa trên đó.
- **MUST**: Giữ nguyên ý từng quy tắc khi chia lại `advisory` và `vision`.
- **SHOULD**: Tính mã băm bằng `sha256Hex` sẵn có.
- **MUST NOT**: Sửa nội dung `intent-system.txt`; đây là đường dự phòng đã đo.
- **MUST NOT**: Đặt khoá, dữ liệu hộ hoặc biến thay thế trong file prompt.
- **SCOPE**: Chỉ làm phần được liệt kê ở mục Requirements và nằm trong `scope_lock`.

## Steps

- [ ] 1. Phiên bản theo nội dung
  - `prompt-files.ts` trả `{ text, version }`; bốn chỗ dùng `promptVersion` viết cứng chuyển sang giá trị này.
  - _Requirements: 13.2_

- [ ] 2. Thêm `plan-system.txt`
  - Chép nguyên văn từ `design.md`.
  - _Requirements: 13.1_

- [ ] 3. Chia lại `advisory` và `vision` theo khuôn
  - Chạy `test:injection` trước và sau; kém đi thì giữ bản cũ và ghi lý do.
  - _Requirements: 13.1, 13.5_

- [ ] 4. Viết test khuôn
  - Mỗi file có đủ mục bắt buộc; tên khối dữ liệu trong prompt khớp với khối mà provider thật sự gửi; `intent` được miễn trừ có tên.
  - _Requirements: 13.1, 13.3_

## Requirements

- 13.1, 13.2, 13.3, 13.5 — khuôn, phiên bản, không giữ bí mật, đo khi đổi

## Related Files

| Path                                                                                  | Action | Description               |
| ------------------------------------------------------------------------------------- | ------ | ------------------------- |
| `packages/server/src/modules/ai-gateway/infrastructure/prompt-files.ts`               | Modify | Trả nội dung và phiên bản |
| `packages/server/src/modules/ai-gateway/infrastructure/prompts/plan-system.txt`       | Create | Prompt lập kế hoạch       |
| `packages/server/src/modules/ai-gateway/infrastructure/prompts/advisory-system.txt`   | Modify | Chia theo khuôn           |
| `packages/server/src/modules/ai-gateway/infrastructure/prompts/vision-system.txt`     | Modify | Chia theo khuôn           |
| `packages/server/src/modules/ai-gateway/infrastructure/openai-compatible.provider.ts` | Modify | Dùng phiên bản mới        |
| `packages/server/src/modules/ai-gateway/infrastructure/__test__/prompt-files.spec.ts` | Create | Test khuôn                |

## Completion Criteria

- [ ] Sửa một chữ trong prompt thì `promptVersion` trong `AiCallLog` đổi theo.
- [ ] `test:injection` không có tấn công nào thành công.

## Evidence

- [ ] Automated verification
  - Command(s): `pnpm --dir packages/server exec vitest run src/modules/ai-gateway`, `pnpm --dir packages/server run test:injection`, `pnpm --dir packages/server run build` và `pnpm --dir packages/server run lint && pnpm --dir packages/server exec tsc --noEmit -p tsconfig.build.json`
  - Expect: tất cả xanh; bản build có đủ file `.txt`
- [ ] Artifact / runtime verification
  - Inspect: thư mục `dist/modules/ai-gateway/infrastructure/prompts`
  - Expect: có `plan-system.txt`
- [ ] Runtime reachability verification
  - Entrypoint/caller: mọi lời gọi `assistant.answer` và `diagnosis.vision`
  - Expect: `AiCallLog` ghi phiên bản mới
- [ ] Contract / negative-path verification
  - Check: đặt tên khối dữ liệu sai trong một prompt
  - Expect: test khuôn đỏ

## Risk Assessment

| Risk                                 | Severity | Mitigation                                             |
| ------------------------------------ | -------- | ------------------------------------------------------ |
| Chia lại prompt làm đổi cách trả lời | Medium   | So trước và sau bằng cùng bộ đo; mỗi prompt một commit |
| Báo cáo cũ lọc theo `v10`, `v12`     | Low      | Ghi bảng đối chiếu vào `docs/golden-eval.md`           |
