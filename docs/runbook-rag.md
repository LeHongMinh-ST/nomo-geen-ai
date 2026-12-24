# Runbook vận hành RAG tri thức (editor/admin)

Áp dụng cho pipeline `KnowledgeItem` → chunk → embedding trong `modules/knowledge` (issue #64, #71, #72, #73–#75). Mọi thao tác chỉ dùng API/CLI của hệ thống; không ghi tay vào `KnowledgeChunk`/`KnowledgeIngestionState` trừ quy trình rollback dưới đây.

## 1. Trạng thái mặc định ở dev/seed

- `AI_PROVIDER=local` không có embedding provider. `prisma/seed.ts` và `rag:sample` chỉ tạo `KnowledgeItem` (`REVIEW` hoặc `APPROVED`), **không tạo chunk/vector giả**.
- Chưa cấu hình embedding: approve vẫn thành công; outbox `knowledge.embedding.requested` retry/backoff rồi `FAILED`/`DEAD` (không ghi chunk), `KnowledgeIngestionState` ghi `FAILED` + `lastError`; search trả `retrievalMode=lexical` hoặc `fallback` kèm `fallbackReason` (ví dụ `EMBEDDING_ROUTE_NOT_CONFIGURED`, `EMBEDDING_UNAVAILABLE`). Đây là lexical fallback hợp lệ, không phải sự cố dữ liệu.
- `pnpm --dir packages/server rag:sample` in `activeChunks`, `pendingEmbeddingEvents`, `embeddingState` để biết đã có chunk hay đang fallback lexical. Thêm `--approve` để đưa item sang `APPROVED` và xếp hàng embedding.
- `prisma/seed.ts` in số `Knowledge APPROVED` và `KnowledgeChunk active`; mặc định seed không sinh vector.
- Migration `20261221110000_knowledge_ingestion_state` thêm bảng `KnowledgeIngestionState` (trạng thái bền vững theo `KnowledgeItem@version`), `KnowledgeAuditLog` (audit thao tác reindex) và partial unique index chặn 2 active chunk trùng `(knowledgeItemId, knowledgeVersion, chunkIndex)`. Trước khi migrate production: backup DB và kiểm tra migration chạy được trên bản sao/test.

## 2. Luồng tự động khi duyệt / đổi version / retire

1. `POST /api/v1/knowledge/items/:id/submit` (EDITOR/ADMIN): `DRAFT` → `REVIEW`.
2. `POST /api/v1/knowledge/items/:id/approve` (EDITOR/ADMIN, người duyệt khác người tạo):
   - Trong cùng transaction: cập nhật `APPROVED`, upsert `KnowledgeIngestionState` (`PENDING`, `chunkerVersion=2026.12.3`, `attempts=0`, `lockedUntil=null`) và ghi outbox `knowledge.embedding.requested`.
   - Nếu item có `supersedesId`: bản cũ chuyển `RETIRED`, state bản cũ `SKIPPED`; chunk bản cũ bị deactivate (giữ `isActive=false` để audit).
   - Request trả `{ embedding: { ingested: false, chunks: 0, reason: "QUEUED" } }`; approve **không chờ** provider và không fail nếu embedding lỗi.
3. Worker outbox (`KnowledgeIngestionHandler`) đọc item hiện tại, chỉ ingest khi `status=APPROVED` và còn hiệu lực (`validFrom <= now <= validTo` nếu có):
   - Claim state theo `(knowledgeItemId, knowledgeVersion)` bằng atomic `UPDATE ... WHERE lockedUntil IS NULL OR lockedUntil < now` (lease `RAG_INGEST_LOCK_MS`, mặc định 300000ms): state `INGESTING`, `attempts += 1`, set `lockedUntil`. Worker khác gặp lock trả lỗi để outbox retry sau, không chạy song song cùng item.
   - Chunk theo `chunkerPolicy` (`chunkerVersion=2026.12.3`), throttle per-process `RAG_EMBED_MIN_INTERVAL_MS` (mặc định `0`), gọi `EmbeddingPort` qua route `AI_ROUTING_JSON` (`rag.embed.documents`). Outbox xử lý tuần tự mỗi process (`OUTBOX_CONCURRENCY=1` mặc định; tăng có kiểm soát nếu provider cho phép).
   - Validate descriptor (`provider`, `model`, `dimension=1024`, `inputType` document/none, `normalized`, `version`), vector hữu hạn/đúng chiều/norm nếu `normalized=true`, `contentHash` khớp text.
   - Thành công: ghi `KnowledgeChunk` active (deactivate toàn bộ chunk cũ của item trong cùng transaction; unique constraint + partial active index chặn trùng), rồi state `EMBEDDED` + `embeddingDescriptor` + `embeddedAt` + `chunkerVersion`, xóa `lastError`/`lockedUntil`.
   - Provider lỗi/timeout/thiếu route/sai descriptor: state `FAILED` + `lastError` (mã lý do), không ghi chunk giả; worker throw để outbox retry/backoff (`OUTBOX_MAX_ATTEMPTS`, mặc định 8) rồi `DEAD`.
   - Item không còn `APPROVED` hoặc ngoài hiệu lực: state `SKIPPED`, không gọi provider (outbox event kết thúc, không retry vô hạn).
4. `POST /api/v1/knowledge/items/:id/retire` hoặc bản cũ bị thay khi duyệt version mới: state `SKIPPED`, chunk cũ chỉ bị `isActive=false`, **không xóa cứng** để còn audit; search chỉ join item `APPROVED`, đúng `knowledgeVersion`, còn hiệu lực.
5. Version mới: sửa item đang `APPROVED` qua `PATCH /knowledge/items/:id` tạo bản ghi version mới (`DRAFT`, `supersedesId` trỏ bản cũ). Bản cũ vẫn `APPROVED` và còn chunk cho tới khi bản mới được duyệt; duyệt bản mới sẽ retire bản cũ, deactivate chunk cũ và tạo state/chunk đúng version mới.

## 3. Kiểm tra trạng thái (EDITOR/ADMIN)

> Xác thực: các API kiến thức biên tập chỉ nhận access token của `AdminUser` lấy từ `POST /api/v1/admin/auth/login` (`email` + `password`), vai trò `EDITOR` hoặc `ADMIN`. Token nông hộ và token `Account.role=ADMIN/EDITOR` cũ không còn quyền. Tạo/đặt lại mật khẩu bằng `pnpm --dir packages/server admin:create --email ... --role EDITOR|ADMIN`; tài khoản biên tập chép từ `Account` khi migrate bị khoá cho tới khi đặt lại.

- `GET /api/v1/knowledge/embeddings/status`: `configured`, provider/model/dimension/inputType/route, `approvedItems`, `itemsWithActiveChunks`, `itemsMissingChunks`, `activeChunks`, `vectorChunks`, `lastEmbeddedAt`, `lastError`, `ingestionStates` (số lượng state `PENDING|INGESTING|EMBEDDED|FAILED|SKIPPED`).
- `GET /api/v1/knowledge/embeddings/items?limit=100` (1–500): danh sách state theo item + aggregate (trạng thái có thể gồm `NOT_APPROVED` cho DRAFT/REVIEW). Mỗi item trả `status`, `chunks`, `chunkerVersions`, `chunkerVersion`, `embeddingDescriptor`, `embeddedAt`, `updatedAt`, `attempts`, `lastError`, `lastEventStatus`.
- `GET /api/v1/knowledge/embeddings/items/:id/status`: trạng thái chi tiết một item.
- `GET /api/v1/knowledge/embeddings/health`: kiểm tra index pgvector (HNSW/FTS/trgm) hoặc collection Qdrant.
- `POST /api/v1/knowledge/search/debug`: trả `retrievalMode`, `fallbackReason`, `diagnostics`, chunk/score để xác nhận hybrid/vector/lexical/fallback.

Đọc kết quả:

| Quan sát                                                          | Ý nghĩa / xử lý                                                                                                      |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `configured=false`, `reason=EMBEDDING_ROUTE_NOT_CONFIGURED`       | Chưa cấu hình route embedding; search dùng lexical fallback. Cấu hình theo mục 4 rồi reindex.                        |
| `approvedItems > 0`, `activeChunks=0`, `ingestionStates.FAILED>0` | Worker đã thử và lỗi; xem `GET embeddings/items` để lấy `lastError` (mã lỗi), sửa provider/config rồi chạy reindex.  |
| State `PENDING` lâu, outbox `PENDING/PROCESSING`                  | Worker tắt hoặc outbox chưa poll; bật `OUTBOX_WORKER_ENABLED`/kiểm tra `OUTBOX_POLL_MS`.                             |
| State `FAILED`: `lastError=AI_TIMEOUT/AI_PROVIDER_UNAVAILABLE`    | Provider lỗi/timeout; sửa kết nối/quota rồi chạy `rag:reindex` (item `FAILED` được thử lại).                         |
| State `FAILED`: `lastError=EMBEDDING_SPACE_MISMATCH`              | Model/dimension/descriptor không khớp hợp đồng 1024 chiều; sửa cấu hình rồi reindex/`--force`.                       |
| Item `EMBEDDED` nhưng `chunks=0`                                  | API status downgrade thành `FAILED` + `NO_ACTIVE_CHUNKS`; chạy reindex để tạo lại chunk.                             |
| Search `fallbackReason=EMBEDDING_SPACE_MISMATCH`                  | Query embedding khác chiều/descriptor (thường do đổi model/dimension); chạy reindex `--force` sau khi cấu hình đúng. |
| Outbox `DEAD`                                                     | Hết `OUTBOX_MAX_ATTEMPTS`; xem `lastError`, sửa provider/config rồi chạy reindex.                                    |

## 4. Cấu hình embedding provider và reindex

Việc cấu hình thuộc phần #71: đặt route `rag.embed.documents` và `rag.embed.queries` qua `AI_ROUTING_JSON` hoặc env `AI_EMBEDDING_PROVIDER`/`AI_EMBEDDING_*` với `AI_EMBEDDING_DIMENSION=1024`; khởi động lại API/worker để nạp cấu hình. Không trộn vector khác model/dimension/version: search chỉ nhận chunk `isActive=true` + item `APPROVED` + `embeddingDescriptor` khớp descriptor query; chunk không khớp descriptor bị loại, query trả lexical thay vì trộn vector.

### Quy trình an toàn (backup → kiểm tra → dry-run → chạy thật → kiểm tra)

1. **Backup & kiểm tra trước**: backup PostgreSQL (`pg_dump` hoặc snapshot), xác nhận migration mới đã áp dụng (`pnpm --dir packages/server exec prisma migrate status`), chạy `GET embeddings/health` + `GET embeddings/status` để ghi baseline (`approvedItems`, `activeChunks`, `ingestionStates`). Không chạy trên DB dùng chung khi chưa backup.
2. **Dry-run**: chỉ báo cáo số item/chunk dự kiến, **không gọi embedding và không ghi DB** (không tạo state/chunk mới):
   ```sh
   pnpm --dir packages/server rag:reindex -- --dry-run --limit 100 --json
   ```
3. **Chạy thật** (mặc định chỉ item `APPROVED` còn hiệu lực; idempotent bỏ qua item đã `EMBEDDED` đúng `chunkerVersion` + descriptor space):
   ```sh
   # Backfill/reindex các item APPROVED, resume an toàn nếu một phần batch lỗi
   pnpm --dir packages/server rag:reindex -- --limit 100 --batch 10 --json

   # Re-embed khi đổi model/dimension/version/chunkerVersion hoặc muốn thay descriptor
   pnpm --dir packages/server rag:reindex -- --force --limit 100 --batch 10 --json

   # Một vài item cụ thể (lặp --item-id hoặc phân tách bằng dấu phẩy)
   pnpm --dir packages/server rag:reindex -- --item-id <uuid> --item-id <uuid> --force --json
   ```
   CLI in summary `total/processed/embedded/skipped/failed/chunks`; `--json` chỉ in JSON parse được; exit code `1` nếu có item `failed` (khi không phải `--dry-run`). Chạy lại lệnh sau khi sửa lỗi sẽ resume: item `EMBEDDED` đúng descriptor bị skip, item `PENDING/FAILED` được thử lại; chunk active không bị nhân bản.
4. **API reindex** (EDITOR/ADMIN): `POST /api/v1/knowledge/embeddings/reindex` nhận `{ itemIds?, limit?, batchSize?, force?, dryRun? }` (validate 400, role 403) trả `{ jobId, summary }` và ghi audit vào `KnowledgeAuditLog` (`action=EMBEDDING_REINDEX`, actor/role, filter, summary, `jobId`). Dùng dry-run trước khi chạy thật qua API.
5. **Kiểm tra sau**: `GET embeddings/status` (đối chiếu `activeChunks/vectorChunks/ingestionStates`), `GET embeddings/items?limit=...` và `GET embeddings/items/:id/status` (mọi item mong đợi `EMBEDDED`, `lastError=null`, descriptor mới), `GET embeddings/health`, `POST search/debug` (`retrievalMode=hybrid|vector`, `fallbackReason` rỗng). Nếu đổi descriptor: xác nhận không còn chunk active mang descriptor cũ và search không trả vector cũ.

### Demo/giới hạn rate limit

- Outbox xử lý tuần tự mỗi process (`OUTBOX_CONCURRENCY`, mặc định 1) và retry backoff; `RAG_EMBED_MIN_INTERVAL_MS` chặn khoảng cách tối thiểu giữa các lần gọi provider trong một process. Nhiều API instance dùng chung quota provider cần đặt `RAG_EMBED_MIN_INTERVAL_MS` phù hợp hoặc giảm `OUTBOX_CONCURRENCY`/scale worker.
- Provider có thể nhận batch lớn; adapter chia theo `limits.maxBatchSize` (mặc định 64 cho embedding config).

### Retry & rollback

- **Retry item lỗi**: sửa provider/config/quota, chạy lại `rag:reindex` (không cần `--force` cho item `FAILED`/chưa `EMBEDDED`); item đang `EMBEDDED` đúng descriptor sẽ bị skip. Nếu outbox `DEAD` do hết `OUTBOX_MAX_ATTEMPTS`, reindex trực tiếp sẽ tạo state/chunk mới mà không cần reset event cũ.
- **Rollback migration** (chỉ khi dừng API/worker; dữ liệu `KnowledgeChunk` không bị xóa): chạy `packages/server/prisma/migrations/20261221110000_knowledge_ingestion_state/down.sql` trên DB đích, sau đó xóa dòng migration:
  ```sql
  DELETE FROM "_prisma_migrations"
  WHERE "migration_name" = '20261221110000_knowledge_ingestion_state';
  ```
  Rollback gỡ bảng state/audit, enum và partial unique index; chunk/vector vẫn còn để search cũ hoạt động. Nếu rollback schema không đủ (dữ liệu sai), restore bản backup đã chụp ở bước 1.
- **Không xóa cứng chunk**: mọi thay đổi version/retire chỉ set `isActive=false` để audit; nếu cần khôi phục bản cũ, dùng backup hoặc reindex lại từ `KnowledgeItem`.

## 4b. Nhập corpus `rag-data` (Markdown)

Corpus tài liệu nông nghiệp nằm ở `rag-data/md/**/*.md` (88 tài liệu kèm
`manifest.json`); mỗi file có frontmatter JSON/JSON5 (`externalId`, `kind`,
`title`, `summary`, `scope`, `sources` nhiều dòng có trailing comma). CLI
`rag:ingest-data` parse frontmatter, validate qua `KnowledgeImportService`
(chunk theo policy `2026.12.3`), tạo item theo `externalId` idempotent, có thể
duyệt `APPROVED` và embed đồng bộ qua `KnowledgeReindexService`.

```bash
# Xem trước: parse/validate, không ghi DB, không gọi embedding
make prod-rag-ingest ARGS="--dry-run"
make prod-rag-ingest ARGS="--dry-run --limit 5 --json"

# Mặc định: ingest + duyệt APPROVED + embed đồng bộ toàn bộ rag-data/md
make prod-rag-ingest

# Chỉ ingest + duyệt, xếp hàng embedding qua outbox worker của API
make prod-rag-ingest ARGS="--approve"

# Re-embed / retry các item đã duyệt (kể cả --force nếu đổi model/chunker)
make prod-rag-reindex ARGS="--limit 100 --json"
make prod-rag-reindex ARGS="--force"
```

Trên dev host (sau `make db-setup`): `make db-rag-ingest ARGS="--dry-run"`,
`make db-rag-ingest` (mặc định `--approve --embed`).

Lưu ý vận hành:

- `make prod-rag-ingest` chạy trong image API, đọc `./rag-data` được mount
  read-only vào `/app/rag-data`. Sau khi pull code mới phải `make prod-build`
  để image có script mới.
- `--embed` gọi provider embedding theo cấu hình `AI_EMBEDDING_*` /
  `AI_ROUTING_JSON` (1024 chiều, `rag.embed.documents`); toàn bộ 88 tài liệu
  có thể mất nhiều phút và tốn quota. Nếu bị rate limit, đặt
  `RAG_EMBED_MIN_INTERVAL_MS` phù hợp rồi chạy lại `make prod-rag-reindex`.
- Item đã tồn tại theo `externalId` được bỏ qua; item đã `APPROVED` được giữ
  nguyên; item đã `EMBEDDED` đúng descriptor được skip (trừ `--force`), nên
  chạy lại an toàn để resume sau lỗi.
- Lỗi embed được ghi vào `KnowledgeIngestionState.lastError`; script exit code
  `1` nếu có item lỗi. Sửa cấu hình/provider rồi chạy lại
  `make prod-rag-reindex`, sau đó kiểm tra `GET /api/v1/knowledge/embeddings/status`
  (`activeChunks`, `ingestionStates.EMBEDDED`).
- Có thể truyền `RAG_IMPORT_AUTHOR_ID` / `RAG_IMPORT_REVIEWER_ID` nếu muốn ghi
  nhận audit bằng UUID tài khoản biên tập/admin thật trong DB.

## 5. Nhập embedding bên ngoài

Endpoint admin vẫn giữ nguyên: `POST /api/v1/knowledge/items/:id/embeddings` (EDITOR/ADMIN). Payload gồm `knowledgeVersion` (phải trùng version hiện tại), `embedding` descriptor đầy đủ và `chunks[]` (`chunkIndex`, `text`, `contentHash` khớp text, `vector`). Chỉ nhận item `APPROVED` còn hiệu lực; sai dimension/descriptor/vector/hash bị trả 400/409; upsert thay toàn bộ chunk active của item trong cùng transaction nên không trộn descriptor cũ/mới. Descriptor khác với cấu hình hiện tại sẽ không được dùng bởi vector search cho tới khi cấu hình/query khớp lại.

## 6. Ghi log và an toàn dữ liệu

- Log vận hành chỉ chứa metadata: `knowledgeItemId`, `knowledgeVersion`, `retrievalMode`, `vectorHits`, `lexicalHits`, `rerankApplied`, `fallbackReason`, tên model/descriptor, `latencyMs`, `kbVersion`. **Không log** câu hỏi người dùng, nội dung chunk, raw secret/API key.
- `KnowledgeIngestionState.lastError` và outbox `lastError` chỉ lưu mã/lý do lỗi (ví dụ `AI_TIMEOUT`, `EMBEDDING_ROUTE_NOT_CONFIGURED`); không dán nội dung tài liệu hay token vào ticket/comment.
- `KnowledgeAuditLog` lưu actor/role/filter/summary reindex (không lưu nội dung chunk). Chunk cũ được giữ với `isActive=false` cho audit; không xóa cứng.
- Không chạy test/seed/reindex trên DB dùng chung: integration test cần `TEST_DATABASE_URL` trỏ database test riêng (tên chứa `test`) và chạy migration trên DB throwaway đó.

## 7. Vector store Qdrant tùy chọn (#76)

- Mặc định vẫn là `VECTOR_STORE=pgvector`; không cần cấu hình thêm. Chỉ đổi sang Qdrant sau khi đo benchmark trên Qdrant thật và đạt ngưỡng ở `docs/ke-hoach-ky-thuat.md` §13.6.
- Khi chọn `VECTOR_STORE=qdrant`: bắt buộc đặt `QDRANT_URL` (thiếu sẽ fail-fast `QDRANT_NOT_CONFIGURED`), tuỳ chọn `QDRANT_API_KEY`/`QDRANT_COLLECTION`/`QDRANT_TIMEOUT_MS`; restart API/worker. Adapter tự tạo collection vector 1024 Cosine + payload index; lexical leg vẫn là PostgreSQL FTS để hybrid RRF.
- Sync active chunks: chạy dry-run trước `pnpm --dir packages/server rag:sync-qdrant -- --dry-run --limit 100`; chạy thật bỏ `--dry-run`, đọc `done`/`nextCursor` trong JSON và lặp lại với `--cursor "<nextCursor>"` tới `done:true`. Có thể resume sau lỗi bằng cursor gần nhất; chạy lại idempotent (point id theo item/version/chunk/contentHash), không tạo bản ghi trùng.
- Kiểm tra sau sync: `GET /api/v1/knowledge/embeddings/health` (collection Qdrant size 1024), `GET /api/v1/knowledge/embeddings/status`, rồi benchmark so sánh `VECTOR_STORE=pgvector` và `VECTOR_STORE=qdrant` trên cùng tập chunk (lệnh trong `docs/ke-hoach-ky-thuat.md` §13.6). Rollback: đổi lại `VECTOR_STORE=pgvector` và restart; chunk/vector Postgres vẫn được giữ.
