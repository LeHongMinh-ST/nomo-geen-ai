# Task R5-02: Chuyển biên tập viên kiến thức, tin tức, thời tiết sang `AdminUser`

**Requirement:** R5 — Tài khoản admin riêng
**Status:** pending
**Priority:** P1
**Estimated Effort:** L
**Dependencies:** `tasks/task-R5-01-admin-auth.md`
**Spec:** specs/subscription-plans-admin/

## Context

- **Why**: Người dùng chọn không để tài khoản quản trị nào nằm chung bảng với nông hộ.
- **Current state**: 30 route nội dung: 19 route kiến thức, `/news/admin/*` và `POST /weather/ingest` dùng `@Roles("EDITOR", "ADMIN")` trên `Account`; ba route đọc kiến thức mở cho mọi nông hộ, gồm cả bản nháp. Seed và script tìm người duyệt trong `Account`.
- **Target outcome**: Mọi route biên tập chỉ nhận token `AdminUser`; `Account.role` không còn cấp quyền gì.

## Constraints

- **MUST**: Giữ nguyên đường dẫn và dữ liệu trả về của 30 route
- **MUST**: Giữ `id` của người tạo, người duyệt cũ
- **MUST**: Xoá `@Roles` và `RolesGuard` sau khi không còn nơi dùng
- **SHOULD**: Đổi từng controller, chạy test của module đó rồi mới sang module sau
- **MUST NOT**: Xoá cột `Account.role`, đổi dữ liệu `Account`, hoặc làm màn hình biên tập trong `/admin`
- **SCOPE**: Chỉ làm phần nêu trong task này và `scope_lock`; không thêm tính năng ngoài phạm vi.

## Steps

- [ ] 1. Đổi quyền ở ba controller
  - `knowledge.controller.ts`: 19 route có `@Roles` cùng `GET items`, `GET items/:id`, `GET profiles` dùng `@AdminOnly("ADMIN", "EDITOR")`; lấy người thực hiện bằng `@CurrentAdmin()`.
  - `GET reference/*`, `GET products` vẫn cho nông hộ.
  - `news-admin.controller.ts` đổi ở cấp class; `weather.controller.ts` đổi `ingest`.
  - _Requirements: 5.10, 5.3_

- [ ] 2. Đổi kiểu vai trò trong nhật ký kiến thức
  - `KnowledgeAuditInput.actorRole` dùng `AdminRole`. Quy tắc người duyệt khác người tạo giữ nguyên, so theo `AdminUser.id`.
  - _Requirements: 5.10_

- [ ] 3. Seed và script
  - `prisma/seed.ts` tạo biên tập viên và admin ở `AdminUser` với `id` cũ, `isActive = true`; không tạo `Account` hay hộ cho họ nữa. Bản dev đang có sẵn `Account` cũ thì để nguyên.
  - `master-data.ts`, `seed-north-vietnam-dataset.ts` tìm người duyệt trong `AdminUser`.
  - `seed-master` chạy trước khi có admin thì người duyệt vẫn là `null` như hiện nay.
  - _Requirements: 5.9, 5.10_

- [ ] 4. Test và e2e
  - Bốn file test kiến thức đổi từ `RolesGuard` sang `AdminAuthGuard`; nông hộ nhận 401.
  - E2E nạp thời tiết đăng nhập qua `/admin/auth/login`.
  - Thêm test: `Account.role = EDITOR` gọi `POST /knowledge/items` nhận 401; nông hộ gọi `GET /knowledge/items` nhận 401.
  - _Requirements: 5.2, 5.3, 5.10_

- [ ] 5. Tài liệu
  - Sửa cách lấy token trong `docs/runbook-rag.md`, `docs/ai-core-kien-truc.md`, README và README của bộ dữ liệu Bắc Bộ.
  - _Requirements: 5.10_

## Requirements

- 5.9, 5.10 — chuyển tài khoản và quyền
- 5.2, 5.3 — hai loại token không dùng lẫn

## Related Files

| Path                                                                                                 | Action | Description             |
| ---------------------------------------------------------------------------------------------------- | ------ | ----------------------- |
| `packages/server/src/modules/knowledge/api/knowledge.controller.ts`                                  | Modify | 22 route                |
| `packages/server/src/modules/news/api/news-admin.controller.ts`                                      | Modify | 7 route                 |
| `packages/server/src/modules/weather/api/weather.controller.ts`                                      | Modify | `ingest`                |
| `packages/server/src/modules/knowledge/application/knowledge-audit.service.ts`                       | Modify | Kiểu vai trò            |
| `packages/server/src/modules/knowledge/api/__test__/`                                                | Modify | Ba file test controller |
| `packages/server/src/modules/knowledge/application/__test__/knowledge-ingestion.integration.spec.ts` | Modify | Vai trò                 |
| `packages/server/src/shared/auth/roles.guard.ts`                                                     | Delete | Không còn nơi dùng      |
| `packages/server/src/shared/auth/decorators.ts`                                                      | Modify | Bỏ `Roles`              |
| `packages/server/src/app.module.ts`                                                                  | Modify | Bỏ `RolesGuard`         |
| `packages/server/prisma/seed.ts`                                                                     | Modify | Tạo `AdminUser`         |
| `packages/server/prisma/master-data.ts`                                                              | Modify | Tìm người duyệt         |
| `packages/server/scripts/seed-north-vietnam-dataset.ts`                                              | Modify | Tìm người duyệt         |
| `packages/pwa/tests/e2e/helpers.ts`                                                                  | Modify | Đăng nhập admin         |
| `packages/pwa/tests/e2e/home/home-real-data.spec.ts`                                                 | Modify | Đăng nhập admin         |
| `docs/runbook-rag.md`                                                                                | Modify | Cách lấy token          |
| `docs/ai-core-kien-truc.md`                                                                          | Modify | Quyền                   |
| `README.md`                                                                                          | Modify | Tài khoản dev           |

## Completion Criteria

- [ ] Không còn `@Roles`, `RolesGuard` trong `packages/server/src`
- [ ] PWA nông hộ vẫn đọc được danh mục sản phẩm, tin tức, thời tiết
- [ ] Bài đã duyệt trước đây vẫn hiện đúng `approvedBy`

## Evidence

- [ ] Automated verification
  - Command(s): `pnpm --dir packages/server run typecheck && pnpm --dir packages/server run lint && TEST_DATABASE_URL=<DB có tên chứa "test"> pnpm --dir packages/server exec vitest run src/modules/knowledge src/modules/news src/modules/weather src/shared/auth && ! grep -rn 'RolesGuard\|@Roles(' packages/server/src`
  - Expected proof: mọi test đạt, grep không ra dòng nào
- [ ] Artifact / runtime verification
  - Inspect: chạy `make db-seed` trên DB dev rồi xem `AdminUser`
  - Expect: hai tài khoản đang mở, `id` trùng người tạo và người duyệt của dữ liệu mẫu
- [ ] Runtime reachability verification
  - Entrypoint/caller: 30 route nội dung trên server thật
  - Expect: token `EDITOR` mới dùng được; đường dẫn không đổi
- [ ] Contract / negative-path verification
  - Check: token `Account.role = ADMIN` và token nông hộ gọi từng nhóm route
  - Expect: 401

## Risk Assessment

| Risk                                         | Severity | Mitigation                                                                   |
| -------------------------------------------- | -------- | ---------------------------------------------------------------------------- |
| Biên tập viên không vào được ngay sau deploy | High     | Hướng dẫn phát hành: chạy `prod-admin-create` cho từng người ngay sau deploy |
| Công cụ ngoài đang gọi API bằng token cũ     | Medium   | Chưa kiểm chứng có hay không; hỏi đội vận hành trước khi deploy              |
| Đổi nhầm route của nông hộ                   | High     | Test route nông hộ và chạy lại e2e trang chủ                                 |
