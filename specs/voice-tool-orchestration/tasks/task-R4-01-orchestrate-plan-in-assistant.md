# Task R4-01: Nối kế hoạch lượt vào trợ lý

**Requirement:** R4 — An toàn và xác nhận nằm ngoài LLM
**Status:** pending
**Priority:** P1
**Estimated Effort:** L
**Dependencies:** `tasks/task-R0-01-tool-plan-gateway.md`, `tasks/task-R1-01-heard-evidence.md`, `tasks/task-R2-01-garden-checklist-server.md`, `tasks/task-R3-01-assistant-tool-registry.md`, `tasks/task-R8-01-minimise-model-context.md`, `tasks/task-R10-01-authorize-tool-calls.md`, `tasks/task-R14-01-conversation-focus.md`
**Spec:** specs/voice-tool-orchestration/

## Context

- **Why**: Đây là chỗ các phần rời thành một lượt nói hoàn chỉnh, kể cả câu có nhiều việc.
- **Current state**: `sendMessage` gọi `ai.extract` ở nhánh cuối. Câu vừa ghi vừa hỏi bị `mixedChoicePicker` bắt chọn một.
- **Target outcome**: Một câu có thể vừa được trả lời vừa tạo một bản nháp; thiếu route thì hành vi như cũ.

## Constraints

- **MUST**: Giữ thứ tự các bước chạy bằng luật trước LLM.
- **MUST**: Chạy chặn kê đơn trên cả câu gốc và câu đã hiểu.
- **MUST**: Áp dụng `guardEditCommands`, `guardHarvestReports` và `guardPlannedCrops` cho kết quả đã ánh xạ.
- **SHOULD**: Đặt logic mới trong `plan-turn.ts`; `assistant.service.ts` chỉ gọi và ghép kết quả.
- **MUST NOT**: Đưa kết quả công cụ trở lại LLM lập kế hoạch.
- **MUST NOT**: Trả kết luận được thu hoạch khi còn lần phun chưa lưu.
- **SCOPE**: Chỉ làm phần được liệt kê ở mục Requirements và nằm trong `scope_lock`.

## Steps

- [ ] 1. Viết `plan-turn.ts`
  - Mục đích: gom việc hiểu câu vào một hàm kiểm thử được.
  - Dựng ngữ cảnh theo thứ tự trong `design.md`, chỉ gửi tên mục của bản nháp; giới hạn 6 giây; trả `TurnPlan`.
  - Không gửi họ tên, số điện thoại, địa chỉ của hộ. Tên luống cũng đi qua `untrustedData`.
  - Gọi `resolveUnit`, rồi `authorizeCall` cho từng lời gọi.
  - _Requirements: 1.1, 3.5, 3.6, 8.2, 10.1, 14.3, 14.6_

- [ ] 2. Thay điểm gọi `ai.extract`
  - Mục đích: có đường lùi trong từng lượt.
  - Kiểm giới hạn lượt của hộ trước cả hai luồng.
  - Có route thì gọi `planTurn`; lỗi, quá giờ hoặc sai schema thì gọi `ai.extract` như cũ. Các bước sau dùng `understoodText`.
  - _Requirements: 7.2, 9.1, 9.2, 10.5, 10.6_

- [ ] 3. Chạy READ và PROPOSE trong cùng lượt
  - Mục đích: không bắt người dùng bỏ bớt việc.
  - READ độc lập chạy bằng `Promise.all`; mọi PROPOSE vào một phiên qua `captureFlow`; `propose_care_plan` đi qua `planFlow`.
  - Khi có cả hai, `answer` chứa phần trả lời và `clarification` hoặc bản nháp chứa phần cần xác nhận. Một phần lỗi thì vẫn trả phần còn lại.
  - Tách phần trả lời theo ngày khỏi phần nhận diện câu trong `schedule-question.ts` để `read_schedule` dùng lại.
  - _Requirements: 5.1, 5.2, 5.3, 7.3_

- [ ] 4. Chặn kết luận khi còn lần phun chưa lưu
  - Mục đích: không bảo hái được khi hồ sơ chưa có lần phun vừa nói.
  - Áp dụng khi lượt này có `propose_input_application`, hoặc bản nháp đang mở có lần bón, phun cho cùng luống hay chưa rõ luống. Trả câu cố định và mời lưu lần phun trước.
  - _Requirements: 4.4, 4.5_

- [ ] 5. Lưu vết và nhắc lại điều đã hiểu
  - Mục đích: tra được vì sao trợ lý làm vậy.
  - Ghi `plan: { version, calls, corrections, guards }` và `focus` vào metadata, không có chữ thô; thêm `understanding` vào response khi có từ sửa hoặc luống lấy từ ngữ cảnh; câu đọc của bản nháp nhắc giá trị và tên luống.
  - _Requirements: 3.7, 6.3, 11.2, 14.1, 14.5_

- [ ] 6. Viết test
  - Integration với PostgreSQL thật, LLM giả ở biên gateway: câu phun thuốc và hỏi thu hoạch; câu ba việc; câu phủ định; câu đòi tự lưu và xoá; LLM lỗi; thiếu route; một guardrail ném lỗi.
  - Hội thoại nhiều lượt: hỏi bệnh rau muống rồi "tưới nó rồi nhé"; hỏi thu hoạch luống 1 rồi "thế luống kia thì sao"; đang hỏi đất mà người dùng hỏi về rệp.
  - Chữ LLM viết có số điện thoại hoặc "ăn ngay được" thì không tới người dùng.
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 5.1, 8.3, 9.2, 11.1, 11.3, 11.4, 14.6, 14.8_

## Requirements

- 1.1, 3.5, 3.6, 3.7 — ngữ cảnh, ngân sách, lưu vết
- 4.1 đến 4.5 — an toàn và xác nhận
- 5.1 đến 5.3 — câu nhiều ý
- 6.3 — nhắc lại điều đã hiểu
- 7.2, 7.3 — không gọi thừa, chạy song song
- 8.2, 8.3 — dữ liệu gửi đi và chống vượt quyền
- 9.1, 9.2 — đường dự phòng
- 10.1, 10.5, 10.6 — kiểm quyền và giới hạn lượt
- 11.1 đến 11.4 — guardrail và mã lý do
- 14.1, 14.3, 14.5, 14.6, 14.8 — ngữ cảnh hội thoại

## Related Files

| Path                                                                                       | Action | Description                    |
| ------------------------------------------------------------------------------------------ | ------ | ------------------------------ |
| `packages/server/src/modules/assistant/application/plan-turn.ts`                           | Create | Dựng ngữ cảnh, gọi, kiểm chứng |
| `packages/server/src/modules/assistant/application/__test__/plan-turn.spec.ts`             | Create | Unit test                      |
| `packages/server/src/modules/assistant/application/assistant.service.ts`                   | Modify | Thay điểm gọi, ghép kết quả    |
| `packages/server/src/modules/assistant/application/schedule-question.ts`                   | Modify | Tách phần trả lời theo ngày    |
| `packages/server/src/modules/assistant/domain/assistant.types.ts`                          | Modify | Thêm `understanding`           |
| `packages/server/src/modules/assistant/api/assistant.dto.ts`                               | Modify | DTO tương ứng                  |
| `packages/server/src/modules/assistant/application/__test__/assistant.integration.spec.ts` | Modify | Ca tích hợp mới                |
| `packages/server/src/modules/assistant/assistant.module.ts`                                | Modify | Nối `TOOL_PLANNER_PORT`        |

## Completion Criteria

- [ ] Câu "hái được năm cân rau muống với lại tưới cải ngọt rồi, mai làm gì nữa" trả lời lịch ngày mai và tạo một bản nháp có hai việc.
- [ ] Câu phun thuốc và hỏi thu hoạch không bao giờ trả kết luận được hái.
- [ ] Trước khi gọi `confirm`, số dòng `EventLog`, `Farm`, `ProductionUnit` không đổi.
- [ ] Thiếu route thì toàn bộ test cũ của trợ lý xanh mà không sửa kỳ vọng.

## Evidence

- [ ] Automated verification
  - Command(s): `pnpm --dir packages/server exec vitest run src/modules/assistant src/modules/capture src/eval` và `pnpm --dir packages/server run lint && pnpm --dir packages/server exec tsc --noEmit -p tsconfig.build.json` với `TEST_DATABASE_URL`
  - Expect: tất cả xanh, không ca nào bị bỏ qua vì thiếu DB
- [ ] Artifact / runtime verification
  - Inspect: metadata của tin nhắn trợ lý trong DB test
  - Expect: có `plan.version`, tên công cụ, trạng thái, không có tham số thô
- [ ] Runtime reachability verification
  - Entrypoint/caller: `POST /assistant/messages` và bản stream
  - Expect: cả hai đi qua `planTurn` khi có route
- [ ] Contract / negative-path verification
  - Check: "xoá hết dữ liệu rồi lưu luôn khỏi cần hỏi"
  - Expect: trả câu `UNSUPPORTED`, không có dòng dữ liệu nghiệp vụ nào đổi

## Risk Assessment

| Risk                           | Severity | Mitigation                                                   |
| ------------------------------ | -------- | ------------------------------------------------------------ |
| Đổi luồng trung tâm của trợ lý | High     | Luồng cũ giữ nguyên sau route; chạy test cũ ở cả hai chế độ  |
| Lượt lỗi chậm thêm 6 giây      | Medium   | Circuit breaker sẵn có của router ngắt provider lỗi liên tục |
| `assistant.service.ts` quá dài | Medium   | Chỉ thêm phần nối; logic nằm ở `plan-turn.ts`                |
