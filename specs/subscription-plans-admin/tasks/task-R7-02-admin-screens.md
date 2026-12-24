# Task R7-02: Ba màn Thuê bao, Gói dịch vụ, Hộ

**Requirement:** R7 — Giao diện admin theo nomo-green
**Status:** pending
**Priority:** P1
**Estimated Effort:** L
**Dependencies:** `tasks/task-R6-01-admin-billing-api.md`, `tasks/task-R7-01-admin-shell.md`
**Spec:** specs/subscription-plans-admin/

## Context

- **Why**: Đây là nơi admin làm việc hằng ngày.
- **Current state**: Có khung và kit từ task R7-01, API từ task R6-01.
- **Target outcome**: Admin duyệt tiền, sửa gói và gán gói hoàn toàn trên giao diện.

## Constraints

- **MUST**: Mỗi danh sách có trạng thái đang tải, trống, lỗi kèm thử lại
- **MUST**: Hành động ảnh hưởng tới người dùng phải qua hộp xác nhận nêu tên hộ và gói
- **SHOULD**: Dùng câu chữ và bố cục của `features/service-plan` bên `nomo-green`
- **MUST NOT**: Thêm biểu đồ, tổng quan doanh thu hay xuất file
- **SCOPE**: Chỉ làm phần nêu trong task này và `scope_lock`; không thêm tính năng ngoài phạm vi.

## Steps

- [ ] 1. Màn Thuê bao tại `/admin`
  - Ba tab có số đếm: Chờ duyệt, Đang dùng, Cần xử lý (sắp hết hạn, "Quá hạn N ngày"); mặc định Chờ duyệt; lọc theo gói.
  - Dòng hiện hộ, SĐT hoặc email, gói, số tháng, số tiền phải thu, nội dung chuyển khoản, thời điểm gửi.
  - Duyệt điền sẵn số tiền phải thu, cảnh báo khi số nhập khác, hiện ngày và số tiền của lần duyệt gần nhất; gửi kèm gói, số tháng, giá đang hiện.
  - Từ chối và gỡ bắt buộc lý do, ghi rõ "Nông hộ sẽ đọc được lý do này"; gỡ khi có thuê bao nối sau thì nêu rõ sẽ gỡ cả chúng.
  - Gặp 409 thì báo theo mã lỗi trong `design.md` và tải lại.
  - _Requirements: 6.1, 6.2, 6.3, 6.6, 6.13_

- [ ] 2. Màn Gói dịch vụ tại `/admin/plans`
  - Bảng: mã, tên, giá, hạn mức hỏi, hạn mức quét, số hộ, trạng thái; bấm số hộ mở màn Thuê bao đã lọc theo gói.
  - Form thêm và sửa ở trang riêng `/admin/plans/new`, `/admin/plans/[id]`; mã khoá sau khi tạo; ô "Không giới hạn" cho từng hạn mức; hộp xác nhận ngưng bán và mở bán.
  - Sửa hạn mức gói có người dùng thì báo số hộ bị ảnh hưởng.
  - _Requirements: 6.7, 6.8, 6.9, 1.2_

- [ ] 3. Màn Hộ tại `/admin/households`
  - Tìm hộ; mở chi tiết thấy gói, lượt đã dùng, lịch sử thuê bao.
  - Gán hoặc gia hạn: chọn gói, số tháng, số tiền; hiện trước ngày bắt đầu, số tháng được chuyển sang và cảnh báo khi đổi gói.
  - Hộ đang có yêu cầu chờ duyệt thì dẫn tới yêu cầu đó thay vì cho gán.
  - _Requirements: 6.4, 6.5, 6.10, 6.11, 6.12_

- [ ] 4. Test
  - Component cho ba màn: đủ trạng thái, 409, thiếu lý do.
  - Dùng hết bằng bàn phím; ở 390px bảng thành thẻ.
  - _Requirements: 7.5, 7.6, 7.7_

## Requirements

- 6.1–6.13 — vận hành trên giao diện
- 7.5–7.7 — trạng thái, bàn phím, màn hẹp
- 1.2 — nhập không giới hạn

## Related Files

| Path                                                    | Action | Description              |
| ------------------------------------------------------- | ------ | ------------------------ |
| `packages/pwa/src/lib/features/admin/components/`       | Create | Ba màn, form, hộp thoại  |
| `packages/pwa/src/lib/features/admin/__test__/`         | Create | Test component           |
| `packages/pwa/src/routes/admin/+page.svelte`            | Modify | Màn Thuê bao             |
| `packages/pwa/src/routes/admin/plans/`                  | Create | Danh sách, `new`, `[id]` |
| `packages/pwa/src/routes/admin/households/+page.svelte` | Create | Route                    |

## Completion Criteria

- [ ] Duyệt một yêu cầu cần tối đa ba lần bấm từ khi mở trang
- [ ] Không hành động nào của R6 phải gọi API bằng tay

## Evidence

- [ ] Automated verification
  - Command(s): `pnpm --dir packages/pwa run check && pnpm --dir packages/pwa run check:structure && pnpm --dir packages/pwa run lint && pnpm --dir packages/pwa run test && pnpm --dir packages/pwa run build`
  - Expected proof: thoát mã 0
- [ ] Artifact / runtime verification
  - Inspect: ba màn ở 1280×800 và 390×844
  - Expect: khớp bố cục `nomo-green`, không tràn ngang trang
- [ ] Runtime reachability verification
  - Entrypoint/caller: menu trái của `AdminShell`
  - Expect: dẫn tới đủ ba màn
- [ ] Contract / negative-path verification
  - Check: API trả 500 và 409
  - Expect: hiện lỗi có nút thử lại; tải lại danh sách

## Risk Assessment

| Risk               | Severity | Mitigation                    |
| ------------------ | -------- | ----------------------------- |
| Duyệt nhầm số tiền | Medium   | Điền sẵn và cảnh báo khi khác |
