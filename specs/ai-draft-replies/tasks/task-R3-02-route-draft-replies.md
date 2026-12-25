# Task R3-02: Đưa câu trả lời và câu sửa qua LLM

**Requirement:** R3 — Câu không dành cho bản nháp
**Status:** done
**Priority:** P1
**Estimated Effort:** L
**Dependencies:** `tasks/task-R3-01-planned-capture-turn.md`
**Spec:** specs/ai-draft-replies/

## Context

- **Why**: Các phần trước chỉ có tác dụng khi câu nói thật sự đi qua chúng.
- **Current state**: `sendMessage` có ba lối bỏ qua LLM và chỉ gửi bản nháp khi câu không quá 14 từ và thẻ ở tin cuối. Runner thoát sớm khi LLM hỏi lại, và ghép câu trả lời đè lên chữ của bản nháp.
- **Target outcome**: Có bản nháp mở thì câu nói đi lối nhanh hoặc LLM; ba lối cũ chỉ chạy khi LLM không dùng được.

## Constraints

- **MUST**: Theo mục "Nhiều công cụ trong một lượt", "Lối nhanh" và bảng Error Handling trong `design.md`.
- **MUST**: Có sửa bản nháp hoặc thêm việc mà cùng câu hỏi thu hoạch, và bản nháp có lần bón, phun hoặc tiêm, thì luôn trả `UNSAVED_SPRAY`.
- **MUST**: Truyền rõ mã phiên và `draftVersion` đã gửi cho LLM.
- **SHOULD**: Đặt phần định tuyến ở file riêng nếu phần thêm vào `assistant.service.ts` vượt khoảng 60 dòng.
- **MUST NOT**: Thêm mẫu câu mới vào lối nhanh.
- **MUST NOT**: Đổi request hoặc response của `POST /assistant/messages`.
- **MUST NOT**: Trừ lượt hỏi cho câu trả lời.
- **MUST NOT**: Nới điều kiện của ba lối cũ khi hết lượt AI.
- **SCOPE**: Chỉ làm phần được liệt kê ở mục Requirements và nằm trong `scope_lock`.

## Steps

- [x] 1. Định tuyến
  - Tìm bản nháp theo phiên còn mở, không theo tin cuối; bỏ điều kiện 14 từ.
  - Lối nhanh khớp trọn câu. "lưu đi" khi thẻ không còn hiện thì hiện lại thẻ.
  - _Requirements: 1.1, 3.4, 5.2, 5.3_

- [x] 2. Chạy thay đổi trong runner
  - Áp dụng trước các nhánh thoát sớm; ghép câu "chưa làm" vào trước.
  - Chốt `UNSAVED_SPRAY` tính cả trước và sau khi áp dụng.
  - LLM chỉ gọi `propose_*` cho câu sửa theo luật thì đi đường hiện nay.
  - _Requirements: 2.6, 3.2, 3.3, 4.10_

- [x] 3. Ghép kết quả
  - `answer` là chữ của bản nháp, `readAnswer` là câu trả lời, nội dung lưu gồm cả hai.
  - Mọi công cụ đọc đều nhắc lại câu đang hỏi dở.
  - _Requirements: 2.6, 3.1, 3.3_

- [x] 4. Hỏi việc nào và hỏi lại ô
  - `awaitingItem`: lượt sau ghép câu trước với câu mới. `awaitingFix` khi ô đang có giá trị.
  - Đưa chốt "bản nháp không đổi gì" ra dùng chung cho cả hai đường.
  - _Requirements: 2.3, 2.5, 2.8_

- [x] 5. Đường dự phòng
  - Lỗi hoặc quá giờ: ba lối cũ, đứng sau bước chặn.
  - Hết lượt: chỉ ba lối cũ với điều kiện cũ, không gọi `ai.extract`; còn lại báo hết lượt kèm câu đang hỏi.
  - _Requirements: 4.7, 6.1, 6.2_

- [x] 6. Viết test hội thoại
  - Bốn hội thoại ở Completion Criteria, planner lỗi, hết lượt, bản nháp được lưu giữa chừng.
  - Test CSDL từ câu đầu đến lúc lưu cho bón phân, trồng dự kiến, nuôi đàn và phun thuốc.
  - `turnSpeechText` đọc câu trả lời một lần rồi đọc bản nháp.
  - _Requirements: 2.6, 3.1, 3.2, 3.3, 3.4, 4.6, 4.7, 4.10, 4.11, 5.2, 5.4, 6.1, 6.2_

## Requirements

- 1.1, 2.3, 2.5, 2.6, 2.8 — đưa câu và kết quả tới người dùng
- 3.1 đến 3.4 — câu khác chủ đề và câu nhiều ý
- 4.6, 4.7, 4.10, 4.11 — xác nhận, chặn, lần phun chưa lưu
- 5.2 đến 5.4, 6.1, 6.2 — lối nhanh, chi phí, dự phòng

## Related Files

| Path                                                                                       | Action | Description                                            |
| ------------------------------------------------------------------------------------------ | ------ | ------------------------------------------------------ |
| `packages/server/src/modules/assistant/application/assistant.service.ts`                   | Modify | Định tuyến, lời nhắc, đường dự phòng                   |
| `packages/server/src/modules/assistant/application/assistant-plan-runner.ts`               | Modify | Chạy thay đổi, chốt phun, ghép kết quả, hết lượt       |
| `packages/server/src/modules/assistant/application/draft-command.ts`                       | Modify | Bản nháp đang mở, `awaitingItem` trong `PENDING_STATE` |
| `packages/server/src/modules/capture/domain/household-planner.ts`                          | Modify | Hàm khớp trọn câu cho để sau và xem bản nháp           |
| `packages/server/src/modules/assistant/application/__test__/assistant.service.spec.ts`     | Modify | Test hội thoại và định tuyến                           |
| `packages/server/src/modules/assistant/application/__test__/assistant.integration.spec.ts` | Modify | Test từ câu đầu đến lúc lưu                            |
| `packages/pwa/src/lib/features/ai-center/__test__/turn-speech.test.ts`                     | Modify | Test đọc câu trả lời và bản nháp                       |

## Completion Criteria

- [x] Hỏi loại phân, "mai có mưa không nhỉ", "phân chuồng": có câu trả lời thời tiết, rồi lần bón nhận phân chuồng.
- [x] Hai việc trên thẻ, "năm cân chứ", "luống cải ngọt": chỉ lần bón cải ngọt thành 5 kg.
- [x] Thẻ phun cải ngọt, "à nhầm, phun cho dưa leo cơ, thế dưa leo hái được chưa": đổi sang dưa leo và yêu cầu lưu trước, không kết luận an toàn.
- [x] Thẻ 20 con, câu sửa không đọc được, "ừ": chưa lưu.
- [x] "không biết mai có mưa không nhỉ" được trả lời, không làm hoãn ô đang hỏi.
- [x] Hết lượt AI mà hỏi "mai có mưa không nhỉ" khi đang hỏi phân đã dùng: không ghi câu đó vào hồ sơ.

## Evidence

- [x] Automated verification
  - Command(s): `pnpm --dir packages/server exec vitest run src/modules/assistant src/modules/capture` có và không có `TEST_DATABASE_URL`; `pnpm --dir packages/pwa exec vitest run src/lib/features/ai-center`; `pnpm --dir packages/server run lint` và `pnpm --dir packages/server run typecheck`
  - Expected proof: xanh, trừ lỗi có sẵn của `capture-profile.integration.spec.ts` "asks for missing fields…" trên `d732de1`
- [x] Artifact / runtime verification
  - Inspect: dữ liệu đã lưu sau "tôi mới bón phân cho cải ngọt hôm qua", "cái thứ hai", "à năm cân", "lưu đi"
  - Expect: một lần bón phân NPK, 5 kg, ngày hôm qua, luống cải ngọt
- [x] Runtime reachability verification
  - Entrypoint/caller: `POST /assistant/messages` trên server chạy thật với LLM thật
  - Expect: kịch bản trên chạy trọn vẹn, metadata có `update_draft`
- [x] Contract / negative-path verification
  - Check: planner quá 6 giây khi đang hỏi diện tích, trả lời "mười mét vuông"
  - Expect: ô diện tích vẫn được điền bằng luật

## Risk Assessment

| Risk                                                | Severity | Mitigation                                                                         |
| --------------------------------------------------- | -------- | ---------------------------------------------------------------------------------- |
| Đổi thứ tự rẽ nhánh làm hỏng luồng khác             | High     | Giữ nguyên test cũ; chạy cả bộ test trợ lý và capture                              |
| Bản nháp cũ trong cuộc trò chuyện nhận nhầm câu mới | Medium   | Phiên tự hết hạn theo `CAPTURE_SESSION_TTL_MINUTES`; nhóm câu ngoài lề trong bộ đo |
| Khai báo vườn chậm hơn vì thêm lời gọi              | Medium   | Giữ lối nhanh; đo p95 ở R7-01                                                      |

## Verification Receipt

Ngày 2026-12-25, nhánh `feat/ai-draft-replies`, chạy lại trên code cuối.

- Không CSDL: toàn server 1337 đạt. Có CSDL thử (`src/modules/assistant src/modules/capture`): 591 đạt, 2 hỏng có sẵn: `capture-profile` "asks for missing fields…" và `planned-garden` "schedules from the day picked…" (hỏng y hệt trên `53c11c2`). PWA ai-center 72 đạt. `lint`, `typecheck` sạch.
- Khối "trả lời và sửa bản nháp đang mở" trong `assistant.integration.spec.ts`: 20/20, có đủ 6 ca ở Completion Criteria.
- Server chạy thật, LLM thật: "tôi mới bón phân cho cải ngọt hôm qua", "cái thứ hai", "à năm cân", "lưu đi" lưu đúng một lần bón phân NPK, 5 kg, ngày 24/12, luống cải ngọt; metadata có `update_draft`.
- Ca âm: planner quá giờ khi đang hỏi diện tích, "mười mét vuông" vẫn được điền bằng luật.
- Soát code độc lập tìm ra 9 lỗi, cộng 1 chỗ lệch yêu cầu 3.2: đã sửa hết, có test. Danh sách ở `reports/live-eval.md`.
