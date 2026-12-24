# Task R4-02: Màn "Gói của tôi" và nút "Xem gói"

**Requirement:** R4 — Mua gói
**Status:** pending
**Priority:** P1
**Estimated Effort:** M
**Dependencies:** `tasks/task-R2-01-charge-questions.md`, `tasks/task-R2-02-charge-scans.md`, `tasks/task-R3-01-ai-daily-cap.md`, `tasks/task-R4-01-billing-api.md`
**Spec:** specs/subscription-plans-admin/

## Context

- **Why**: Người dùng hết lượt cần biết vì sao và làm gì tiếp.
- **Current state**: `AccountLinks.svelte` có Cài đặt, Hỗ trợ, Đăng xuất. `errors.ts` hiện 429 là "Bạn thao tác quá nhanh".
- **Target outcome**: Xem gói, xem lượt, đặt mua tại `/profile/plan`; hết lượt ở trợ lý hay quét ảnh đều có nút tới đó.

## Constraints

- **MUST**: Dùng Design System v2 và component sẵn có của PWA
- **MUST**: Câu hết lượt phải nói rõ hết lượt gì và ngày có lượt mới nếu có
- **SHOULD**: Dùng `ProgressBar`, `Card`, `EmptyState`, `ErrorState` sẵn có
- **MUST NOT**: Chặn cả màn trợ lý hoặc nút ghi nhật ký khi hết lượt
- **SCOPE**: Chỉ làm phần nêu trong task này và `scope_lock`; không thêm tính năng ngoài phạm vi.

## Steps

- [ ] 1. Feature `billing` và route `/profile/plan`
  - Hiện gói, ngày hết hạn, lượt đã dùng; ẩn thanh lượt khi `enforced = false`.
  - Chọn gói, số tháng → ngày bắt đầu dự kiến và cảnh báo mất phần còn lại nếu đổi gói → số tiền, thông tin ngân hàng, nút chép số tài khoản và nội dung → "Tôi đã chuyển khoản".
  - Có `PENDING` thì hiện "Đang chờ duyệt". `payment` là `null` thì hiện cách liên hệ hỗ trợ.
  - Đã gia hạn thì hiện "Đã trả đến {paidThrough}". Có `lastDecision` thì hiện lý do và số hỗ trợ sẵn có trong `kernel/support.ts`.
  - _Requirements: 4.1, 4.2, 4.3, 4.7, 4.8, 4.9_

- [ ] 2. Lối vào từ hồ sơ
  - Thêm dòng "Gói của tôi" vào `AccountLinks.svelte`.
  - _Requirements: 4.1_

- [ ] 3. Gửi lại không mất lượt ở câu đầu tiên
  - PWA tạo hội thoại bằng `createAdvisoryConversation` trước câu đầu, như luồng quét ảnh đang làm, để câu đầu cũng có `clientMessageId`.
  - _Requirements: 2.2_

- [ ] 4. Trạng thái hết lượt trong trợ lý và quét ảnh
  - Tin nhắn có `answer.quota` hiện nút "Xem gói"; `answerDataFromParts` và `AiAnswerData` phải giữ trường này, cả khi mở lại hội thoại cũ.
  - Lỗi `QUOTA_EXCEEDED` ở thẻ chẩn đoán hiện câu hết lượt quét và nút "Xem gói", không hiện nút thử lại.
  - Ảnh chờ gửi khi mất mạng rồi gặp 402: hàng đợi lưu thêm `lastErrorCode`; thẻ hiện câu hết lượt, nút "Xem gói" và nút "Gửi lại" để dùng sau khi mua.
  - Thêm câu cho `AI_DAILY_LIMIT` trong `errors.ts` (ưu tiên hơn câu mặc định của 429) và trong `diagnosisErrorMessages`, không kèm nút thử lại.
  - _Requirements: 4.6, 2.8, 2.9, 3.1_

- [ ] 5. Test
  - Component: còn lượt, hết lượt, chờ duyệt, chưa cấu hình ngân hàng, lỗi mạng.
  - Kiểm hình 390×844 ở cỡ chữ lớn nhất.
  - _Requirements: 4.1, 4.2, 4.3, 4.6, 4.7, 4.8, 4.9_

## Requirements

- 4.1–4.3, 4.6–4.9 — màn gói
- 2.2 — gửi lại câu đầu
- 2.8, 2.9 — hiện trạng thái hết lượt

## Related Files

| Path                                                                          | Action | Description                                             |
| ----------------------------------------------------------------------------- | ------ | ------------------------------------------------------- |
| `packages/pwa/src/lib/features/billing/`                                      | Create | `index.ts`, `components/PlanScreen.svelte`, `__test__/` |
| `packages/pwa/src/routes/profile/plan/+page.svelte`                           | Create | Route                                                   |
| `packages/pwa/src/lib/kernel/api/client.ts`                                   | Modify | Ba lời gọi `/billing`                                   |
| `packages/pwa/src/lib/kernel/api/types.ts`                                    | Modify | Kiểu dữ liệu                                            |
| `packages/pwa/src/lib/kernel/api/errors.ts`                                   | Modify | Câu lỗi                                                 |
| `packages/pwa/src/lib/features/farm/components/AccountLinks.svelte`           | Modify | Lối vào                                                 |
| `packages/pwa/src/lib/features/assistant/components/AiAnswerCard.svelte`      | Modify | Nút "Xem gói"                                           |
| `packages/pwa/src/lib/features/ai-center/ai-center-controller.svelte.ts`      | Modify | Hết lượt quét                                           |
| `packages/pwa/src/lib/features/ai-center/components/DiagnosisTurnCard.svelte` | Modify | Nút "Xem gói"                                           |
| `packages/pwa/src/lib/features/ai-center/assistant-conversation.ts`           | Modify | Giữ `quota`                                             |
| `packages/pwa/src/lib/features/assistant/types.ts`                            | Modify | `AiAnswerData.quota`                                    |
| `packages/pwa/src/lib/features/ai-center/diagnosis-in-conversation.ts`        | Modify | Thẻ chờ gửi có mã lỗi                                   |
| `packages/pwa/src/lib/features/diagnosis/constants.ts`                        | Modify | Câu chạm trần                                           |
| `packages/pwa/src/lib/offline/outbox.svelte.ts`                               | Modify | Lưu `lastErrorCode`                                     |
| `packages/pwa/src/lib/offline/outbox-model.ts`                                | Modify | Trường mới                                              |

## Completion Criteria

- [ ] Từ câu hết lượt tới màn gói chỉ một lần chạm
- [ ] Mọi trạng thái đều có lối ra, không có màn trống

## Evidence

- [ ] Automated verification
  - Command(s): `pnpm --dir packages/pwa run check && pnpm --dir packages/pwa run check:structure && pnpm --dir packages/pwa run lint && pnpm --dir packages/pwa run test && pnpm --dir packages/pwa run build`
  - Expected proof: thoát mã 0, ngân sách bundle đạt
- [ ] Artifact / runtime verification
  - Inspect: `/profile/plan` ở 390×844
  - Expect: không tràn ngang, chữ không bị cắt
- [ ] Runtime reachability verification
  - Entrypoint/caller: `AccountLinks.svelte`, `AiAnswerCard.svelte`, `DiagnosisTurnCard.svelte`
  - Expect: cả ba dẫn tới `/profile/plan`
- [ ] Contract / negative-path verification
  - Check: mất mạng khi bấm "Tôi đã chuyển khoản"
  - Expect: báo lỗi, giữ lựa chọn, bấm lại được

## Risk Assessment

| Risk                                        | Severity | Mitigation                              |
| ------------------------------------------- | -------- | --------------------------------------- |
| Người dùng tưởng đã có gói ngay sau khi bấm | Medium   | Ghi rõ "Đang chờ duyệt" và cách liên hệ |
