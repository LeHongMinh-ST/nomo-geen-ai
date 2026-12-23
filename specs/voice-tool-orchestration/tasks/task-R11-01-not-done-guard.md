# Task R11-01: Không ghi việc chưa xảy ra

**Requirement:** R11 — Guardrail nhiều lớp, cùng R4
**Status:** pending
**Priority:** P1
**Estimated Effort:** S
**Dependencies:** none
**Spec:** specs/voice-tool-orchestration/

## Context

- **Why**: Câu "chiều nay tôi sẽ bón phân" hiện bị hiểu là đã bón, tin cậy 0,90, vượt ngưỡng tự xử lý 0,85. Câu "hôm nay tôi không tưới" bị hiểu là đã tưới, tin cậy 0,86.
- **Current state**: `AiGatewayService.extract` có `guardEditCommands` và `guardHarvestReports`, chưa có luật cho phủ định và dự định.
- **Target outcome**: Một luật dùng chung; luồng hiện tại được sửa ngay, không cần bật function calling.

## Constraints

- **MUST**: Xét trên chữ có dấu và chỉ trong mệnh đề chứa việc đó.
- **MUST**: Chỉ bỏ `log_care_event`, `record_input_application`, `record_harvest`.
- **SHOULD**: Theo khuôn của `harvest-guard.ts`; đọc ngày bằng `parseVietnameseDate`.
- **MUST NOT**: Bỏ `create_crop_planting`, `reschedule_care_task` hoặc ngày dự kiến trồng.
- **MUST NOT**: Bỏ việc đã làm khi câu có thêm một việc dự định.
- **SCOPE**: Chỉ làm phần được liệt kê ở mục Requirements và nằm trong `scope_lock`.

## Steps

- [ ] 1. Viết test tái hiện lỗi trước
  - Bỏ: "hôm nay tôi không tưới luống rau muống", "chiều nay tôi sẽ bón phân cho rau muống", "mai tôi định phun thuốc", "hôm qua định tưới nhưng mưa nên thôi", "chưa làm cỏ luống một".
  - Giữ: "chỉ làm cỏ chứ không tưới" giữ làm cỏ; "tưới rồi, mai bón" giữ tưới; "tưới chưa?"; "đúng rồi, đã tưới"; "tuần sau tôi trồng cà chua".
  - _Requirements: 4.3_

- [ ] 2. Viết `saidNotDone` và `guardNotDone`
  - `saidNotDone(clause)` đặt ở `shared/text` để assistant dùng lại; `guardNotDone(text, result)` đặt cạnh các guard khác.
  - Không còn việc nào thì trả `uncertain`, như cách `guardEditCommands` đang làm.
  - _Requirements: 4.3, 11.1_

- [ ] 3. Nối vào `AiGatewayService.extract` và câu trả lời
  - Người dùng nghe "Việc này chưa làm nên mình chưa ghi", không phải câu hỏi chung chung.
  - _Requirements: 4.3, 11.4_

## Requirements

- 4.3 — không ghi việc chưa xảy ra, ở cả hai luồng
- 11.1, 11.4 — guardrail sau LLM, lỗi thì chặn

## Related Files

| Path                                                                                       | Action | Description                      |
| ------------------------------------------------------------------------------------------ | ------ | -------------------------------- |
| `packages/server/src/shared/text/not-done.ts`                                              | Create | `saidNotDone`                    |
| `packages/server/src/shared/text/__test__/not-done.spec.ts`                                | Create | Test từng câu                    |
| `packages/server/src/modules/ai-gateway/domain/not-done-guard.ts`                          | Create | `guardNotDone`                   |
| `packages/server/src/modules/ai-gateway/domain/__test__/not-done-guard.spec.ts`            | Create | Unit test                        |
| `packages/server/src/modules/ai-gateway/application/ai-gateway.service.ts`                 | Modify | Gọi guard                        |
| `packages/server/src/modules/assistant/application/assistant.service.ts`                   | Modify | Câu trả lời khi chưa ghi         |
| `packages/server/src/modules/assistant/application/__test__/assistant.integration.spec.ts` | Modify | Từ câu nói tới không có bản nháp |

## Completion Criteria

- [ ] Mọi câu ở bước 1 cho kết quả đúng.
- [ ] Câu phủ định và câu dự định không tạo `CaptureSession` nào.

## Evidence

- [ ] Automated verification
  - Command(s): `pnpm --dir packages/server exec vitest run src/shared/text src/modules/ai-gateway src/modules/assistant src/eval` với `TEST_DATABASE_URL`, và `pnpm --dir packages/server run lint && pnpm --dir packages/server exec tsc --noEmit -p tsconfig.build.json`
  - Expect: test mới đỏ trước khi sửa, xanh sau khi sửa; test cũ xanh
- [ ] Artifact / runtime verification
  - Inspect: phản hồi của `/assistant/messages` với câu "chiều nay tôi sẽ bón phân cho rau muống", LLM thật ở dev
  - Expect: không có bản nháp, có câu nói rõ chưa ghi
- [ ] Runtime reachability verification
  - Entrypoint/caller: `POST /assistant/messages` → `AiGatewayService.extract`
  - Expect: guard chạy ở luồng đang bật, không cần route mới
- [ ] Contract / negative-path verification
  - Check: câu vừa ghi vừa dự định
  - Expect: giữ việc đã làm, bỏ việc dự định

## Risk Assessment

| Risk                            | Severity | Mitigation                                                 |
| ------------------------------- | -------- | ---------------------------------------------------------- |
| Bỏ nhầm việc đã làm             | High     | Xét theo mệnh đề; có test cho cả hai chiều                 |
| "Mai" là tên người hoặc cây mai | Low      | Chỉ tính khi `parseVietnameseDate` đọc ra ngày sau hôm nay |
