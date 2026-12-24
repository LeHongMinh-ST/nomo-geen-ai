# Task R0-01: Schema, ba gói mặc định và cấu hình

**Requirement:** R0 — Nền tảng dùng chung
**Status:** pending
**Priority:** P1
**Estimated Effort:** M
**Dependencies:** None
**Spec:** specs/subscription-plans-admin/

## Context

- **Why**: Mọi task sau cần chung bảng, enum và biến cấu hình.
- **Current state**: Chưa có bảng gói, lượt hay admin. Migration mới nhất là `20261223140000_care_task_expiry`.
- **Target outcome**: Migration chạy được trên DB đang có dữ liệu, sinh ra 5 bảng, 3 gói và bản sao tài khoản biên tập đang bị khoá; hành vi ứng dụng chưa đổi.

## Constraints

- **MUST**: Đúng cột, ràng buộc và chính sách lưu giữ ở `design.md` mục Data Models và Canonical Contracts
- **MUST**: Migration chỉ thêm bảng, enum và bản ghi mới; không sửa hay xoá dữ liệu, cột sẵn có
- **SHOULD**: Viết CHECK và chỉ mục một phần bằng SQL tay trong file migration vì Prisma không mô tả được
- **MUST NOT**: Sửa `.env` thật, hoặc ghi đè thay đổi đang có của người dùng trong `.env.prod.example`
- **SCOPE**: Chỉ làm phần nêu trong task này và `scope_lock`; không thêm tính năng ngoài phạm vi.

## Steps

- [ ] 1. Thêm model và enum vào `schema.prisma`, tạo migration
  - Mục đích: gói, thuê bao, lượt dùng và admin nằm trong dữ liệu, admin tách hẳn khỏi `Account`.
  - Model `Plan`, `Subscription`, `UsageCharge`, `AdminUser`, `AdminSession`; enum `PlanStatus`, `SubscriptionStatus`, `UsageKind`, `AdminRole`.
  - `Subscription` có `carriedMonths` và bộ `cancelNote`, `canceledById`, `canceledAt` riêng; `AdminSession` có `previousTokenHash`, `rotatedAt`, `createdAt`.
  - Chỉ mục duy nhất một phần: một `PENDING` mỗi hộ. CHECK: giá và hạn mức không âm, `months` 1–12, `carriedMonths` không âm, `ACTIVE` phải có `startsOn` và `expiresOn`.
  - _Requirements: 5.1, 5.8, 8.2, 9.4_

- [ ] 2. Chèn ba gói trong migration
  - Mục đích: production có gói ngay sau `prod-migrate`, không cần chạy seed.
  - `FREE` 0đ 1/1; `CO-BAN` 29000đ 70/50; `NANG-CAO` 49000đ 130/80; tất cả `ACTIVE`; dùng `ON CONFLICT (code) DO NOTHING`.
  - _Requirements: 1.1_

- [ ] 3. Chép tài khoản biên tập trong migration
  - Mục đích: giữ đúng người tạo, người duyệt trong lịch sử khi chuyển sang bảng admin.
  - `INSERT ... SELECT` từ `Account` có vai trò `EDITOR`, `ADMIN` và `loginIdentifier` chứa `@`; giữ `id`, vai trò; `isActive = false`; trùng email thì bỏ qua. Không đổi bản ghi `Account`.
  - _Requirements: 5.9, 9.4_

- [ ] 4. Thêm biến cấu hình vào `env.ts` và hai file env mẫu
  - `QUOTA_ENFORCED` mặc định `false`; chỉ nhận `true` hoặc `false`. Không dùng `z.coerce.boolean()` vì chuỗi `"false"` thành `true`.
  - `BILLING_BANK_NAME`, `BILLING_BANK_ACCOUNT_NUMBER`, `BILLING_BANK_ACCOUNT_HOLDER`: để trống cả ba hoặc điền cả ba.
  - _Requirements: 9.1, 4.9_

- [ ] 5. Kiểm chứng migration và cấu hình
  - Test cấu hình: mặc định, giá trị sai, điền thiếu thông tin ngân hàng.
  - Test tích hợp: chèn `PENDING` thứ hai cho cùng hộ bị DB từ chối.
  - _Requirements: 9.1, 9.4_

## Requirements

- 1.1 — ba gói sau migration
- 4.9 — cho phép chưa cấu hình ngân hàng
- 5.1, 5.8, 5.9 — bảng, phiên và bản sao tài khoản biên tập
- 9.1 — công tắc mặc định tắt
- 9.4 — migration chỉ thêm

## Related Files

| Path                                                                             | Action | Description                                         |
| -------------------------------------------------------------------------------- | ------ | --------------------------------------------------- |
| `packages/server/prisma/schema.prisma`                                           | Modify | 5 model, 4 enum                                     |
| `packages/server/prisma/migrations/<timestamp>_subscription_plans/migration.sql` | Create | Bảng, ràng buộc, ba gói, bản sao tài khoản biên tập |
| `packages/server/src/shared/config/env.ts`                                       | Modify | 4 biến mới                                          |
| `packages/server/src/shared/config/__test__/`                                    | Modify | Test cấu hình                                       |
| `packages/server/src/modules/billing/__test__/schema.integration.spec.ts`        | Create | Test ràng buộc DB                                   |
| `.env.example`                                                                   | Modify | Biến mới                                            |
| `.env.prod.example`                                                              | Modify | Chỉ thêm dòng mới                                   |

## Completion Criteria

- [ ] Chạy migration trên bản sao DB dev thành công, số dòng của bảng cũ không đổi
- [ ] `Plan` có đúng ba dòng như mục 1.1
- [ ] Mọi `AdminUser` chép sang có `id` trùng `Account` và `isActive = false`
- [ ] Thiếu biến mới thì server vẫn khởi động với `QUOTA_ENFORCED=false`

## Evidence

- [ ] Automated verification
  - Command(s): `pnpm --dir packages/server run typecheck && pnpm --dir packages/server run lint && TEST_DATABASE_URL=<DB có tên chứa "test"> pnpm --dir packages/server exec vitest run src/shared/config src/modules/billing`
  - Expected proof: thoát mã 0, test tích hợp thực sự chạy chứ không bị skip
- [ ] Artifact / runtime verification
  - Inspect: bảng `Plan` và file migration
  - Expect: ba gói; SQL không có `DROP` hay `ALTER COLUMN` trên bảng cũ
- [ ] Runtime reachability verification
  - Entrypoint/caller: `prisma migrate deploy` qua `make db-deploy` và `make prod-setup`
  - Expect: migration nằm trong chuỗi deploy; các bảng được dùng từ task R1-01
- [ ] Contract / negative-path verification
  - Check: chèn hạn mức âm; `QUOTA_ENFORCED=abc`
  - Expect: DB từ chối; server dừng khi khởi động với lỗi cấu hình

## Risk Assessment

| Risk                                             | Severity | Mitigation                                     |
| ------------------------------------------------ | -------- | ---------------------------------------------- |
| Migration hỏng giữa chừng trên production        | High     | Chỉ tạo bảng mới; thử trên bản sao DB trước    |
| `.env.prod.example` đang có thay đổi chưa commit | Medium   | Chỉ thêm dòng, xem `git diff` trước khi commit |
