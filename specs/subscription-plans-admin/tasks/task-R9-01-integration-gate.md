# Task R9-01: Nghiệm thu đầu cuối và tài liệu phát hành

**Requirement:** R9 — Reliability & Performance
**Status:** pending
**Priority:** P1
**Estimated Effort:** M
**Dependencies:** `tasks/task-R2-01-charge-questions.md`, `tasks/task-R2-02-charge-scans.md`, `tasks/task-R3-01-ai-daily-cap.md`, `tasks/task-R4-02-plan-screen.md`, `tasks/task-R7-02-admin-screens.md`, `tasks/task-R5-02-move-content-staff.md`
**Spec:** specs/subscription-plans-admin/

## Context

- **Why**: Từng phần đạt test riêng chưa chứng minh luồng thu phí chạy được.
- **Current state**: E2E chạy với server thật; test cũ dùng tài khoản mới và hỏi nhiều câu.
- **Target outcome**: Luồng hết lượt → mua → duyệt → dùng tiếp chạy trên server thật; có hướng dẫn bật và tắt.

## Constraints

- **MUST**: Chạy với PostgreSQL và server thật. Công tắc thuộc tiến trình API nên phải chạy hai lượt: bộ e2e cũ với `false`, riêng `subscription.spec.ts` với `true`
- **MUST**: Không nới hay xoá test cũ để đạt
- **SHOULD**: Dùng hộ được gán gói cho các e2e cần nhiều lượt
- **MUST NOT**: Dùng DB production hoặc tài khoản thật
- **SCOPE**: Chỉ làm phần nêu trong task này và `scope_lock`; không thêm tính năng ngoài phạm vi.

## Steps

- [ ] 1. Test nối dây server
  - `AppModule` cung cấp `QuotaService` cho `AdvisoryService` và `DiagnosisService`.
  - Quét mọi route `/admin/*` đã đăng ký và 30 route nội dung: trừ `login`, `refresh`, `logout`, `csrf`, route nào thiếu `AdminAuthGuard` thì test hỏng.
  - _Requirements: 8.5, 5.10, 2.1, 2.5_

- [ ] 2. E2E luồng thu phí
  - Đăng ký → hỏi một câu → câu thứ hai hết lượt → "Xem gói" → báo chuyển khoản → admin duyệt → hỏi tiếp được.
  - Câu hỏi có chuỗi riêng cho mỗi lần chạy để không trúng bộ nhớ đệm dùng chung; kiểm `used = 1` qua `/billing/me` trước khi hỏi câu hai.
  - `/billing/me` trả `enforced: false` thì test phải hỏng, không được bỏ qua.
  - Admin của e2e lấy từ tài khoản seed dev, đọc qua biến môi trường.
  - Khi hết lượt: ghi nhật ký, xem nhắc việc và kiểm tra an toàn vẫn chạy.
  - _Requirements: 2.8, 2.10, 4.1, 4.2, 4.3, 4.6, 6.2_

- [ ] 3. Rà e2e và test cũ
  - Tìm các file hỏi AI hoặc quét ảnh nhiều lần trên một tài khoản; ghi lại để chạy với công tắc tắt.
  - Chạy lại toàn bộ e2e với `QUOTA_ENFORCED=false` để chứng minh không đổi hành vi.
  - _Requirements: 9.1_

- [ ] 4. Lệnh đổi công tắc và tài liệu
  - Thêm target `prod-api-recreate` vào `make/prod.mk`: `up -d --no-build --force-recreate --wait api`. `prod-restart` không nạp lại `.env.prod`.
  - Thử tắt, bật trên stack Docker và kiểm bằng `/billing/me`.
  - README và `infra/docker/README.md`: biến môi trường, `prod-admin-create`, thứ tự phát hành trong `design.md`, đặt lại mật khẩu biên tập viên ngay sau deploy.
  - _Requirements: 5.6, 5.9, 9.1, 9.5_

## Requirements

- 2.10, 4.6, 6.2 — luồng đầu cuối
- 8.5 — quyền trên mọi route admin
- 9.1, 9.5 — bật và tắt an toàn

## Related Files

| Path                                                                   | Action | Description                |
| ---------------------------------------------------------------------- | ------ | -------------------------- |
| `make/prod.mk`                                                         | Modify | Target `prod-api-recreate` |
| `packages/server/src/__test__/subscription-wiring.integration.spec.ts` | Create | Nối dây và guard           |
| `packages/pwa/tests/e2e/account/subscription.spec.ts`                  | Create | Luồng thu phí              |
| `packages/pwa/tests/e2e/helpers.ts`                                    | Modify | Tạo và đăng nhập admin     |
| `README.md`                                                            | Modify | Hướng dẫn                  |
| `infra/docker/README.md`                                               | Modify | Phát hành                  |

## Completion Criteria

- [ ] Luồng thu phí đạt trên server thật
- [ ] E2E cũ đạt khi công tắc tắt
- [ ] Đặt `QUOTA_ENFORCED=false` rồi chạy `prod-api-recreate` thì hộ hết lượt hỏi được ngay

## Evidence

- [ ] Automated verification
  - Command(s): `pnpm --dir packages/server run typecheck && pnpm --dir packages/server run lint && TEST_DATABASE_URL=<DB có tên chứa "test"> pnpm --dir packages/server exec vitest run && pnpm --dir packages/pwa run check && pnpm --dir packages/pwa run check:structure && pnpm --dir packages/pwa run lint && pnpm --dir packages/pwa run test && pnpm --dir packages/pwa run build`; API với `QUOTA_ENFORCED=false`: `pnpm --dir packages/pwa exec playwright test --grep-invert @billing`; khởi động lại API với `true`: `pnpm --dir packages/pwa exec playwright test --grep @billing`
  - Expected proof: mọi lệnh thoát mã 0, nhóm `@billing` không có test bị bỏ qua
- [ ] Artifact / runtime verification
  - Inspect: DB sau e2e
  - Expect: một `Subscription` `ACTIVE`, số `UsageCharge` khớp số câu đã hỏi
- [ ] Runtime reachability verification
  - Entrypoint/caller: `/profile/plan`, `/admin`, `/api/v1/billing`, `/api/v1/admin`
  - Expect: mọi phần của các task trước đều được gọi tới trong e2e
- [ ] Contract / negative-path verification
  - Check: nông hộ gọi `/admin/*`; bỏ thử `@AdminOnly()` ở một route
  - Expect: 401; test quét route hỏng đúng chỗ

## Risk Assessment

| Risk                                       | Severity | Mitigation                                             |
| ------------------------------------------ | -------- | ------------------------------------------------------ |
| E2E phụ thuộc model thật nên không ổn định | Medium   | Kiểm tín hiệu `quota`, không kiểm nội dung câu trả lời |
| Có e2e đã hỏng từ trước                    | Medium   | Chạy bộ cũ trước khi sửa để có mốc so sánh             |
