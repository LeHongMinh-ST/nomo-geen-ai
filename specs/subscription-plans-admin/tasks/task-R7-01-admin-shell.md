# Task R7-01: Khung `/admin`, đăng nhập và kiểu theo `nomo-green`

**Requirement:** R7 — Giao diện admin theo nomo-green
**Status:** pending
**Priority:** P1
**Estimated Effort:** L
**Dependencies:** `tasks/task-R5-01-admin-auth.md`
**Spec:** specs/subscription-plans-admin/

## Context

- **Why**: Admin cần giao diện máy tính, cùng hình thức với `nomo-green`, không ảnh hưởng ứng dụng nông hộ.
- **Current state**: `routes/+layout.ts` đẩy mọi đường dẫn lạ về `/login`; service worker precache mọi file `client/**/*.js` và `woff2`.
- **Target outcome**: Đăng nhập được ở `/admin/login`, vào khung có thanh trên và menu trái.

## Constraints

- **MUST**: Giá trị màu, cỡ, bo góc theo bảng "Bản đồ hình thức" trong `design.md`
- **MUST**: Mọi quy tắc CSS nằm dưới `.admin-portal`
- **MUST**: Phiên và client API admin tách khỏi `features/auth`
- **SHOULD**: Đối chiếu trực tiếp `DESIGN.md`, `app-shell.tsx`, `sign-in-card.tsx` ở `/home/minhlh-hapo/code/nomo-green`
- **MUST NOT**: Sửa file trong repo `nomo-green`; đổi token `--color-*` toàn cục của PWA
- **SCOPE**: Chỉ làm phần nêu trong task này và `scope_lock`; không thêm tính năng ngoài phạm vi.

## Steps

- [ ] 1. Tách `/admin` khỏi luồng nông hộ
  - `routes/+layout.ts` thoát sớm với `/admin` và `/admin/*`; không khớp nhầm `/administrator`.
  - `routes/+layout.svelte` không nạp `PwaOfflineShell`, không áp cỡ chữ hộ và hiện lại thanh cuộn trong `/admin`.
  - `routes/admin/+layout.ts` khôi phục phiên admin, chưa đăng nhập thì về `/admin/login`. Vai trò `EDITOR` chỉ thấy trang báo "Tài khoản biên tập chưa có màn quản trị" và nút đăng xuất.
  - _Requirements: 7.4, 5.2_

- [ ] 2. Phiên và client admin
  - Access token chỉ ở bộ nhớ; refresh qua cookie `ng_admin_refresh` và CSRF.
  - Nhiều yêu cầu cùng gặp 401 chỉ refresh một lần. Đăng xuất thì xoá query `["admin"]`.
  - _Requirements: 5.4, 8.4_

- [ ] 3. Kit và khung admin
  - `lib/components/admin/`: nút, ô nhập, chọn, bảng, nhãn trạng thái, khung, hộp thoại dựng trên `bits-ui` sẵn có.
  - Khung: thanh trên 56px `#104F9D`, menu trái 232px gồm Thuê bao, Gói dịch vụ, Hộ; dưới 900px ẩn sau nút menu.
  - Dưới 1024px: bảng thành danh sách thẻ, ô nhập cao 44px chữ 16px. Focus trên nền xanh dương đổi sang viền trắng.
  - Font Be Vietnam Pro 400/500/600 tự lưu, kèm giấy phép OFL.
  - _Requirements: 7.1, 7.2, 7.3, 7.6, 7.7_

- [ ] 4. Không để máy nông hộ tải font admin
  - Thêm `globIgnores` cho `fonts/be-vietnam-pro` trong `buildSW` của `vite.config.ts`.
  - Không khai báo `manifestTransforms`: thư viện sẽ bỏ transform mặc định, làm mất `200.html` và hỏng service worker của mọi nông hộ.
  - _Requirements: 7.4_

- [ ] 5. Test
  - Component: đăng nhập sai, 429, đang gửi; menu mở và đóng bằng bàn phím.
  - Chụp 1280×800 và 390×844, đặt cạnh `nomo-green` để so.
  - _Requirements: 7.1, 7.2, 7.3, 7.6, 7.7_

## Requirements

- 7.1–7.4, 7.6, 7.7 — hình thức và phạm vi
- 5.4, 8.4 — phiên admin

## Related Files

| Path                                        | Action | Description                                                          |
| ------------------------------------------- | ------ | -------------------------------------------------------------------- |
| `packages/pwa/src/routes/+layout.ts`        | Modify | Thoát sớm                                                            |
| `packages/pwa/src/routes/+layout.svelte`    | Modify | Bỏ phần của nông hộ                                                  |
| `packages/pwa/src/routes/admin/`            | Create | `+layout.ts`, `+layout.svelte`, `login/+page.svelte`, `+page.svelte` |
| `packages/pwa/src/lib/features/admin/`      | Create | Phiên, client, khung, đăng nhập                                      |
| `packages/pwa/src/lib/components/admin/`    | Create | Kit admin                                                            |
| `packages/pwa/src/lib/styles/admin.css`     | Create | Token dưới `.admin-portal`                                           |
| `packages/pwa/static/fonts/be-vietnam-pro/` | Create | Font và giấy phép                                                    |
| `packages/pwa/vite.config.ts`               | Modify | Loại font admin khỏi precache                                        |

## Completion Criteria

- [ ] Chưa đăng nhập admin mở `/admin` thì về `/admin/login`, không về `/login`
- [ ] `sw.js` vẫn có `200.html`, không có font admin và không có URL bắt đầu bằng `client/`
- [ ] Màn nông hộ không đổi so với trước

## Evidence

- [ ] Automated verification
  - Command(s): `pnpm --dir packages/pwa run check && pnpm --dir packages/pwa run check:structure && pnpm --dir packages/pwa run lint && pnpm --dir packages/pwa run test && pnpm --dir packages/pwa run build && pnpm --dir packages/pwa exec playwright test tests/e2e/offline`
  - Expected proof: thoát mã 0; chế độ offline của nông hộ không đổi
- [ ] Artifact / runtime verification
  - Inspect: `/admin/login` và `/admin` ở hai cỡ màn hình
  - Expect: khớp bảng hình thức; focus viền `#104F9D`
- [ ] Runtime reachability verification
  - Entrypoint/caller: `routes/admin/+layout.svelte`
  - Expect: nạp khung và `admin.css`; `/admin` là màn tạm cho tới task R7-02
- [ ] Contract / negative-path verification
  - Check: đăng nhập nông hộ rồi mở `/admin`
  - Expect: vẫn phải đăng nhập admin; phiên nông hộ còn nguyên

## Risk Assessment

| Risk                                                | Severity | Mitigation                                                                                |
| --------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------- |
| CSS admin tràn sang ứng dụng nông hộ                | High     | Mọi quy tắc dưới `.admin-portal`; so ảnh trước và sau                                     |
| Sửa cấu hình service worker làm hỏng chế độ offline | High     | Chỉ thêm `globIgnores`; so danh sách trong `sw.js` trước và sau; chạy `tests/e2e/offline` |
