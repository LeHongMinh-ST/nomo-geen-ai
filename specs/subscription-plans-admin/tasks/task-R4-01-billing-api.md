# Task R4-01: API gói cho nông hộ

**Requirement:** R4 — Mua gói
**Status:** pending
**Priority:** P1
**Estimated Effort:** M
**Dependencies:** `tasks/task-R1-01-quota-service.md`
**Spec:** specs/subscription-plans-admin/

## Context

- **Why**: PWA cần biết hộ còn bao nhiêu lượt và gửi yêu cầu mua.
- **Current state**: Chưa có route `/billing`.
- **Target outcome**: Ba route `/billing/*` chạy đúng hợp đồng trong `design.md`.

## Constraints

- **MUST**: Lấy hộ từ token, không nhận `householdId`
- **MUST**: `startPreview(household, plan)` là hàm duy nhất tính ngày bắt đầu; task R6-01 dùng lại nó khi duyệt
- **MUST**: `priceVnd` lưu theo giá lúc gửi yêu cầu
- **SHOULD**: Đặt quy tắc thuê bao trong `SubscriptionService` để task R6-01 dùng tiếp
- **MUST NOT**: Trả thông tin admin xử lý cho nông hộ
- **SCOPE**: Chỉ làm phần nêu trong task này và `scope_lock`; không thêm tính năng ngoài phạm vi.

## Steps

- [ ] 1. `SubscriptionService.request`
  - Mục đích: báo cho admin là đã chuyển tiền.
  - Khoá `Household`, có `PENDING` thì cập nhật `planId`, `months`, `priceVnd`, không thì tạo mới.
  - Gói phải `ACTIVE` và khác `FREE`; `months` nguyên từ 1 đến 12.
  - _Requirements: 4.3, 4.4, 4.5_

- [ ] 2. Ngày bắt đầu dự kiến
  - Mục đích: người dùng biết trước khi nào có lượt mới, và đổi gói thì mất gì.
  - `startPreview` theo bảng "Quy tắc bắt đầu thuê bao" trong `design.md`, trả `startsOn`, `carriedMonths`, `dropsCurrentPlan`.
  - _Requirements: 4.7, 6.4, 6.5, 6.12_

- [ ] 3. `BillingController`
  - `GET /billing/me`, `GET /billing/plans`, `POST /billing/requests`, DTO có class-validator.
  - `transferContent` = `NOMO` + 8 ký tự hex cuối của `householdId`, viết hoa.
  - `payment` là `null` khi chưa cấu hình ngân hàng.
  - `lastDecision` chỉ có khi lần gần nhất là từ chối hoặc gỡ; không kèm tên admin. Không tính thuê bao bị thay vì đổi gói hay mua lại.
  - _Requirements: 4.1, 4.2, 4.8, 4.9, 8.1_

- [ ] 4. Test
  - Controller và tích hợp: gửi hai lần chỉ có một `PENDING`; gói nháp, gói `FREE`, 0 tháng, 13 tháng đều bị từ chối.
  - Unit cho `startPreview`: chưa có gói, còn lượt, hết lượt, gói 3 tháng hết lượt ở tháng đầu, đang có thuê bao nối sau, đổi gói.
  - Gửi thêm `householdId` trong body thì bị từ chối 400.
  - _Requirements: 4.4, 4.5, 8.1_

## Requirements

- 4.1–4.5, 4.7–4.9 — dữ liệu và yêu cầu mua
- 8.1 — hộ lấy từ token

## Related Files

| Path                                                                           | Action | Description |
| ------------------------------------------------------------------------------ | ------ | ----------- |
| `packages/server/src/modules/billing/application/subscription.service.ts`      | Create | Yêu cầu mua |
| `packages/server/src/modules/billing/api/billing.controller.ts`                | Create | API nông hộ |
| `packages/server/src/modules/billing/api/billing.dto.ts`                       | Create | DTO         |
| `packages/server/src/modules/billing/billing.module.ts`                        | Modify | Đăng ký     |
| `packages/server/src/modules/billing/api/__test__/billing.integration.spec.ts` | Create | Test        |

## Completion Criteria

- [ ] Hai yêu cầu đồng thời vẫn chỉ có một `PENDING`
- [ ] Yêu cầu không hợp lệ không ghi dữ liệu

## Evidence

- [ ] Automated verification
  - Command(s): `pnpm --dir packages/server run typecheck && pnpm --dir packages/server run lint && TEST_DATABASE_URL=<DB có tên chứa "test"> pnpm --dir packages/server exec vitest run src/modules/billing`
  - Expected proof: mọi test đạt
- [ ] Artifact / runtime verification
  - Inspect: phản hồi ba route với server chạy thật
  - Expect: đúng cấu trúc trong `design.md`
- [ ] Runtime reachability verification
  - Entrypoint/caller: `/api/v1/billing/*`
  - Expect: có trong bảng route của Nest; PWA dùng ở task R4-02
- [ ] Contract / negative-path verification
  - Check: gọi không có token; `months = 13`
  - Expect: 401; 400

## Risk Assessment

| Risk                                  | Severity | Mitigation                                                   |
| ------------------------------------- | -------- | ------------------------------------------------------------ |
| Tám ký tự cuối trùng nhau giữa hai hộ | Low      | UUID v7 có phần cuối ngẫu nhiên; admin thấy tên hộ khi duyệt |
