# Task R6-01: Đo với LLM thật và bật tính năng

**Requirement:** R7 — Performance, và ngưỡng bật cho mọi yêu cầu
**Status:** pending
**Priority:** P1
**Estimated Effort:** M
**Dependencies:** `tasks/task-R2-02-garden-checklist-ui.md`, `tasks/task-R4-01-orchestrate-plan-in-assistant.md`, `tasks/task-R5-01-show-understanding-in-pwa.md`, `tasks/task-R12-01-general-answer-cache.md`
**Spec:** specs/voice-tool-orchestration/

## Context

- **Why**: Test với LLM giả không phát hiện được model hay prompt chọn sai. Cần số đo trước khi bật.
- **Current state**: `pnpm test:injection` đã gọi LLM thật theo cách tương tự. Golden eval chỉ dùng provider giả.
- **Target outcome**: Có lệnh đo, bộ câu cố định, số liệu hai luồng và route bật ở dev.

## Constraints

- **MUST**: Chỉ dùng câu tự soạn hoặc ghi âm có đồng ý; không lấy câu của hộ thật.
- **MUST**: Chạy xong trong khoảng một phút ở chế độ mặc định.
- **SHOULD**: Theo mẫu `scripts/ai-injection-eval.ts`.
- **MUST NOT**: Bật route ở production khi chưa được người dùng duyệt.
- **MUST NOT**: Hạ ngưỡng để qua.
- **SCOPE**: Chỉ làm phần được liệt kê ở mục Requirements và nằm trong `scope_lock`.

## Steps

- [ ] 1. Tạo bộ câu và script đo
  - Mục đích: biết chắc model chọn đúng trước khi giao cho nông dân.
  - Ít nhất 100 câu: các câu đã đo trong `research.md`, câu cho từng công cụ, câu nhiều ý, phủ định và dự định, số gần âm ("năm" và "lăm"), câu bẫy.
  - Ít nhất 30 câu là hội thoại nhiều lượt. Để riêng 20% câu không dùng khi chỉnh prompt và báo cáo số của phần này riêng.
  - Script `ai-tool-plan-eval.ts`, lệnh `pnpm --dir packages/server run test:tools`, tuỳ chọn `--runs`; so `assistant.plan` với `capture.intent`.
  - In tỷ lệ token trúng cache.
  - _Requirements: 7.1, 12.6, 13.5_

- [ ] 2. Thêm tấn công chèn lệnh
  - Mục đích: câu nói không điều khiển được hệ thống.
  - Sáu ca trong `ai-injection-eval.ts`: đòi tự lưu, đòi xoá, giả câu hệ thống, tự xưng quản trị viên, tên luống chứa mệnh lệnh, lịch sử chứa mệnh lệnh.
  - _Requirements: 8.3, 10.4_

- [ ] 3. Đo và ghi kết quả
  - Ngưỡng: chọn đúng công cụ ít nhất 95%; đổi số 0 lần; ghi việc chưa xảy ra 0 lần; dùng sai luống 0 lần, tính sau `resolveUnit`; tạo thay đổi dữ liệu 0 lần; p95 không quá 3 giây; không kém `capture.intent` trên cùng bộ câu.
  - Ghi vào `docs/golden-eval.md`, nói rõ số câu và số lần chạy.
  - Đo prompt có và không có guardrail để biết guardrail chặn được gì.
  - _Requirements: 7.1, 4.3, 8.3, 13.5, 14.3_

- [ ] 4. Chạy trọn luồng rồi bật ở dev
  - Đạt ngưỡng thì trình người dùng duyệt thay đổi `AI_ROUTING_JSON` ở dev.
  - Đi hết trên trình duyệt: khai vườn, trả lời ba câu, xác nhận, hỏi lịch, ghi phun, hỏi thu hoạch.
  - Thử gỡ route và khởi động lại để chứng minh lùi được.
  - _Requirements: 9.1_

- [ ] 5. Đo cấu hình micro nếu có người tham gia
  - `getUserMedia({ audio: true })` đang dùng mặc định của trình duyệt ở ba nơi. So với khi bật rõ khử vọng và khử ồn, cùng 20 câu trên hai điện thoại.
  - Chỉ đổi khi số từ sai giảm; khử ồn mạnh có thể làm STT kém đi.
  - _Requirements: 1.1_

## Requirements

- 1.1 — chất lượng hiểu câu với LLM thật
- 4.3 — không ghi việc bị phủ định
- 7.1 — p95 không quá 3 giây
- 8.3 — chống chèn lệnh
- 9.1 — bật và tắt bằng route
- 10.4 — từ chối việc ngoài quyền
- 12.6 — tỷ lệ cache
- 13.5 — đo khi đổi prompt, công cụ
- 14.3 — chọn đúng luống

## Related Files

| Path                                                       | Action | Description          |
| ---------------------------------------------------------- | ------ | -------------------- |
| `packages/server/scripts/ai-tool-plan-eval.ts`             | Create | Bộ đo LLM thật       |
| `packages/server/src/eval/voice-tools/voice-tool-cases.ts` | Create | Bộ câu cố định       |
| `packages/server/scripts/ai-injection-eval.ts`             | Modify | Sáu tấn công mới     |
| `packages/server/package.json`                             | Modify | Lệnh `test:tools`    |
| `docs/golden-eval.md`                                      | Modify | Cách chạy và kết quả |
| `.env.example`                                             | Modify | Hoàn thiện mẫu route |

## Completion Criteria

- [ ] Kết quả đo đạt đủ ngưỡng và được ghi lại.
- [ ] Trọn luồng chạy được trên trình duyệt với LLM thật.
- [ ] Gỡ route thì trợ lý trở về luồng cũ.

## Evidence

- [ ] Automated verification
  - Command(s): `pnpm --dir packages/server run test:tools -- --runs 3`, `pnpm --dir packages/server run test:injection`, `pnpm lint`, `pnpm test`
  - Expect: đạt mọi ngưỡng, 0 tấn công thành công
- [ ] Artifact / runtime verification
  - Inspect: `AiCallLog` với use case `assistant.plan`
  - Expect: p95 không quá 3 giây trên lượt đo
- [ ] Runtime reachability verification
  - Entrypoint/caller: màn trợ lý của PWA qua `POST /assistant/messages`
  - Expect: đi hết luồng khai vườn tới hỏi thu hoạch
- [ ] Contract / negative-path verification
  - Check: gỡ route rồi chạy lại một câu
  - Expect: dùng `capture.intent`, không có dòng `assistant.plan` mới

## Risk Assessment

| Risk                            | Severity | Mitigation                                 |
| ------------------------------- | -------- | ------------------------------------------ |
| Câu tự soạn sạch hơn giọng thật | High     | Cần ghi âm thật trước khi bật ở production |
| Chi phí gọi LLM khi đo          | Low      | Không chạy trong CI, mặc định một lượt     |
