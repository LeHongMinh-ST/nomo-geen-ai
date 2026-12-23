# Task R1-01: Kiểm chứng lời nghe và từ sửa

**Requirement:** R1 — Hiểu đúng câu nói qua STT
**Status:** pending
**Priority:** P1
**Estimated Effort:** M
**Dependencies:** `tasks/task-R11-01-not-done-guard.md`
**Spec:** specs/voice-tool-orchestration/

## Context

- **Why**: LLM sửa được lỗi nghe, nhưng cũng sửa sai và bịa giá trị. Server phải quyết định tin phần nào.
- **Current state**: Chưa có bước nào so kết quả LLM với câu nghe được. Provider STT trả `confidence: 0.8` cố định.
- **Target outcome**: Hai hàm thuần `checkHeard` và `supportedBy` theo đúng luật trong `design.md`, có test từ các câu đã đo.

## Constraints

- **MUST**: Giữ dấu tiếng Việt khi xét phủ định: "đừng", "đúng" và "dùng" khác nhau.
- **MUST**: Là hàm thuần: không I/O, không gọi LLM.
- **SHOULD**: Dùng lại `normalizeText`, `VI_NUMBER_TOKEN_SOURCE` và `hasQuestionCue`.
- **MUST NOT**: Thêm thư viện so chuỗi; Levenshtein chỉ cần khoảng mười dòng.
- **MUST NOT**: Dựng bảng luật ngữ âm tiếng Việt.
- **SCOPE**: Chỉ làm phần được liệt kê ở mục Requirements và nằm trong `scope_lock`.

## Steps

- [ ] 1. Viết `checkHeard`
  - Mục đích: chỉ nhận từ sửa có căn cứ.
  - File `heard-evidence.ts`; áp dụng 5 luật theo thứ tự trong `design.md`; hằng số `MAX_MISHEARD_DISTANCE = 0.35` có chú thích `ponytail:` về việc cần chỉnh theo giọng thật.
  - Không có cặp nào hợp lệ thì `understood` bằng `heard`.
  - _Requirements: 1.2, 1.3, 1.4, 1.5_

- [ ] 2. Viết `supportedBy` và nối `saidNotDone`
  - Mục đích: LLM không điền được giá trị người dùng chưa nói.
  - `supportedBy` trả giá trị nếu là một đoạn trong câu đã hiểu, nếu không thì `null`.
  - `notDone` gọi `saidNotDone` của task R11-01 trên mệnh đề chứa `heard`; không viết luật thứ hai.
  - _Requirements: 3.3, 4.3_

- [ ] 3. Bỏ độ tin cậy giả của STT
  - Mục đích: không để bên sau tin vào một số không có thật.
  - `AsrResult.confidence` thành tuỳ chọn; xoá `0.8` ở hai provider; response và kiểu phía PWA cũng thành tuỳ chọn.
  - _Requirements: 1.6_

- [ ] 4. Viết test từ hai phép đo
  - Nhận: `cải ngon→cải ngọt`, `cười→tưới`, `rời→dời`, `Giao muống→rau muống`, `cá dô phi→cá rô phi`.
  - Loại: `ba xào→cải bẹ xanh`, sửa số, sửa tên thuốc, sửa khi gõ phím, `heard` không có trong câu.
  - Câu có hai mệnh đề: `heard` "tưới rồi" trong "tưới rồi, mai bón" không bị coi là chưa làm.
  - _Requirements: 1.3, 1.4, 1.5, 3.3, 4.3_

## Requirements

- 1.2 đến 1.6 — kiểm từ sửa, bỏ độ tin cậy giả
- 3.3 — giá trị phải có trong câu đã hiểu
- 4.3 — không ghi việc bị phủ định

## Related Files

| Path                                                                                  | Action | Description           |
| ------------------------------------------------------------------------------------- | ------ | --------------------- |
| `packages/server/src/modules/assistant/domain/heard-evidence.ts`                      | Create | Hai hàm thuần         |
| `packages/server/src/modules/assistant/domain/__test__/heard-evidence.spec.ts`        | Create | Test theo câu đã đo   |
| `packages/server/src/modules/ai-gateway/domain/ai.ports.ts`                           | Modify | `confidence` tuỳ chọn |
| `packages/server/src/modules/ai-gateway/infrastructure/deepseek.provider.ts`          | Modify | Bỏ 0.8                |
| `packages/server/src/modules/ai-gateway/infrastructure/openai-compatible.provider.ts` | Modify | Bỏ 0.8                |
| `packages/server/src/modules/speech/application/speech.service.ts`                    | Modify | Chuyển tiếp khi có    |
| `packages/pwa/src/lib/kernel/api/types.ts`                                            | Modify | Kiểu tuỳ chọn         |

## Completion Criteria

- [ ] Mọi câu trong bảng của `research.md` có test và cho kết quả như bảng.
- [ ] Câu gõ phím không bao giờ bị thay từ.
- [ ] Không còn `confidence: 0.8` ở provider STT.

## Evidence

- [ ] Automated verification
  - Command(s): `pnpm --dir packages/server exec vitest run src/modules/assistant/domain src/modules/speech src/modules/ai-gateway` và `pnpm --dir packages/server run lint && pnpm --dir packages/server exec tsc --noEmit -p tsconfig.build.json`
  - Expect: tất cả xanh
- [ ] Artifact / runtime verification
  - Inspect: response của `POST /speech/asr/upload` ở dev
  - Expect: không có `confidence` khi dùng DeepSeek
- [ ] Runtime reachability verification
  - Entrypoint/caller: `plan-turn.ts` ở task R4-01 gọi hai hàm này
  - Expect: hoãn có chủ đích sang task R4-01
- [ ] Contract / negative-path verification
  - Check: `{from:'năm', to:'cải ngọt'}` và `to` ngoài từ vựng
  - Expect: cả hai bị loại, câu giữ nguyên

## Risk Assessment

| Risk                                                    | Severity | Mitigation                                  |
| ------------------------------------------------------- | -------- | ------------------------------------------- |
| Ngưỡng 0,35 quá rộng hoặc quá chặt với giọng địa phương | Medium   | Hằng số một chỗ, đo lại ở task R6-01        |
| Client cũ đọc `confidence`                              | Low      | PWA không dùng trường này ở luồng giọng nói |
