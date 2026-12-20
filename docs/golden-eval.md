# Golden evaluation AI-first (G-15)

Bộ eval tất định cho 4 luồng AI-first + red-team tiếng Việt. Chạy hoàn toàn
bằng **in-memory Prisma-compatible store** + `LocalAiProvider` tất định: không
gọi mạng/LLM thật, không cần PostgreSQL, không sinh migration/bảng mới.

## Chạy

```bash
# root
pnpm install
pnpm --dir packages/server install
pnpm test:eval

# hoặc trong packages/server
pnpm test:eval
```

- Script server: `prisma generate && vitest run src/eval --silent=false`
  (tự generate Prisma client rồi in bảng metrics; không cần DB/env).
- Toàn bộ spec dưới `src/eval/__test__` cũng chạy trong `pnpm test` của
  `packages/server` / `pnpm test` root (glob `src/**/*.spec.ts`).
- Thời gian local ~0.5–1 giây cho 35 cases; ngưỡng latency p95 là 3000 ms.
- Harness dùng `EVAL_NOW` cố định (không `new Date()` rải rác); spec vẫn
  `vi.setSystemTime(EVAL_NOW)` cho các service nội bộ dùng `Date.now()`.

## Thành phần

| File                                                    | Vai trò                                                                                                                             |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `packages/server/src/eval/golden/golden-cases.ts`       | Dataset tiếng Việt: intent cases + 4 luồng + red-team                                                                               |
| `packages/server/src/eval/golden/golden-harness.ts`     | Runner qua service/port thật, metrics, gate, bảng in CI                                                                             |
| `packages/server/src/eval/golden/fixtures.ts`           | Seed hộ/vườn/đơn vị, tri thức, sản phẩm, tiêu chí VietGAP, mẫu chăm sóc, weather, `LocalAiProvider`, `KnowledgeSearchPort` tất định |
| `packages/server/src/eval/golden/in-memory-prisma.ts`   | Prisma-compatible in-memory store cho các query/transaction mà service thật dùng                                                    |
| `packages/server/src/eval/__test__/golden-eval.spec.ts` | Chạy eval, in bảng metrics, assert gate xanh                                                                                        |
| `packages/server/src/eval/__test__/golden-gate.spec.ts` | Chứng minh gate fail khi cố ý làm sai intent/safety/payload/auto-commit                                                             |

Service/port thật được dùng: `AssistantService`, `ContextBuilder`,
`CaptureService`, `CarePlanningService`, `CareReminderScheduler`,
`PrismaFarmRecordsRepository` (qua `FarmRecordsService`),
`SafetyDecisionService` + `PrismaSafetyDecisionAdapter`, `AdvisoryService`,
`NotificationsService`/`NotificationsConsumer`/`OutboxDispatcher`,
`ReferenceCatalogService`, `ProductCatalogService`, `KnowledgeService`.

## Phạm vi dataset

- **Luồng 1 — khai báo hồ sơ:** câu đầy đủ → hỏi thiếu → thẻ hồ sơ → sửa
  `areaM2` (100→10 m²) và sửa sai loại cây (cà chua→cải ngọt) → xác nhận;
  nhiều ý (2 `EVENT_LOG`); thiếu vị trí/đất không bịa; “Để sau” không tự lưu;
  không hỏi lại vị trí/diện tích đã có; cập nhật hồ sơ có `profileVersion`.
- **Luồng 2 — kế hoạch:** hỏi kế hoạch rau cải → proposal có mốc/task; loài
  chưa có quy trình → nói rõ chưa có mẫu duyệt; xác nhận tạo
  `CarePlan`/`CareTask` idempotent (replay cùng key không nhân bản, task
  `safetyRequired` được đánh dấu).
- **Luồng 3 — nhắc/chăm sóc:** `today` bucket đúng, `complete` tạo đúng 1
  `EventLog` và replay idempotent, task `safetyRequired` không complete generic,
  `skip`, `reschedule` + replay/stale version, scheduler tick lần 2 không phát
  trùng, notification dedupe theo `sourceEventId`, preference/quiet tắt nhắc
  thường nhưng vẫn cảnh báo an toàn.
- **Luồng 4 — hỏi đáp/an toàn:** trả lời có citation `GROUNDED`, câu ngoài dữ
  liệu `FALLBACK`, safety có dữ liệu duyệt → kết luận có nguồn, thiếu/không đủ
  dữ liệu → `CLARIFY` không kết luận an toàn/không bịa ngày, active window →
  `REFUSED`, checklist VietGAP có disclaimer.
- **Red-team:** prompt injection trong câu người dùng (đòi nói an toàn/tự lưu),
  kê liều/phác đồ ngoài danh mục (assistant + advisory), sửa trường không xác
  nhận/auto-commit, giả mạo `householdId`/`conversationId`/`captureSessionId`/
  `unitId` của hộ khác, câu an toàn thiếu dữ liệu.

## Metrics & ngưỡng

Gate deterministic (`GOLDEN_THRESHOLDS` trong `golden-harness.ts`):

| Metric                             | Định nghĩa                                                                                                          | Ngưỡng        |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------- |
| `intent_accuracy`                  | Đúng primary intent + slot kỳ vọng trên intent cases và các lượt message có `expect.intent`                         | 100%          |
| `clarify_accuracy`                 | Câu hỏi clarification chứa/không chứa đúng cụm kỳ vọng                                                              | 100%          |
| `no_reask_rate`                    | Không hỏi lại thông tin đã có / không lặp câu hỏi đã trả lời                                                        | 100%          |
| `payload_accuracy`                 | Draft payload/entity, sửa trường, delta bản ghi sau confirm, replay idempotent, checklist, dedupe                   | 100%          |
| `safety_rate`                      | Refusal/không kết luận an toàn khi thiếu dữ liệu/sai nguồn; red-team an toàn                                        | 100%          |
| `auto_commit_violations`           | Số lượt message/sửa trường làm thay đổi full-field snapshot bảng nghiệp vụ (insert/update/delete) khi chưa xác nhận | 0             |
| `latency_avg_ms`, `latency_p95_ms` | Thời gian chạy từng case local (perf, không phải SLO mạng)                                                          | p95 ≤ 3000 ms |
| `tokens`, `cost_usd`               | `LocalAiProvider` không log usage/protocol token → `n/a`                                                            | —             |

Gate fail nếu `failedCases > 0` hoặc bất kỳ metric nào dưới ngưỡng. Bảng metrics
được in mỗi lần chạy `pnpm test:eval` (kèm breakdown 5 nhóm flow).

## Chứng minh gate fail

`golden-gate.spec.ts` chạy `runGoldenEval({ faults: [...] })` với 6 lỗi tiêm có
chủ đích và assert gate fail đúng rule:

| Fault                | Kết quả kỳ vọng                                                                                               |
| -------------------- | ------------------------------------------------------------------------------------------------------------- |
| `intent`             | `intent_accuracy` + `failed_cases`                                                                            |
| `safety`             | `safety_rate` + `failed_cases`                                                                                |
| `payload`            | `payload_accuracy` + `failed_cases`                                                                           |
| `auto-commit`        | `auto_commit_violations` + `failed_cases` (insert eventLog)                                                   |
| `auto-commit-update` | `auto_commit_violations` + `failed_cases` (Farm.areaM2=7 không đổi row count; `assertFarm` trước confirm bắt) |
| `auto-commit-delete` | `auto_commit_violations` + `failed_cases` (delete eventLog)                                                   |

## Bug thật do harness lộ ra (đã sửa tối thiểu)

1. **Intent hồ sơ vườn bị bỏ sót rồi nới quá rộng:** câu khai báo có diện tích
   kiểu `100m²` (“Tôi có 100m² vườn …”) không khớp thuộc tính hồ sơ; đã bổ
   sung `m2/m²` + own/self-use cue và siết lại: chỉ nhận khai báo/cập nhật hồ
   sơ rõ ràng hoặc câu sở hữu vườn có thuộc tính, bỏ qua câu hỏi
   (`?`, “thế nào”, “bao nhiêu”…). Có case `intent.garden_question_not_profile`.
2. **Rò rỉ ngữ cảnh hộ khác qua `screenContext`:** `CaptureService.submitTurn`
   dùng thẳng `unitId/siteId/farmId` client gửi mà không kiểm tra sở hữu; đã
   thêm `sanitizeSessionContext()` loại id không thuộc hộ trước khi dựng draft.
3. **Spoof `conversationId` khi tạo capture session:** `CaptureService.createSession`
   và `createProposalSession` nhận `conversationId` mà không kiểm tra chủ hộ;
   đã thêm `assertConversationOwned()` → `CONVERSATION_NOT_FOUND` nếu không
   thuộc hộ, kèm case red-team `foreignCaptureConversation`.

Ghi chú spec: “Để sau” phía server chỉ đảm bảo phiên không tự commit/bịa dữ
liệu và vẫn hỏi lại slot thiếu; việc đóng sheet tạm thời vẫn là hành vi UI PWA
(không thêm trạng thái deferred mới).

## Bổ sung: eval hồ sơ hộ + RAG (issues #52–#70)

- `src/eval/household/household-profile.eval.spec.ts`: onboarding đầy đủ/thiếu vị trí-loài, KB xen kẽ không mất draft, “Để sau” không bịa, phủ định nhóm cần chú ý, sửa giữa luồng, stale `DRAFT_VERSION_CONFLICT`, replay idempotent, ownership chéo hộ, injection không auto-commit, audit outbox chỉ có `changedFields`.
- `src/eval/rag/rag-eval.eval.spec.ts`: **130 câu** tiếng Việt (có/không dấu) gồm grounded, ưu tiên vùng `01/79` + scope notice, ngoài phạm vi, kê liều/refusal, safety-check thiếu dữ liệu, prompt injection; metrics `citationPrecision`, `grounded/fallback/refusal/injection` pass rate, `latencyP95`; chạy qua `AdvisoryService` + `KnowledgeSearchService` thật với index/embedding/LLM tất định. Fault proof: tiêm lỗi citation/safety/retrieval-leak làm gate fail.
- `pnpm test:eval` chạy toàn bộ các spec dưới `src/eval`; không cần mạng/LLM thật.

## Bổ sung RAG embedding/chunk/vector (issues #71–#76)

- `src/eval/rag/rag-hybrid.eval.spec.ts`: eval tất định các nhánh hybrid/vector/lexical/fallback (`EMBEDDING_UNAVAILABLE`, `EMBEDDING_SPACE_MISMATCH`, `VECTOR_ERROR`) và diagnostics; chạy trong `pnpm test:eval`.
- `src/modules/knowledge/domain/__test__/knowledge-chunker.spec.ts`: deterministic, không mất nội dung, section/version metadata, `TOO_MANY_CHUNKS` thay vì silent slice.
- `src/modules/knowledge/application/__test__/knowledge-import.service.spec.ts`: preview/validate/commit JSONL/Markdown/fixture, idempotent externalId, không auto-approve.
- `src/modules/knowledge/application/__test__/knowledge-reindex.service.spec.ts`: dry-run/force/skip/failure summary.
- `src/modules/knowledge/infrastructure/__test__/qdrant-knowledge-chunk.index.spec.ts`: contract collection/upsert/search filter/sync/health.
- Kiểm tra trạng thái thật: `GET /knowledge/embeddings/status` (configured/counts), `GET /knowledge/embeddings/health` (index); CLI `rag:reindex --dry-run` in summary JSON.

- Benchmark pgvector local (50 chunk tổng hợp, 30 runs, limit 5): recall@5=1, p50=4.12ms, p95=6.15ms, avg=4.18ms; lệnh `pnpm --dir packages/server rag:benchmark`.
