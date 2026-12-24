# Task R2-01: Trừ lượt hỏi AI

**Requirement:** R2 — Trừ lượt
**Status:** pending
**Priority:** P1
**Estimated Effort:** M
**Dependencies:** `tasks/task-R1-01-quota-service.md`
**Spec:** specs/subscription-plans-admin/

## Context

- **Why**: Câu trả lời do model viết là phần tốn tiền nhất.
- **Current state**: `AdvisoryService.generateAnswer` là nơi duy nhất gọi `llm.generateAnswer`; `AssistantService` có 8 chỗ gọi `advisoryWithDraftReminder`.
- **Target outcome**: Mỗi lượt trợ lý có gọi model bị trừ đúng một lần, kể cả khi gửi lại; hết lượt thì nhận câu cố định kèm `quota` ở mọi nhánh.

## Constraints

- **MUST**: Trừ ngay trước `llm.generateAnswer`, sau luật an toàn và bộ nhớ đệm
- **MUST**: Tiêm `QuotaService` bằng `@Optional()` để bộ đo offline trong `src/eval/golden` vẫn chạy
- **SHOULD**: Dùng lại cách trả lời của `RATE_LIMITED_ANSWER`
- **MUST NOT**: Trả lỗi HTTP cho cả tin nhắn, hoặc trừ lượt ở `sendMessage`
- **SCOPE**: Chỉ làm phần nêu trong task này và `scope_lock`; không thêm tính năng ngoài phạm vi.

## Steps

- [ ] 1. Trừ trong `advisory.service.ts`
  - Đầu vào thêm `charge: TurnCharge`; ngay trước `llm.generateAnswer` gọi `consume({ kind: "QUESTION", ref: charge.ref })` và gán `charge.charged` nếu lần này ghi dòng mới.
  - Hết lượt thì trả câu cố định, `answerKind: "FALLBACK"`, kèm `quota`; không gọi `recordNoAnswer`.
  - Đặt `charge.answered = true` khi đã gửi phần hiện dần đầu tiên, hoặc khi câu của model qua `validateGroundedAnswer`. Xét trước đoạn thay bằng `nonChemicalSteps`: câu soạn sẵn không tính là model đã trả lời.
  - `ask()` tạo `TurnCharge` với UUID, gọi `settle` trong `finally`; `response()` trả thêm `quota`.
  - _Requirements: 2.1, 2.3, 2.4, 2.8_

- [ ] 2. Tạo mã lượt và kết toán trong `assistant.service.ts`
  - Mục đích: một lượt rẽ nhiều nhánh, hoặc gửi lại khi rớt mạng, vẫn chỉ mất một lượt.
  - `ref` là SHA-256 của `conversationId`, `clientMessageId` và nội dung câu hỏi; không có `clientMessageId` thì dùng UUID. Có nội dung câu hỏi trong mã để không gửi nhiều câu khác nhau dưới một `clientMessageId`.
  - Truyền cùng một `TurnCharge` tới mọi chỗ gọi `advisoryWithDraftReminder`; `sendMessage` gọi `settle` một lần trong `finally`.
  - _Requirements: 2.2, 2.4_

- [ ] 3. Giữ `quota` ở mọi chỗ dựng lại câu trả lời
  - `advisoryCore` chuyển tiếp `quota`; `AssistantAnswer` thêm `quota?: QuotaState`.
  - `tryPlanTurn` gộp nhiều kết quả đọc bằng `Promise.all` rồi dựng `answer` mới: có `quota` ở bất kỳ kết quả nào thì gắn vào câu gộp, và chỉ giữ một câu hết lượt. Đây là đường hỏi chính trên production.
  - Nhánh tư vấn sản phẩm, khai báo cây trồng, lập lịch trả nguyên câu hết lượt khi có `quota`.
  - Câu đã lưu mở lại từ lịch sử vẫn còn `quota`.
  - _Requirements: 2.8, 2.10_

- [ ] 4. Câu chữ hết lượt
  - Dùng hai câu trong bảng Error Handling của `design.md`; đọc được thành tiếng, không chứa ký hiệu.
  - _Requirements: 2.8_

- [ ] 5. Test
  - Tích hợp: trừ một lượt; câu chào, nhật ký, an toàn, bộ nhớ đệm không trừ; model lỗi thì hoàn; đã hiện dần rồi bị loại thì không hoàn.
  - Planner giả trả hai `search_knowledge` chạy song song: một lỗi, một trả lời được thì vẫn mất đúng một lượt; hết lượt thì có `quota` và chỉ một câu hết lượt.
  - Hai `sendMessage` song song cùng `clientMessageId` khi còn một lượt: một dòng `UsageCharge`, không lần nào trả câu hết lượt.
  - Test cũ dùng một tài khoản cho nhiều câu hỏi giữ nguyên với `QUOTA_ENFORCED=false`.
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.10_

## Requirements

- 2.1–2.4 — trừ và hoàn
- 2.8 — câu hết lượt
- 2.10 — phần không bị chặn

## Related Files

| Path                                                                                           | Action | Description                             |
| ---------------------------------------------------------------------------------------------- | ------ | --------------------------------------- |
| `packages/server/src/modules/advisory/application/advisory.service.ts`                         | Modify | Trừ, hoàn                               |
| `packages/server/src/modules/advisory/advisory.module.ts`                                      | Modify | Import `BillingModule`                  |
| `packages/server/src/modules/assistant/application/assistant.service.ts`                       | Modify | Tạo `TurnCharge`, kết toán, giữ `quota` |
| `packages/server/src/modules/assistant/domain/assistant.types.ts`                              | Modify | `AssistantAnswer.quota`                 |
| `packages/server/src/modules/advisory/application/__test__/advisory-quota.integration.spec.ts` | Create | Trừ, hoàn                               |
| `packages/server/src/modules/assistant/application/__test__/assistant.integration.spec.ts`     | Modify | Lượt nhiều nhánh                        |

## Completion Criteria

- [ ] Hết lượt thì `llm.generateAnswer` không được gọi
- [ ] Gửi lại cùng tin nhắn khi lần đầu chưa xong không làm mất câu trả lời thật
- [ ] Hết lượt vẫn ghi được nhật ký và lưu được bản nháp đang mở
- [ ] Bộ đo golden vẫn chạy với kết quả không đổi

## Evidence

- [ ] Automated verification
  - Command(s): `pnpm --dir packages/server run typecheck && pnpm --dir packages/server run lint && TEST_DATABASE_URL=<DB có tên chứa "test"> pnpm --dir packages/server exec vitest run src/modules/advisory src/modules/assistant && pnpm --dir packages/server run test:eval`
  - Expected proof: mọi test đạt
- [ ] Artifact / runtime verification
  - Inspect: phản hồi `POST /api/v1/assistant/messages` khi hết lượt
  - Expect: `answer.answerKind = FALLBACK` và có `answer.quota.kind = QUESTION`
- [ ] Runtime reachability verification
  - Entrypoint/caller: `POST /assistant/messages` và `POST /advisory/questions`
  - Expect: cả hai đi qua điểm trừ
- [ ] Contract / negative-path verification
  - Check: nhánh tư vấn sản phẩm khi hết lượt
  - Expect: trả câu hết lượt, không trả "Mình chưa biết sản phẩm"

## Risk Assessment

| Risk                                                                | Severity | Mitigation                                     |
| ------------------------------------------------------------------- | -------- | ---------------------------------------------- |
| File `assistant.service.ts` rất lớn, dễ sót nhánh                   | High     | Chỉ thêm tham số; xem `git diff` trước khi sửa |
| Tiến trình bị dừng sau khi trừ, trước khi `settle` thì mất một lượt | Low      | Gửi lại cùng tin nhắn không bị trừ thêm        |
