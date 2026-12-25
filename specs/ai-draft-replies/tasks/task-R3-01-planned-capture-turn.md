# Task R3-01: Lượt capture theo kế hoạch của LLM

**Requirement:** R3 — Câu không dành cho bản nháp
**Status:** done
**Priority:** P1
**Estimated Effort:** M
**Dependencies:** `tasks/task-R2-01-apply-draft-changes.md`
**Spec:** specs/ai-draft-replies/

## Context

- **Why**: `submitTurn` hiện bỏ mất việc mới cùng loại và đọc cả câu vào bản nháp cũ.
- **Current state**: Đang mở thẻ tưới rau muống mà nói "tôi còn tưới cả cải ngọt nữa" thì việc mới mất, thẻ cũ hiện lại. Không có cách bỏ một việc khỏi bản nháp.
- **Target outcome**: `submitTurn` nhận `planned`: bỏ việc, đặt ô, thêm việc rồi hỏi tiếp hoặc xin xác nhận.

## Constraints

- **MUST**: Theo đúng bảy bước "Áp dụng (capture)" trong `design.md`.
- **MUST**: Không có `planned` thì `submitTurn` chạy y như trước task này.
- **MUST**: Sai `draftVersion` hoặc phiên đã đóng thì không đổi gì và không tạo phiên mới.
- **SHOULD**: Đặt nhánh `planned` trong hàm riêng, vì `capture.service.ts` đã hơn 2000 dòng.
- **MUST NOT**: Gọi `confirm` từ nhánh này.
- **MUST NOT**: Đọc cả câu của người dùng vào một việc đang có.
- **SCOPE**: Chỉ làm phần được liệt kê ở mục Requirements và nằm trong `scope_lock`.

## Steps

- [x] 1. Kiểm phiên và phiên bản
  - Dùng lại mã lỗi `DRAFT_VERSION_CONFLICT` và `INVALID_CAPTURE_STATE`.
  - _Requirements: 4.11_

- [x] 2. Bỏ việc và thêm việc
  - Việc mới dựng từ `heard` đã cắt các đoạn `said`.
  - Vừa bỏ đúng một việc thì việc mới lấy luống và ngày của nó khi câu không nói.
  - Bỏ hết mà không có việc mới thì giữ nguyên và hỏi có hủy không.
  - _Requirements: 2.7, 3.2, 3.3_

- [x] 3. Nhận ra việc nhắc lại
  - Cùng loại và cùng nơi, hoặc chưa rõ nơi, thì điền vào việc đang có thay vì thêm.
  - _Requirements: 3.2_

- [x] 4. Trạng thái và câu hỏi tiếp
  - Còn `problems` thì `CLARIFYING` và lưu ô đang hỏi để lượt sau biết.
  - Không còn thì đọc lại toàn bộ bản nháp.
  - _Requirements: 2.5, 2.6_

- [x] 5. Viết test
  - Thêm việc cùng loại khác luống, đổi tưới thành phun, vừa trả lời vừa kể việc khác, phiên đã lưu.
  - _Requirements: 2.7, 3.2, 3.3, 4.6, 4.11_

## Requirements

- 2.5 đến 2.7 — hỏi lại, đọc lại, đổi loại việc
- 3.2, 3.3 — thêm việc
- 4.6, 4.11 — không tự lưu, bản nháp đổi giữa chừng

## Related Files

| Path                                                                                       | Action | Description               |
| ------------------------------------------------------------------------------------------ | ------ | ------------------------- |
| `packages/server/src/modules/capture/application/drafting/capture-planned-turn.ts`         | Create | Nhánh `planned`           |
| `packages/server/src/modules/capture/application/__test__/capture-planned-turn.spec.ts`    | Create | Test nhánh `planned`      |
| `packages/server/src/modules/capture/application/capture.service.ts`                       | Modify | `turnOptions.planned`     |
| `packages/server/src/modules/capture/application/__test__/garden-loop.integration.spec.ts` | Modify | Một kịch bản với CSDL thử |

## Completion Criteria

- [x] Thẻ tưới rau muống, thêm "tôi còn tưới cả cải ngọt nữa": thẻ có hai việc.
- [x] "NPK, mà sáng nay tôi còn tưới rau muống nữa": lần bón giữ ngày cũ, có thêm việc tưới sáng nay.
- [x] "tôi phun thuốc AbaGreen 3.6EC chứ có tưới đâu": hết việc tưới, có lần phun cùng luống.
- [x] Phiên đã lưu: không có phiên mới, dữ liệu đã lưu không đổi.

## Evidence

- [x] Automated verification
  - Command(s): `pnpm --dir packages/server exec vitest run src/modules/capture` có và không có `TEST_DATABASE_URL`, và `pnpm --dir packages/server run lint` và `pnpm --dir packages/server run typecheck`
  - Expected proof: xanh, trừ lỗi có sẵn của `capture-profile.integration.spec.ts` "asks for missing fields…" trên `d732de1`
- [x] Artifact / runtime verification
  - Inspect: bảng `EntityDraft` sau kịch bản đổi tưới thành phun trong test CSDL
  - Expect: một bản ghi `record_input_application`, không còn bản ghi tưới
- [x] Runtime reachability verification
  - Entrypoint/caller: `captureFlow` truyền `planned`
  - Expect: được nối ở R3-02
- [x] Contract / negative-path verification
  - Check: `planned.draftVersion` cũ hơn bản hiện tại
  - Expect: `DRAFT_VERSION_CONFLICT`, bản nháp không đổi

## Risk Assessment

| Risk                                    | Severity | Mitigation                                                     |
| --------------------------------------- | -------- | -------------------------------------------------------------- |
| Nhắc lại việc cũ bị thêm thành việc mới | High     | So loại và nơi trước khi thêm; chưa rõ nơi thì coi là nhắc lại |
| Bỏ nhầm việc                            | High     | Chỉ bỏ khi có `DROP` của LLM và đọc lại bản nháp trước khi lưu |

## Verification Receipt

Ngày 2026-12-25, nhánh `feat/ai-draft-replies`.

- `pnpm exec vitest run src/modules/capture` không CSDL: xanh. Có `TEST_DATABASE_URL` (Postgres tạm): 289 đạt, 2 hỏng có sẵn: `capture-profile` "asks for missing fields…" và `planned-garden` "schedules from the day picked…" (12 việc thay vì 32). Test thứ hai hỏng y hệt khi chạy trên commit gốc `53c11c2`.
- Test CSDL "đổi tưới thành phun": bảng `EntityDraft` còn đúng một bản ghi `record_input_application` cùng luống, không còn bản ghi tưới, chưa có `EventLog` nào.
- Ca âm: `draftVersion` cũ báo `DRAFT_VERSION_CONFLICT`, phiên đã lưu báo `INVALID_CAPTURE_STATE`; bản nháp, nhật ký và số phiên không đổi.
- `lint` và `typecheck` sạch. `captureFlow` truyền `planned` ở R3-02.
- Thêm so với `design.md`: `PlannedTurn.problems` để ô bị bước đọc câu loại cũng được hỏi lại bằng cùng một câu.
