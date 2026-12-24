# Task R6-01: API admin cho gói, thuê bao và hộ

**Requirement:** R6 — Vận hành trong admin
**Status:** pending
**Priority:** P1
**Estimated Effort:** L
**Dependencies:** `tasks/task-R4-01-billing-api.md`, `tasks/task-R5-01-admin-auth.md`
**Spec:** specs/subscription-plans-admin/

## Context

- **Why**: Admin cần duyệt tiền, sửa gói và tra cứu hộ mà không vào DB.
- **Current state**: `SubscriptionService` mới có phần gửi yêu cầu; `@AdminOnly()` có từ task R5-01.
- **Target outcome**: Mọi route `/admin/{plans,subscriptions,households}` chạy đúng `design.md`.

## Constraints

- **MUST**: Mỗi controller gắn `@AdminOnly()` ở cấp class
- **MUST**: Duyệt, gán, gỡ chạy trong transaction đã khoá `Household`
- **MUST**: Ghi `decidedById`, `decidedAt`, `amountVnd`, `note`; khi gỡ ghi vào `canceledById`, `canceledAt`, `cancelNote`, không đụng bộ trước
- **SHOULD**: Dùng chung một hàm bắt đầu thuê bao cho duyệt và gán trực tiếp
- **MUST NOT**: Xoá cứng gói hay thuê bao; tự hoàn tiền phần còn lại khi đổi gói
- **SCOPE**: Chỉ làm phần nêu trong task này và `scope_lock`; không thêm tính năng ngoài phạm vi.

## Steps

- [ ] 1. Quy tắc kích hoạt trong `SubscriptionService`
  - `approve` và `assign` dùng `startPreview` của task R4-01, tính lại trong transaction.
  - `approve` nhận `planId`, `months`, `priceVnd` admin đang thấy; khác DB thì trả 409 `SUBSCRIPTION_CHANGED`.
  - `assign` trả 409 `HOUSEHOLD_HAS_PENDING` khi hộ còn yêu cầu chờ duyệt, để không cấp hai lần cho một lần trả.
  - `cancel` gỡ luôn các thuê bao nối sau.
  - `reject` và `cancel` bắt buộc `note`; `amountVnd` nguyên không âm.
  - Duyệt gói đã ngưng bán trả 409 `PLAN_NOT_FOR_SALE`.
  - _Requirements: 6.2, 6.3, 6.4, 6.5, 6.6, 6.11, 6.12, 6.13, 8.2_

- [ ] 2. Quản lý gói
  - Mã khớp `^[A-Z0-9][A-Z0-9-]{1,29}$`, không nằm trong DTO sửa.
  - `FREE`: chỉ sửa được tên, mô tả, hạn mức; đổi giá hoặc trạng thái trả 409 `FREE_PLAN_LOCKED`.
  - Ngưng bán không đụng thuê bao đang dùng.
  - Mỗi lần sửa ghi log có cấu trúc: mã admin, giá trị cũ, giá trị mới.
  - _Requirements: 6.7, 6.8, 6.9, 1.6, 8.6_

- [ ] 3. Danh sách thuê bao và hộ
  - `view=attention` là thuê bao cuối cùng của hộ, hết hạn trong 14 ngày tới hoặc đã quá hạn không quá 14 ngày. Lọc được theo `planId`.
  - Mỗi yêu cầu chờ duyệt kèm ngày và số tiền của lần duyệt gần nhất của hộ.
  - Tìm hộ theo tên, SĐT, email hoặc mã chuyển khoản; phân trang tối đa 50.
  - Chỉ trả trường cần hiện, không trả vị trí hay hồ sơ hộ.
  - `http-exception.filter.ts` bỏ phần sau dấu `?` trước khi ghi log, vì ô tìm kiếm chứa SĐT và email.
  - _Requirements: 6.1, 6.10, 8.3_

- [ ] 4. Test
  - Hai lệnh duyệt đồng thời: một thành công, một 409.
  - Người dùng sửa yêu cầu giữa lúc admin xem và duyệt: 409, dữ liệu không đổi.
  - Gia hạn khi còn lượt, mua lại khi hết lượt, gói 3 tháng hết lượt ở tháng đầu, đổi gói, gán khi đang có `PENDING`, gỡ khi có thuê bao nối sau.
  - Lỗi 500 khi tìm hộ không làm lộ nội dung tìm trong log.
  - _Requirements: 6.2, 6.3, 6.4, 6.5, 6.11, 6.12, 6.13, 8.3_

## Requirements

- 6.1–6.13 — vận hành
- 1.6 — hạn mức mới có hiệu lực ngay
- 8.2, 8.3, 8.6 — dấu vết và log

## Related Files

| Path                                                                                 | Action | Description             |
| ------------------------------------------------------------------------------------ | ------ | ----------------------- |
| `packages/server/src/modules/billing/application/subscription.service.ts`            | Modify | Duyệt, từ chối, gán, gỡ |
| `packages/server/src/modules/billing/application/plan.service.ts`                    | Create | Quản lý gói             |
| `packages/server/src/modules/billing/application/admin-household.query.ts`           | Create | Tìm hộ và lượt          |
| `packages/server/src/modules/billing/api/admin-billing.controller.ts`                | Create | API admin               |
| `packages/server/src/modules/billing/api/admin-billing.dto.ts`                       | Create | DTO                     |
| `packages/server/src/modules/billing/billing.module.ts`                              | Modify | Đăng ký                 |
| `packages/server/src/shared/errors/http-exception.filter.ts`                         | Modify | Bỏ query khỏi log       |
| `packages/server/src/modules/billing/api/__test__/admin-billing.integration.spec.ts` | Create | Test                    |

## Completion Criteria

- [ ] Duyệt xong thì `GET /billing/me` của hộ đó trả gói mới ngay
- [ ] Hai admin duyệt cùng lúc chỉ tạo một kỳ
- [ ] Mua lại khi hết lượt thì hỏi được ngay, và không mất tháng nào đã trả mà chưa tới

## Evidence

- [ ] Automated verification
  - Command(s): `pnpm --dir packages/server run typecheck && pnpm --dir packages/server run lint && TEST_DATABASE_URL=<DB có tên chứa "test"> pnpm --dir packages/server exec vitest run src/modules/billing`
  - Expected proof: mọi test đạt
- [ ] Artifact / runtime verification
  - Inspect: dòng `Subscription` sau khi duyệt
  - Expect: đủ admin, thời điểm, số tiền, hai ngày
- [ ] Runtime reachability verification
  - Entrypoint/caller: `/api/v1/admin/{plans,subscriptions,households}`
  - Expect: có trong bảng route; UI dùng ở task R7-02
- [ ] Contract / negative-path verification
  - Check: token nông hộ và token `EDITOR` gọi từng route; duyệt hai lần
  - Expect: 401 và 403; 409 và dữ liệu không đổi

## Risk Assessment

| Risk                          | Severity | Mitigation                                                     |
| ----------------------------- | -------- | -------------------------------------------------------------- |
| Admin gán nhầm hộ             | Medium   | Lưu lịch sử, có lệnh gỡ; UI hiện tên và SĐT trước khi xác nhận |
| Tìm hộ chậm khi nhiều dữ liệu | Low      | Phân trang; thêm chỉ mục khi đo thấy chậm                      |
