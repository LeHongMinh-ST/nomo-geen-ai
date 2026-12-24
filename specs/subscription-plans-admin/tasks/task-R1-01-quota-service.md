# Task R1-01: QuotaService: trừ, hoàn và xem lượt

**Requirement:** R1 — Gói và hạn mức
**Status:** pending
**Priority:** P1
**Estimated Effort:** M
**Dependencies:** `tasks/task-R0-01-schema-and-config.md`
**Spec:** specs/subscription-plans-admin/

## Context

- **Why**: Cần một nơi duy nhất quyết định hộ còn lượt hay không.
- **Current state**: Chưa có. Có sẵn `shared/clock` và `shared/time/vietnam-time.ts`.
- **Target outcome**: `consume`, `refund`, `snapshot` chạy đúng theo hợp đồng trong `design.md`, kể cả khi gọi đồng thời.

## Constraints

- **MUST**: Đúng chữ ký `QuotaService` trong `design.md`
- **MUST**: Khoá dòng `Household` bằng `SELECT ... FOR UPDATE` trước khi đọc `Subscription` hay `UsageCharge`
- **MUST**: Tính ngày bằng `Clock` và giờ Việt Nam
- **SHOULD**: Đếm trực tiếp trên `UsageCharge`; chỉ mục đã đủ cho quy mô này
- **MUST NOT**: Giữ transaction mở trong lúc gọi model, hoặc đếm từ `AiCallLog`
- **SCOPE**: Chỉ làm phần nêu trong task này và `scope_lock`; không thêm tính năng ngoài phạm vi.

## Steps

- [ ] 1. Hàm thuần tính kỳ trong `domain/period.ts`
  - Mục đích: người dùng mua ngày nào thì lượt làm mới theo ngày đó.
  - `addMonths(startsOn, k)` luôn tính từ `startsOn` gốc và kẹp cuối tháng: 31/01 → 28/02 → 31/03.
  - `currentPeriod(startsOn, today)` trả ngày đầu kỳ và ngày đầu kỳ sau.
  - _Requirements: 1.5_

- [ ] 2. `QuotaService.consume`
  - Thứ tự: công tắc tắt thì trả `allowed: true, charged: false` → khoá hộ → tìm lượt cùng `(kind, ref)` → tìm thuê bao `ACTIVE` có hôm nay nằm trong `startsOn..expiresOn`, không có thì dùng `FREE` → đếm → ghi hoặc từ chối.
  - Gói `FREE` đếm trọn đời các lượt có `subscriptionId = null`; gói trả phí đếm từ đầu kỳ hiện tại.
  - Hạn mức `null` cho qua nhưng vẫn ghi lượt; `0` luôn từ chối.
  - `charged` chỉ là `true` khi chính lần gọi này ghi dòng mới.
  - _Requirements: 1.2, 1.3, 1.4, 1.5, 1.6, 9.2_

- [ ] 3. `refund`, `settle` và `snapshot`
  - `refund` nhận `tx` tuỳ chọn, xoá dòng theo `(kind, ref)`, không có thì bỏ qua.
  - `settle(charge)` chỉ hoàn khi `charged` là `true` và `answered` là `false`.
  - `snapshot` trả gói, thuê bao, lượt đã dùng và `paidThrough` của chuỗi thuê bao nối nhau; `resetsOn` là ngày đầu kỳ sau hoặc `startsOn` của thuê bao nối sau, không có thì `null`.
  - _Requirements: 2.4, 2.7, 4.1_

- [ ] 4. Đăng ký `BillingModule` và viết test
  - Unit cho hàm kỳ; tích hợp cho 20 lệnh `consume` song song khi còn 1 lượt.
  - `EXPLAIN` truy vấn đếm phải dùng chỉ mục `(householdId, kind, subscriptionId, createdAt)`.
  - _Requirements: 9.2, 9.3_

## Requirements

- 1.2–1.6 — quy tắc hạn mức
- 2.4, 2.7 — hoàn lượt
- 9.1–9.3 — công tắc, đồng thời, chỉ mục

## Related Files

| Path                                                                                 | Action | Description         |
| ------------------------------------------------------------------------------------ | ------ | ------------------- |
| `packages/server/src/modules/billing/domain/period.ts`                               | Create | Tính kỳ             |
| `packages/server/src/modules/billing/application/quota.service.ts`                   | Create | Trừ, hoàn, xem      |
| `packages/server/src/modules/billing/billing.module.ts`                              | Create | Xuất `QuotaService` |
| `packages/server/src/modules/billing/domain/__test__/period.spec.ts`                 | Create | Unit                |
| `packages/server/src/modules/billing/application/__test__/quota.integration.spec.ts` | Create | PostgreSQL thật     |
| `packages/server/src/app.module.ts`                                                  | Modify | Đăng ký module      |

## Completion Criteria

- [ ] 20 lệnh song song với 1 lượt còn lại: đúng 1 lệnh được phép
- [ ] Gói trả phí hết hạn: hộ về `FREE` và không được cấp lại lượt miễn phí đã dùng
- [ ] Đổi hạn mức trong DB có hiệu lực ở lần gọi kế tiếp

## Evidence

- [ ] Automated verification
  - Command(s): `pnpm --dir packages/server run typecheck && pnpm --dir packages/server run lint && TEST_DATABASE_URL=<DB có tên chứa "test"> pnpm --dir packages/server exec vitest run src/modules/billing`
  - Expected proof: mọi test đạt, test tích hợp không bị skip
- [ ] Artifact / runtime verification
  - Inspect: bảng `UsageCharge` sau test song song
  - Expect: đúng một dòng
- [ ] Runtime reachability verification
  - Entrypoint/caller: `app.module.ts` đăng ký `BillingModule`
  - Expect: module nạp được; nơi gọi thật nằm ở task R2-01 và R2-02
- [ ] Contract / negative-path verification
  - Check: gọi lại cùng `ref`; hoàn hai lần; hạn mức `0`
  - Expect: không trừ thêm; không lỗi; bị từ chối

## Risk Assessment

| Risk                                           | Severity | Mitigation                                                   |
| ---------------------------------------------- | -------- | ------------------------------------------------------------ |
| Khoá hộ làm chậm yêu cầu song song của cùng hộ | Low      | Transaction ngắn, không gọi mạng bên trong                   |
| Sai ngày do múi giờ                            | High     | Dùng `vietnam-time.ts`, test lúc 23:30 và 00:30 giờ Việt Nam |
