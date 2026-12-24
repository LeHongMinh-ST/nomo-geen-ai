# Task R3-01: Trần 200 lời gọi AI mỗi hộ trong 24 giờ

**Requirement:** R3 — Trần chống spam AI
**Status:** pending
**Priority:** P1
**Estimated Effort:** M
**Dependencies:** `tasks/task-R2-01-charge-questions.md`
**Spec:** specs/subscription-plans-admin/

## Context

- **Why**: Ghi nhật ký, nghe và đọc không trừ lượt nhưng vẫn tốn tiền.
- **Current state**: Mọi lời gọi qua `ModelRouterService.execute`, đã ghi `AiCallLog` có `householdId` và chỉ mục `(householdId, createdAt)`.
- **Target outcome**: Hộ vượt trần bị từ chối trước khi gọi nhà cung cấp, và thấy câu nói rõ lý do ở mọi nơi.

## Constraints

- **MUST**: Chỉ chặn khi `QUOTA_ENFORCED=true`
- **MUST**: Mã `AI_DAILY_LIMIT`, HTTP 429
- **MUST**: Không đếm và không chặn `rag.*`
- **SHOULD**: Đếm bằng một truy vấn trên chỉ mục sẵn có; đếm cả TTS tự host cho đơn giản
- **MUST NOT**: Thêm bảng đếm hay Redis; coi lỗi trần là lỗi thử lại được
- **SCOPE**: Chỉ làm phần nêu trong task này và `scope_lock`; không thêm tính năng ngoài phạm vi.

## Steps

- [ ] 1. Đếm trong `AiCallLogService`
  - `countRecent(householdId, since)` trả tổng mọi dòng trừ `useCase` bắt đầu bằng `rag.`, và số dòng `speech.asr`.
  - Lỗi khi đếm thì cho qua, vì đây là trần chống lạm dụng chứ không phải sổ tính tiền.
  - _Requirements: 3.1, 3.2_

- [ ] 2. Chặn đầu `ModelRouterService.execute`
  - Mục đích: một chỗ bao mọi đường gọi AI.
  - Không có `context.householdId` thì bỏ qua. Mã lỗi không nằm trong `RETRYABLE_ERROR_CODES`.
  - Cộng số lời gọi đang chạy của hộ, giữ trong một `Map` ở bộ nhớ và giảm trong `finally`. API production chạy một tiến trình nên đủ dùng.
  - Hằng `AI_CALLS_PER_DAY = 200`, `ASR_CALLS_PER_DAY = 60` đặt cạnh hàm. Phụ thuộc mới là `@Optional()` vì `scripts/rag-runtime.ts` và `eval/vision` dựng service bằng tay.
  - _Requirements: 3.1, 3.3, 3.5, 3.6_

- [ ] 3. Giới hạn tệp âm thanh
  - `SpeechService` từ chối tệp lớn hơn 2 MB trước khi gọi ASR, ở cả `transcribeUpload` và `transcribeMedia`.
  - Trước khi chốt 2 MB, đo dung lượng một bản ghi 60 giây từ PWA trên Chrome và Safari; nếu vượt thì báo lại người dùng thay vì tự nâng.
  - _Requirements: 3.6_

- [ ] 4. Đưa câu báo chạm trần tới người dùng
  - Mục đích: trợ lý đang nuốt mã lỗi lạ và mời người dùng thử lại ngay.
  - `tryPlanTurn`: bắt `AI_DAILY_LIMIT` từ bước lập kế hoạch và từ từng kết quả đọc, trả một câu cố định theo mẫu `RATE_LIMITED_ANSWER`. Nhánh không có planner và `CaptureService` cũng vậy.
  - `API` gọi trực tiếp giữ HTTP 429. Trần 20 lượt/phút và 400 lượt/ngày của planner giữ nguyên.
  - _Requirements: 3.1_

- [ ] 5. Rà các nơi gọi có truyền `householdId`
  - Kiểm `transcribe`, `synthesize`, `extractIntent`, lập kế hoạch và xem ảnh; chỗ nào thiếu thì truyền thêm.
  - _Requirements: 3.2_

- [ ] 6. Test
  - Unit: 199 cho qua, 200 chặn, 60 lời gọi nghe chặn, 10 lời gọi song song khi còn 1 chỗ chỉ một được qua, `rag.*` không chặn, công tắc tắt thì không đếm.
  - `POST /assistant/messages` khi chạm trần ở bước lập kế hoạch và ở bước trả lời đều trả câu cố định.
  - Trợ lý: đang có bản nháp và đã chạm trần, câu "lưu đi" vẫn lưu được.
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6_

## Requirements

- 3.1–3.6 — trần chung và âm thanh

## Related Files

| Path                                                                                       | Action | Description                 |
| ------------------------------------------------------------------------------------------ | ------ | --------------------------- |
| `packages/server/src/modules/ai-gateway/application/ai-call-log.service.ts`                | Modify | Đếm                         |
| `packages/server/src/modules/ai-gateway/application/model-router.service.ts`               | Modify | Chặn                        |
| `packages/server/src/modules/ai-gateway/application/__test__/model-router.service.spec.ts` | Modify | Bổ sung giả lập và ca mới   |
| `packages/server/src/modules/speech/application/speech.service.ts`                         | Modify | Giới hạn tệp                |
| `packages/server/src/modules/assistant/application/assistant.service.ts`                   | Modify | Câu chạm trần               |
| `packages/server/src/modules/capture/application/capture.service.ts`                       | Modify | Không nuốt `AI_DAILY_LIMIT` |
| `packages/server/src/modules/assistant/application/__test__/assistant.integration.spec.ts` | Modify | Lưu bản nháp khi chạm trần  |

## Completion Criteria

- [ ] Lời gọi thứ 201 không tới nhà cung cấp
- [ ] Lưu bản nháp vẫn chạy khi đã chạm trần

## Evidence

- [ ] Automated verification
  - Command(s): `pnpm --dir packages/server run typecheck && pnpm --dir packages/server run lint && TEST_DATABASE_URL=<DB có tên chứa "test"> pnpm --dir packages/server exec vitest run src/modules/ai-gateway src/modules/speech src/modules/assistant`
  - Expected proof: mọi test đạt
- [ ] Artifact / runtime verification
  - Inspect: `EXPLAIN` của truy vấn đếm
  - Expect: dùng chỉ mục `(householdId, createdAt)`
- [ ] Runtime reachability verification
  - Entrypoint/caller: `ModelRouterService.execute`
  - Expect: được `AiGatewayService` gọi cho mọi năng lực
- [ ] Contract / negative-path verification
  - Check: gọi `/speech` khi đã chạm trần
  - Expect: HTTP 429, mã `AI_DAILY_LIMIT`, không ghi thêm `AiCallLog`

## Risk Assessment

| Risk                      | Severity | Mitigation                                                                                            |
| ------------------------- | -------- | ----------------------------------------------------------------------------------------------------- |
| Người dùng thật chạm trần | Medium   | Một câu hỏi tốn 3–5 lời gọi nên 200 tương đương khoảng 40–60 câu mỗi ngày; xem lại sau khi có số liệu |
| Âm thanh nén mạnh vẫn dài | Medium   | Xấu nhất khoảng 53.000đ mỗi ngày cho một tài khoản cố tình phá; xem mục Risks trong `research.md`     |
