# Runbook vận hành RAG tri thức (editor/admin)

Áp dụng cho pipeline `KnowledgeItem` → chunk → embedding trong `modules/knowledge` (issue #64, liên quan #71–#75). Mọi thao tác chỉ dùng API/CLI của hệ thống; không ghi tay vào `KnowledgeChunk`.

## 1. Trạng thái mặc định ở dev/seed

- `AI_PROVIDER=local` không có embedding provider. `prisma/seed.ts` và `rag:sample` chỉ tạo `KnowledgeItem` (`REVIEW` hoặc `APPROVED`), **không tạo chunk/vector giả**.
- Chưa cấu hình embedding: approve vẫn thành công; outbox `knowledge.embedding.requested` retry/backoff rồi lỗi (không ghi chunk), search trả `retrievalMode=lexical` hoặc `fallback` kèm `fallbackReason` (ví dụ `EMBEDDING_ROUTE_NOT_CONFIGURED`, `EMBEDDING_UNAVAILABLE`). Đây là lexical fallback hợp lệ, không phải sự cố dữ liệu.
- `pnpm --dir packages/server rag:sample` in `activeChunks`, `pendingEmbeddingEvents`, `embeddingState` để biết đã có chunk hay đang fallback lexical. Thêm `--approve` để đưa item sang `APPROVED` và xếp hàng embedding.
- `prisma/seed.ts` in số `Knowledge APPROVED` và `KnowledgeChunk active`; mặc định seed không sinh vector.

## 2. Luồng tự động khi duyệt / đổi version / retire

1. `POST /api/v1/knowledge/items/:id/submit` (EDITOR/ADMIN): `DRAFT` → `REVIEW`.
2. `POST /api/v1/knowledge/items/:id/approve` (EDITOR/ADMIN, người duyệt khác người tạo):
   - Cập nhật `APPROVED` và ghi outbox `knowledge.embedding.requested` trong cùng transaction.
   - Nếu item có `supersedesId`: bản cũ chuyển `RETIRED`; chunk bản cũ bị deactivate.
   - Request trả `{ embedding: { ingested: false, chunks: 0, reason: "QUEUED" } }`; không chờ provider.
3. Worker outbox (`KnowledgeIngestionHandler`) đọc item hiện tại, chỉ ingest khi `status=APPROVED` và còn hiệu lực (`validFrom <= now <= validTo` nếu có):
   - Chunk theo `chunkerPolicy` (`chunkerVersion=2026.12.2`), gọi `EmbeddingPort` qua route `AI_ROUTING_JSON` (`rag.embed.documents`).
   - Validate descriptor (`provider`, `model`, `dimension=1024`, `inputType` document/none, `normalized`, `version`), vector hữu hạn/đúng chiều/norm nếu `normalized=true`, `contentHash` khớp text.
   - Ghi `KnowledgeChunk` (`isActive=true`) và deactivate toàn bộ chunk cũ của item trong cùng transaction; outbox upsert idempotent theo `(knowledgeItemId, knowledgeVersion, chunkIndex, contentHash)` nên retry/ingest lại cùng nội dung không nhân bản chunk active.
   - Provider lỗi/timeout/thiếu route: throw để outbox retry/backoff (`OUTBOX_MAX_ATTEMPTS`, mặc định 8) rồi `DEAD`; không ghi chunk giả; `lastError` chỉ lưu mã/lý do lỗi.
4. `POST /api/v1/knowledge/items/:id/retire` hoặc bản cũ bị thay khi duyệt version mới: chunk cũ chỉ bị `isActive=false`, **không xóa cứng** để còn audit; search chỉ join item `APPROVED`, đúng `knowledgeVersion`, còn hiệu lực.
5. Version mới: sửa item đang `APPROVED` qua `PATCH /knowledge/items/:id` tạo bản ghi version mới (`DRAFT`, `supersedesId` trỏ bản cũ). Bản cũ vẫn `APPROVED` và còn chunk cho tới khi bản mới được duyệt; duyệt bản mới sẽ retire bản cũ, deactivate chunk cũ và tạo chunk đúng version mới.

## 3. Kiểm tra trạng thái (EDITOR/ADMIN)

- `GET /api/v1/knowledge/embeddings/status`: `configured`, provider/model/dimension/inputType/route, `approvedItems`, `itemsWithActiveChunks`, `itemsMissingChunks`, `activeChunks`, `vectorChunks`, `lastEmbeddedAt`, `lastError`.
- `GET /api/v1/knowledge/embeddings/items/:id/status`: trạng thái theo item (`EMBEDDED|PENDING|INGESTING|FAILED|SKIPPED|NOT_APPROVED`), số chunk, `chunkerVersions`, `attempts`, `lastError`, trạng thái outbox gần nhất.
- `GET /api/v1/knowledge/embeddings/health`: kiểm tra index pgvector (HNSW/FTS/trgm) hoặc collection Qdrant.
- `POST /api/v1/knowledge/search/debug`: trả `retrievalMode`, `fallbackReason`, `diagnostics`, chunk/score để xác nhận hybrid/vector/lexical/fallback.

Đọc kết quả:

| Quan sát                                                          | Ý nghĩa / xử lý                                                                                                      |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `configured=false`, `reason=EMBEDDING_ROUTE_NOT_CONFIGURED`       | Chưa cấu hình route embedding; search dùng lexical fallback. Cấu hình theo mục 4 rồi reindex.                        |
| `approvedItems > 0`, `activeChunks=0`, `lastError` có mã provider | Worker đã thử và lỗi, hoặc worker tắt. Bật worker/kiểm tra provider rồi reindex.                                     |
| Item `EMBEDDED` nhưng `vectorChunks=0`                            | Vector chưa ghi hoặc provider trả lỗi không tạo chunk; kiểm tra item status và `lastError`.                          |
| Search `fallbackReason=EMBEDDING_SPACE_MISMATCH`                  | Query embedding khác chiều/descriptor (thường do đổi model/dimension); chạy reindex `--force` sau khi cấu hình đúng. |
| Outbox `DEAD`                                                     | Hết `OUTBOX_MAX_ATTEMPTS`; xem `lastError`, sửa provider/config rồi chạy reindex.                                    |

## 4. Cấu hình embedding provider và reindex

Việc cấu hình thuộc phần #71 (không thay đổi trong runbook này): đặt route `rag.embed.documents` và `rag.embed.queries` qua `AI_ROUTING_JSON` hoặc env `AI_EMBEDDING_PROVIDER`/`AI_EMBEDDING_*` với `AI_EMBEDDING_DIMENSION=1024`; khởi động lại API/worker để nạp cấu hình. Không trộn vector khác model/dimension: search chỉ nhận chunk có descriptor khớp descriptor query.

Backfill/reindex:

```sh
# Chạy thử, không ghi DB
pnpm --dir packages/server rag:reindex -- --dry-run --limit 100

# Reindex các item APPROVED còn hiệu lực (bỏ qua item đã có chunk đúng chunkerVersion)
pnpm --dir packages/server rag:reindex -- --limit 100 --batch 10

# Re-embed khi đổi model/dimension/chunkerVersion
pnpm --dir packages/server rag:reindex -- --force --limit 100 --batch 10

# Một vài item cụ thể
pnpm --dir packages/server rag:reindex -- --item-id <uuid> --item-id <uuid> --force
```

Hoặc gọi `POST /api/v1/knowledge/embeddings/reindex` (EDITOR/ADMIN) với `{ dryRun?, force?, itemIds?, limit?, batchSize? }`. Lệnh/API chỉ xử lý item `APPROVED` còn hiệu lực; item ngoài `validFrom/validTo` bị bỏ qua (`NOT_EFFECTIVE`) và cần chạy lại khi tới hiệu lực. Kết quả trả `total/processed/embedded/skipped/failed/chunks`.

Sau reindex, kiểm tra lại `embeddings/status`, `embeddings/items/:id/status`, `health` và `search/debug` (`retrievalMode=hybrid|vector`, `fallbackReason` rỗng).

## 5. Nhập embedding bên ngoài

Endpoint admin vẫn giữ nguyên: `POST /api/v1/knowledge/items/:id/embeddings` (EDITOR/ADMIN). Payload gồm `knowledgeVersion` (phải trùng version hiện tại), `embedding` descriptor đầy đủ và `chunks[]` (`chunkIndex`, `text`, `contentHash` khớp text, `vector`). Chỉ nhận item `APPROVED` còn hiệu lực; sai dimension/descriptor/vector/hash bị trả 400/409; không trộn vector khác model/dimension vì upsert thay toàn bộ chunk active của item.

## 6. Ghi log và an toàn dữ liệu

- Log vận hành chỉ chứa metadata: `knowledgeItemId`, `knowledgeVersion`, `retrievalMode`, `vectorHits`, `lexicalHits`, `rerankApplied`, `fallbackReason`, tên model/descriptor, `latencyMs`, `kbVersion`. **Không log** câu hỏi người dùng, nội dung chunk, raw secret/API key.
- Khi điều tra lỗi provider, chỉ dùng mã lỗi/`lastError`; không dán nội dung tài liệu hay token vào ticket/comment.
- Chunk cũ được giữ với `isActive=false` cho audit; không xóa cứng. Không chạy test/seed/reindex trên DB dùng chung: integration test cần `TEST_DATABASE_URL` trỏ database test riêng.
