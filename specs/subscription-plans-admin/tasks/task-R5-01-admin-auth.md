# Task R5-01: Đăng nhập admin bằng bảng riêng

**Requirement:** R5 — Tài khoản admin riêng
**Status:** pending
**Priority:** P1
**Estimated Effort:** L
**Dependencies:** `tasks/task-R0-01-schema-and-config.md`
**Spec:** specs/subscription-plans-admin/

## Context

- **Why**: Người dùng yêu cầu admin không dùng chung bảng với nông hộ.
- **Current state**: Đăng nhập hiện tại gắn với `Account` và `Household`; cookie dùng hằng số trong `auth-cookies.ts`; seed có mật khẩu mặc định.
- **Target outcome**: Admin đăng nhập, làm mới phiên và đăng xuất độc lập với nông hộ.

## Constraints

- **MUST**: Đúng hợp đồng cookie, token, phiên và `@AdminOnly(...roles)` trong `design.md`
- **MUST**: Cookie admin không bao giờ có `Domain`
- **MUST**: Token nông hộ không vào được `/admin/*` và ngược lại
- **SHOULD**: Dùng lại hàm băm token, CSRF và `JwtModule` sẵn có
- **MUST NOT**: Tham chiếu `Account`; in mật khẩu hay token ra log; đổi hành vi đăng nhập của nông hộ
- **SCOPE**: Chỉ làm phần nêu trong task này và `scope_lock`; không thêm tính năng ngoài phạm vi.

## Steps

- [ ] 1. Chuyển `auth-cookies.ts` sang `shared/auth/`
  - Các hàm nhận bộ tên và đường dẫn cookie; mặc định là bộ của nông hộ.
  - Test cookie hiện có phải đạt mà không sửa kỳ vọng.
  - _Requirements: 5.4, 8.4_

- [ ] 2. Module `admin-access`: đăng nhập và phiên
  - Access token 15 phút có `typ: "admin"`; refresh lưu dạng băm, xoay vòng, hết hạn sau 12 giờ không dùng và tối đa 7 ngày từ lúc đăng nhập.
  - Xoay vòng giữ hash cũ ở `previousTokenHash`. Token khớp hash cũ sau quá 10 giây thì thu hồi phiên; trong 10 giây thì chỉ cấp access token.
  - Email không tồn tại vẫn chạy `bcrypt.compare` với hash giả; mọi lỗi đăng nhập trả cùng `INVALID_CREDENTIALS`.
  - `POST /admin/auth/login` giới hạn 10 lần mỗi phút theo `cf-connecting-ip`, thiếu thì theo `req.ip`; IPv6 rút về /64. Thêm giới hạn 60 lần mỗi phút chung, kiểm trước bcrypt.
  - _Requirements: 5.1, 5.4, 5.5, 5.8, 8.3, 8.4_

- [ ] 3. `AdminAuthGuard` và `@AdminOnly(...roles)` trong `shared/auth`
  - Guard kiểm chữ ký, `typ`, phiên còn hạn, chưa thu hồi, `AdminUser.isActive` và vai trò đọc từ DB; sai vai trò trả 403; gắn admin vào request.
  - Không ghi vai trò thì chỉ `ADMIN` được vào.
  - `@CurrentAdmin()` lấy admin cho controller.
  - _Requirements: 5.2, 5.3, 5.11, 8.5_

- [ ] 4. Lệnh tạo admin và chặn mật khẩu mặc định
  - `pnpm admin:create --email --role` hỏi mật khẩu hai lần qua terminal, không hiện chữ, tối thiểu 12 ký tự; không nhận từ môi trường hay tham số. Không có terminal thì dừng với lỗi.
  - Email đã có thì đặt lại mật khẩu, mở khoá và thu hồi phiên cũ.
  - Thêm target `prod-admin-create EMAIL=... ROLE=...` vào `make/prod.mk`.
  - `prisma/seed.ts` dừng trước khi ghi nếu `NODE_ENV=production` và một trong ba biến `SEED_*_PASSWORD` bị thiếu, ngắn hơn 12 ký tự hoặc bằng mật khẩu mẫu.
  - _Requirements: 5.6, 5.7_

- [ ] 5. Test ma trận token
  - Nông hộ, `Account.role = ADMIN`, admin, admin bị khoá, phiên thu hồi, token hết hạn trên cả hai phía.
  - _Requirements: 5.2, 5.3, 8.5_

## Requirements

- 5.1–5.8 — danh tính admin
- 5.11 — vai trò
- 8.3–8.5 — log, CSRF, quyền

## Related Files

| Path                                                                                | Action | Description                               |
| ----------------------------------------------------------------------------------- | ------ | ----------------------------------------- |
| `packages/server/src/modules/access-household/api/auth-cookies.ts`                  | Delete | Chuyển sang `shared/auth/auth-cookies.ts` |
| `packages/server/src/shared/auth/auth-cookies.ts`                                   | Create | Nhận bộ tên cookie                        |
| `packages/server/src/modules/access-household/api/auth.controller.ts`               | Modify | Đổi import                                |
| `packages/server/src/modules/access-household/api/__test__/auth.controller.spec.ts` | Modify | Đổi import                                |
| `packages/server/src/modules/admin-access/`                                         | Create | Module, service, controller, DTO, test    |
| `packages/server/src/shared/auth/admin-auth.guard.ts`                               | Create | Guard và decorator admin                  |
| `packages/server/src/shared/auth/shared-auth.module.ts`                             | Modify | Xuất guard                                |
| `packages/server/scripts/create-admin.ts`                                           | Create | Lệnh tạo admin                            |
| `packages/server/package.json`                                                      | Modify | Script `admin:create`                     |
| `packages/server/prisma/seed.ts`                                                    | Modify | Chặn mật khẩu mặc định                    |
| `make/prod.mk`                                                                      | Modify | Target `prod-admin-create`                |
| `packages/server/src/app.module.ts`                                                 | Modify | Đăng ký module                            |

## Completion Criteria

- [ ] Đăng nhập nông hộ hoạt động như trước
- [ ] Token `Account.role = ADMIN` nhận 401 ở `/admin/auth/me`
- [ ] Seed trên production thiếu biến thì không ghi dòng nào

## Evidence

- [ ] Automated verification
  - Command(s): `pnpm --dir packages/server run typecheck && pnpm --dir packages/server run lint && TEST_DATABASE_URL=<DB có tên chứa "test"> pnpm --dir packages/server exec vitest run src/modules/admin-access src/modules/access-household src/shared/auth`
  - Expected proof: mọi test đạt
- [ ] Artifact / runtime verification
  - Inspect: header `Set-Cookie` khi đăng nhập admin
  - Expect: `ng_admin_refresh`, `HttpOnly`, `Path=/api/v1/admin/auth`, không có `Domain` dù `COOKIE_DOMAIN=.nomo.vn`
- [ ] Runtime reachability verification
  - Entrypoint/caller: `/api/v1/admin/auth/*` và `pnpm admin:create`
  - Expect: chạy được trên server thật với admin vừa tạo
- [ ] Contract / negative-path verification
  - Check: lần đăng nhập thứ 11 trong một phút; refresh thiếu CSRF; dùng lại refresh cũ sau 10 giây
  - Expect: 429; 403; 401 và phiên bị thu hồi

## Risk Assessment

| Risk                                          | Severity | Mitigation                               |
| --------------------------------------------- | -------- | ---------------------------------------- |
| Chuyển file cookie làm hỏng đăng nhập nông hộ | High     | Giữ nguyên test cũ, chạy e2e đăng nhập   |
| Mất mật khẩu admin                            | Low      | Chạy lại `prod-admin-create` trên server |
