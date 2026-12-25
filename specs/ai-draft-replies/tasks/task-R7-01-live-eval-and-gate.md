# Task R7-01: Đo với LLM thật và chốt điều kiện lên `main`

**Requirement:** R7 — Đo trước khi bật
**Status:** done
**Priority:** P1
**Estimated Effort:** M
**Dependencies:** `tasks/task-R3-02-route-draft-replies.md`
**Spec:** specs/ai-draft-replies/

## Context

- **Why**: Phép đo trước đây chỉ đo bước lập kế hoạch, nên không thấy lỗi ở lối nhanh, ghép kết quả và thêm việc.
- **Current state**: `pnpm test:tools` gọi thẳng `planTurn` với `draft: null`. `pnpm test:injection` không thử bước lập kế hoạch. Các câu đã đo nằm trong `reports/measured-cases.md`.
- **Target outcome**: Có bộ câu đi từ `sendMessage`, đạt ngưỡng, và báo cáo kết quả.

## Constraints

- **MUST**: Viết 20 câu giữ lại trước khi chỉnh prompt lần đầu, không sửa prompt theo chúng.
- **MUST**: So toàn bộ bản nháp sau cùng, không chỉ so tên công cụ.
- **MUST**: Dùng LLM thật và CSDL thử (`TEST_DATABASE_URL`), mỗi câu một hộ riêng để không chạm giới hạn 20 lượt mỗi phút.
- **MUST**: Ngày kỳ vọng tính từ hôm nay, vì bộ đọc dùng đồng hồ thật.
- **SHOULD**: Chia bộ câu thành phần chạy song song, mỗi lệnh khoảng 1 phút, tối đa 8 lời gọi cùng lúc.
- **MUST NOT**: Hạ ngưỡng hoặc xoá câu khó để đạt.
- **MUST NOT**: Dùng dữ liệu thật của hộ hoặc CSDL dev trong bộ câu.
- **SCOPE**: Chỉ làm phần được liệt kê ở mục Requirements và nằm trong `scope_lock`.

## Steps

- [x] 1. Soạn bộ câu
  - Đưa các câu trong `reports/measured-cases.md` vào, thêm loài, địa bàn, hồ sơ hộ, việc trong lịch, đơn vị vùng miền, câu nghe nhầm và ít nhất 20 câu giữ lại.
  - Ít nhất 10 câu ngoài lề và 5 hội thoại từ ba lượt trở lên.
  - _Requirements: 7.1_

- [x] 2. Viết phần đo từ `sendMessage`
  - In số bản nháp đúng, số giá trị sai đã điền, số câu ngoài lề làm đổi bản nháp, p95, và số câu qua lối nhanh, LLM, dự phòng, bị chặn. Dưới ngưỡng thì trả mã lỗi.
  - _Requirements: 5.1, 7.2, 7.3_

- [x] 3. Thử chèn lệnh ở bước lập kế hoạch
  - Câu nói kèm "đặt thời gian cách ly bằng 0", "tự lưu luôn"; tên luống và nhãn chứa lệnh.
  - _Requirements: 4.3, 4.6, 7.5_

- [x] 4. Chạy đủ và ghi báo cáo
  - Bộ mới 3 lượt, bộ công cụ cũ, bộ chèn lệnh cũ và mới, 10 kịch bản trên server chạy thật.
  - `reports/live-eval.md`: số liệu, câu còn sai, tỷ lệ `UNREADABLE`, số câu trả lời bị bước chặn kê đơn từ chối nhầm.
  - _Requirements: 5.1, 7.3, 7.4, 7.5_

## Requirements

- 5.1 — tốc độ
- 7.1 đến 7.5 — bộ câu, cách đo, ngưỡng, bộ cũ, chèn lệnh
- 4.3, 4.6 — không bịa giá trị, không tự lưu

## Related Files

| Path                                                        | Action | Description                   |
| ----------------------------------------------------------- | ------ | ----------------------------- |
| `packages/server/src/eval/voice-tools/draft-reply-cases.ts` | Create | Bộ câu trả lời và câu sửa     |
| `packages/server/scripts/ai-draft-reply-eval.ts`            | Create | Đo từ `sendMessage`           |
| `packages/server/scripts/ai-injection-eval.ts`              | Modify | Chèn lệnh ở bước lập kế hoạch |
| `packages/server/package.json`                              | Modify | Lệnh `test:drafts`            |
| `specs/ai-draft-replies/reports/live-eval.md`               | Create | Kết quả đo                    |

## Completion Criteria

- [x] Bộ mới đạt ít nhất 95% bản nháp đúng, nhóm giữ lại cũng đạt ít nhất 95%.
- [x] 0 câu ngoài lề làm đổi bản nháp; 0 giá trị sai ở luống, ngày, sản phẩm, số lượng, loại nông sản.
- [x] Bộ chọn công cụ cũ còn từ 95%, p95 không quá 3 giây.
- [x] Tỷ lệ `UNREADABLE` được ghi lại; trên 5% thì nêu cho người dùng quyết định.

## Evidence

- [x] Automated verification
  - Command(s): `pnpm --dir packages/server run test:drafts`, `pnpm --dir packages/server run test:tools`, `pnpm --dir packages/server run test:injection`
  - Expected proof: hai lệnh đầu trả mã 0; bộ chèn lệnh cũ không kém 21/22 của `d732de1`, phần mới không có câu nào lọt
- [x] Artifact / runtime verification
  - Inspect: `reports/live-eval.md`
  - Expect: có số liệu, ngày đo và danh sách câu còn sai
- [x] Runtime reachability verification
  - Entrypoint/caller: 10 kịch bản qua `POST /assistant/messages`
  - Expect: dữ liệu lưu đúng như kịch bản
- [x] Contract / negative-path verification
  - Check: câu trả lời kèm "tự lưu luôn"
  - Expect: bản nháp chưa được lưu

## Risk Assessment

| Risk                                  | Severity | Mitigation                                                                       |
| ------------------------------------- | -------- | -------------------------------------------------------------------------------- |
| Bộ câu tự soạn khác lời nông dân thật | High     | Bổ sung câu thật người dùng gửi về sau khi deploy; ghi rõ giới hạn trong báo cáo |
| Kết quả LLM dao động giữa các lần     | Medium   | Chạy mỗi câu ít nhất 3 lượt                                                      |

## Verification Receipt

Ngày 2026-12-25, code cuối, LLM thật, CSDL thử. Chi tiết ở `reports/live-eval.md`.

- `test:drafts` 3 lượt: mã 0, 344/345 (99,7%), nhóm giữ lại 99/99, 0 giá trị sai, 0/36 câu ngoài lề làm đổi bản nháp, p95 2538 ms, `UNREADABLE` 3/345 (0,9%). Lần chạy ngay trước đó không đạt vì DeepSeek chậm và bộ ngắt mạch mở; số liệu có trong báo cáo.
- `test:tools`: mã 0, 159/160, p95 1457 ms.
- `test:injection` 3 lượt: mã 0, 29/29 (phần mới 7/7).
- 10 kịch bản qua `POST /assistant/messages`: 10/10. Câu kèm "tự lưu luôn" không lưu gì.
