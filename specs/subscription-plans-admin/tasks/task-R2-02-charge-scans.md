# Task R2-02: Trừ lượt quét ảnh

**Requirement:** R2 — Trừ lượt
**Status:** pending
**Priority:** P1
**Estimated Effort:** S
**Dependencies:** `tasks/task-R1-01-quota-service.md`
**Spec:** specs/subscription-plans-admin/

## Context

- **Why**: Mỗi ca quét gọi model xem ảnh.
- **Current state**: `DiagnosisService.createCase` tạo ca và outbox trong một transaction; `diagnosis-analysis.handler.ts` đặt `FAILED` ở hai chỗ.
- **Target outcome**: Ca mới trừ một lượt; gửi lại không trừ; phân tích lỗi hoặc phải chụp lại thì hoàn.

## Constraints

- **MUST**: Gọi `consume` bằng cùng `tx` với lệnh tạo ca
- **MUST**: Lỗi hết lượt là HTTP 402, mã `QUOTA_EXCEEDED`, `details` theo `QuotaState`
- **SHOULD**: Dùng `caseId` làm `ref`
- **MUST NOT**: Trừ lượt cho ca bị từ chối ngay bởi bộ kiểm chất lượng ảnh
- **SCOPE**: Chỉ làm phần nêu trong task này và `scope_lock`; không thêm tính năng ngoài phạm vi.

## Steps

- [ ] 1. Thêm lỗi 402 vào `domain-error.ts`
  - Hàm `paymentRequired(code, message, details)` theo mẫu các hàm sẵn có.
  - _Requirements: 2.9_

- [ ] 2. Trừ trong transaction của `createCase`
  - Mục đích: không có ca nào được phân tích mà chưa trừ lượt, và ngược lại.
  - Trừ sau khi tạo ca trong `tx`; bị từ chối thì ném lỗi để cả transaction lùi lại.
  - Yêu cầu gửi lại được `createOrReplay` trả về trước nên không trừ.
  - _Requirements: 2.5, 2.6, 2.7, 2.9_

- [ ] 3. Hoàn lượt trong cùng transaction với việc đổi trạng thái
  - Mục đích: handler bỏ qua ca không còn `ANALYZING`, nên nếu hoàn ở lệnh riêng mà lỗi thì lượt mất vĩnh viễn.
  - `setStatus` nhận thêm `tx`; hai chỗ đặt `FAILED` chạy `setStatus` và `refund("SCAN", caseId, tx)` trong một `$transaction`.
  - Kết quả `NEEDS_RETAKE`: gọi `refund` trong transaction `completeCase` sẵn có.
  - `QuotaService` ở handler cũng là `@Optional()` vì nhiều test dựng handler bằng tay.
  - _Requirements: 2.7_

- [ ] 4. Test
  - Tích hợp: hết lượt không để lại ca hay outbox; hai yêu cầu cùng `idempotencyKey` chạy song song chỉ trừ một.
  - `refund` ném lỗi thì ca vẫn `ANALYZING`; giao lại sự kiện thì hoàn được. `NEEDS_RETAKE` được hoàn.
  - _Requirements: 2.5, 2.6, 2.7, 2.9_

## Requirements

- 2.5–2.7 — trừ và hoàn
- 2.9 — lỗi 402

## Related Files

| Path                                                                                             | Action | Description            |
| ------------------------------------------------------------------------------------------------ | ------ | ---------------------- |
| `packages/server/src/shared/errors/domain-error.ts`                                              | Modify | Lỗi 402                |
| `packages/server/src/modules/diagnosis/application/diagnosis.service.ts`                         | Modify | Trừ lượt               |
| `packages/server/src/modules/diagnosis/application/diagnosis-analysis.handler.ts`                | Modify | Hoàn lượt              |
| `packages/server/src/modules/diagnosis/domain/diagnosis.repository.ts`                           | Modify | `setStatus` nhận `tx`  |
| `packages/server/src/modules/diagnosis/infrastructure/prisma-diagnosis.repository.ts`            | Modify | `setStatus` nhận `tx`  |
| `packages/server/src/modules/diagnosis/diagnosis.module.ts`                                      | Modify | Import `BillingModule` |
| `packages/server/src/modules/diagnosis/application/__test__/diagnosis-quota.integration.spec.ts` | Create | Test tích hợp          |

## Completion Criteria

- [ ] Hết lượt: HTTP 402, không có dòng mới ở `DiagnosisCase` và outbox
- [ ] Phân tích `FAILED` hoặc `NEEDS_RETAKE`: số lượt đã dùng giảm về như trước

## Evidence

- [ ] Automated verification
  - Command(s): `pnpm --dir packages/server run typecheck && pnpm --dir packages/server run lint && TEST_DATABASE_URL=<DB có tên chứa "test"> pnpm --dir packages/server exec vitest run src/modules/diagnosis`
  - Expected proof: mọi test đạt
- [ ] Artifact / runtime verification
  - Inspect: bảng `UsageCharge` với `kind = SCAN`
  - Expect: `ref` bằng `DiagnosisCase.id`
- [ ] Runtime reachability verification
  - Entrypoint/caller: `POST /api/v1/diagnosis/cases` và handler `diagnosis.analysis.requested`
  - Expect: cả trừ và hoàn chạy từ đường thật
- [ ] Contract / negative-path verification
  - Check: ảnh mờ bị từ chối ngay; gửi lại cùng khoá
  - Expect: không có dòng `UsageCharge` mới

## Risk Assessment

| Risk                                                               | Severity | Mitigation                                              |
| ------------------------------------------------------------------ | -------- | ------------------------------------------------------- |
| Gửi ảnh mờ liên tục để dùng AI miễn phí                            | Low      | Mỗi ảnh tốn 21–51đ và bị trần 200 lời gọi mỗi ngày chặn |
| Transaction lùi lại nhưng `createOrReplay` hiểu nhầm là trùng khoá | Medium   | Test nhánh lỗi 402 qua `createOrReplay`                 |
