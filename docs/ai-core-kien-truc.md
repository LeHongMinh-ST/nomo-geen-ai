# NomoGreen AI — Kiến trúc AI Core linh hoạt theo Ports & Adapters

> Phiên bản: 0.1 (đề xuất) · Ngày: 2026-12-17
>
> **Tài liệu nền:** [Phân tích DDD cho MVP giai đoạn 1](phan-tich-ddd.md) (§3.3–§3.5, §3.10) và [Kế hoạch kỹ thuật](ke-hoach-ky-thuat.md) (§3.6, §3.8–§3.10).
>
> **Phạm vi:** thiết kế kỹ thuật cho core AI của NomoGreen AI: cổng provider, routing động, RAG, trợ lý AI, chẩn đoán ảnh, intent/ASR/TTS và các thực hành vận hành đi kèm. Tài liệu này **không chốt cứng nhà cung cấp nào**. DeepSeek, Voyage, Gemini, OpenAI, BGE-M3 hoặc model self-host chỉ là các adapter/profile cấu hình ví dụ; domain và use case không phụ thuộc tên nhà cung cấp.

---

## 1. Mục tiêu và nguyên tắc thiết kế

### 1.1. Mục tiêu

Core AI phải đạt đồng thời:

1. **Đúng nghiệp vụ:** AI chỉ tạo candidate/transcript/câu trả lời có cấu trúc; policy tất định và domain quyết định dữ liệu nào được dùng, được lưu, được hiển thị.
2. **Linh hoạt theo năng lực (capability), không theo vendor:** mỗi use case yêu cầu loại năng lực (`llm`, `vision`, `embedding`, `rerank`, `asr`, `tts`, `intent`), không yêu cầu tên model.
3. **Thay provider không sửa domain:** thêm/đổi nhà cung cấp chỉ thêm adapter, đăng ký profile và cập nhật routing config.
4. **Truy vết được:** mọi câu trả lời/chẩn đoán/bản nháp lưu `provider`, `model`, `promptVersion`, `policyVersion`, `kbVersion`, `embeddingDescriptor` khi có.
5. **Fail closed:** thiếu dữ liệu, thiếu citation, output sai schema hoặc provider không có capability thì trả lỗi/fallback an toàn, không bịa và không ghi DB.
6. **Có bằng chứng:** thay đổi model, prompt, embedding hoặc retrieval phải đi qua bộ eval trên dữ liệu tiếng Việt trước khi bật production.

### 1.2. Nguyên tắc kiến trúc

- **Ports & Adapters (Hexagonal):** domain/application khai báo port; adapter vendor nằm ở `infrastructure`; `AiGateway` là ACL mỏng giữa domain và nhà cung cấp.
- **Capability-based routing:** route theo capability + use case + policy, không `if provider === 'deepseek'` trong domain.
- **Dynamic ở thời điểm cấu hình:** thêm provider mới = thêm adapter + khai báo capability + routing; không sửa use case. Hot reload runtime (không cần restart) có thể bật sau bằng config watcher/DB; MVP có thể validate lúc khởi động và đổi bằng deploy/config.
- **Structured output là hợp đồng:** mọi output AI phải validate schema; output tự do chỉ được dùng làm gợi ý nội bộ, không làm giá trị an toàn.
- **Provider-agnostic data:** domain chỉ thấy value object/DTO nội bộ (`LlmAnswer`, `VisionCandidate`, `EmbeddingVector`, ...), không thấy SDK type của vendor.
- **Version everything:** prompt, model, policy, schema, knowledge item, embedding model/dimension, vector index. Mọi thay đổi tạo phiên bản mới, không ghi đè im lặng.

### 1.3. Từ điển thuật ngữ

| Thuật ngữ             | Ý nghĩa                                                                                                                                             |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Capability`          | Năng lực cần cho use case: `llm.answer`, `intent.extract`, `vision.analyze`, `embedding.batch`, `rerank.search`, `asr.transcribe`, `tts.synthesize` |
| `ProviderProfile`     | Một nhà cung cấp/model cụ thể được cấu hình: `kind`, `baseUrl`, `model`, `capabilities`, `limits`, `secretsRef`                                     |
| `Route`               | Quy tắc chọn provider cho một use case: primary, fallback, timeout, retry, budget, feature flag                                                     |
| `EmbeddingDescriptor` | Bộ mô tả vector: `provider`, `model`, `dimension`, `inputType`, `normalized`, `version`                                                             |
| `KnowledgeSearchPort` | Port do `Knowledge` cung cấp cho consumer (`Advisory`, `Diagnosis`)                                                                                 |
| `ChunkIndexPort`      | Port hạ tầng của `Knowledge` để lưu/tìm chunk; adapter có thể là pgvector hoặc vector DB khác                                                       |

---

## 2. Bức tranh tổng thể

```mermaid
flowchart LR
  subgraph UseCases["Domain / Application"]
    ADV[Advisory]
    DIAG[Diagnosis]
    CAP[Capture]
    KB[Knowledge]
  end

  subgraph Ports["Ports"]
    KSP[KnowledgeSearchPort]
    CIDX[ChunkIndexPort]
    LLM[LlmPort]
    INTENT[IntentExtractionPort]
    VISION[VisionAnalyzerPort]
    EMB[EmbeddingPort]
    RERANK[RerankerPort]
    ASR[AsrPort]
    TTS[TtsPort]
  end

  subgraph Gateway["AI Gateway / ACL"]
    ROUTER[Model Router]
    REG[Provider Registry]
    GUARD[Schema Validator + Redaction + Retry/Timeout]
    LOG[AiCallLog]
  end

  subgraph Adapters["Adapters"]
    OA["openai-compatible: DeepSeek / OpenAI / vLLM"]
    GM[google-gemini]
    VOY[voyage]
    BGE[bge-m3 / reranker local]
    LOCAL[local / stub test]
  end

  ADV --> KSP
  DIAG --> KSP
  KB --> CIDX
  KSP --> CIDX

  ADV --> LLM
  DIAG --> VISION
  CAP --> INTENT
  CAP --> ASR
  ADV --> TTS

  KSP --> RERANK
  CIDX --> EMB
  LLM --> ROUTER
  INTENT --> ROUTER
  VISION --> ROUTER
  EMB --> ROUTER
  RERANK --> ROUTER
  ASR --> ROUTER
  TTS --> ROUTER

  ROUTER --> REG
  ROUTER --> GUARD
  GUARD --> LOG
  REG --> OA
  REG --> GM
  REG --> VOY
  REG --> BGE
  REG --> LOCAL
```

**Ranh giới trách nhiệm:**

- `Knowledge` sở hữu dữ liệu tri thức, chunk, embedding descriptor, index và `KnowledgeSearchPort`; `Advisory`/`Diagnosis` không tự truy vấn DB vector.
- `Advisory`, `Diagnosis`, `Capture` sở hữu prompt use-case, schema output, policy an toàn và audit nghiệp vụ.
- `AiGateway` chỉ làm adapter kỹ thuật: chọn provider, gọi API, retry/timeout, validate schema, chuẩn hóa lỗi, ghi log sử dụng. Không chứa luật nghiệp vụ.
- `pgvector` là adapter mặc định của `ChunkIndexPort`, không phải hợp đồng domain. Khi quy mô lớn có thể thêm adapter Qdrant/Weaviate mà không đổi `KnowledgeSearchPort`.

---

## 3. Ports và hợp đồng dữ liệu

### 3.1. Danh sách port

| Port                   | Chủ sở hữu khai báo       | Consumer                             | Input → Output                                                            |
| ---------------------- | ------------------------- | ------------------------------------ | ------------------------------------------------------------------------- |
| `LlmPort`              | `AiGateway`               | `Advisory`, `Diagnosis` (giải thích) | Prompt/context + JSON schema → `LlmResult<Answer>`                        |
| `IntentExtractionPort` | `AiGateway`               | `Capture`, `Assistant`               | Text + context → `IntentExtractionResult` (`mode`, `confidence`, `items`) |
| `VisionAnalyzerPort`   | `AiGateway`               | `Diagnosis`                          | Ảnh đã preprocess + catalog nhãn → `VisionAnalysisResult`                 |
| `EmbeddingPort`        | `AiGateway`               | `Knowledge`                          | Nội dung/câu hỏi + `purpose=query                                         | document`→ vector +`EmbeddingDescriptor` |
| `RerankerPort`         | `AiGateway`               | `Knowledge`/`Advisory`               | Query + danh sách đoạn ứng viên → điểm xếp hạng                           |
| `AsrPort`              | `AiGateway`               | `Capture`, `Advisory`                | Audio + mime + ngôn ngữ → transcript + confidence                         |
| `TtsPort`              | `AiGateway`               | `Advisory`, `Capture`                | Text + voice/speed → audio                                                |
| `ImageQualityPort`     | `MediaAssets`/`Diagnosis` | `Diagnosis`                          | Ảnh → `ImageQualityAssessment`                                            |
| `KnowledgeSearchPort`  | `Knowledge`               | `Advisory`, `Diagnosis`              | Query + filter (loài/vùng/loại) → `RetrievedChunk[]`                      |
| `ChunkIndexPort`       | `Knowledge`               | `Knowledge` application              | Upsert chunk/vector; vector/lexical search; deactivate version            |

### 3.2. Hợp đồng TypeScript gợi ý

Đặt tại `packages/server/src/modules/ai-gateway/domain/ai.ports.ts` (tách khỏi adapter vendor):

```ts
export type EmbeddingPurpose = "query" | "document";

export interface EmbeddingDescriptor {
  provider: string;
  model: string;
  dimension: number;
  inputType: EmbeddingPurpose | "none";
  normalized: boolean;
  version: string;
}

export interface EmbeddingResult {
  vectors: number[][];
  descriptor: EmbeddingDescriptor;
  usage?: { tokens?: number; latencyMs?: number };
}

export interface EmbeddingPort {
  embed(input: {
    texts: string[];
    purpose: EmbeddingPurpose;
  }): Promise<EmbeddingResult>;
}

export interface ModelRef {
  provider: string;
  model: string;
  promptVersion?: string;
}

export interface LlmAnswerInput {
  question: string;
  context: Array<{
    chunkId: string;
    knowledgeItemId: string;
    version: number;
    title: string;
    text: string;
  }>;
  location?: { provinceCode?: string; communeCode?: string };
}

export interface LlmAnswer {
  conclusion: string;
  steps: string[];
  citations: Array<{
    knowledgeItemId: string;
    version: number;
    chunkId: string;
  }>;
  answerKind: "GROUNDED" | "FALLBACK" | "ESCALATE" | "REFUSED";
  confidence: number;
  meta: ModelRef & { usage?: { inputTokens?: number; outputTokens?: number } };
}
```

**Quy ước hợp đồng:**

- Port trả DTO nội bộ; không lộ field thô đặc thù của vendor (`choices`, `candidates`, `content.parts`, ...).
- Mọi lời gọi AI đều có thể trả metadata `provider`, `model`, `promptVersion`, `latencyMs`, `usage`, `finishReason`, `errorCode`.
- JSON schema được validate ở **cả hai lớp**: gateway kiểm tra cấu trúc tối thiểu; consumer/domain kiểm tra semantic/safety. Sai schema → `AI_INVALID_OUTPUT`.
- Prompt template thuộc use case (không nằm trong adapter), được version hóa trong code hoặc prompt registry; adapter chỉ nhận message/instructions đã biên dịch.
- Không cho LLM gọi trực tiếp repository, DB, storage hoặc tool ngoài whitelist.

### 3.3. Hợp đồng lỗi

Thống nhất mã lỗi ở `ai-gateway/domain/ai-errors.ts`:

| Mã                          | Khi nào                                                | Hành vi                                                        |
| --------------------------- | ------------------------------------------------------ | -------------------------------------------------------------- |
| `AI_PROVIDER_UNAVAILABLE`   | Không có provider/không cấu hình/không kết nối được    | Fallback nếu có; hết fallback → 503 và không tạo kết quả giả   |
| `AI_TIMEOUT`                | Vượt `timeoutMs` của route                             | Retry theo route nếu an toàn, rồi fallback                     |
| `AI_RATE_LIMITED`           | Provider trả rate limit                                | Backoff/queue hoặc fallback                                    |
| `AI_CAPABILITY_UNSUPPORTED` | Provider không khai báo capability                     | Fail fast khi khởi động hoặc chọn provider kế tiếp             |
| `AI_INVALID_OUTPUT`         | JSON/schema không hợp lệ sau 1 lần repair tối đa       | Không dùng output; log redacted                                |
| `EMBEDDING_SPACE_MISMATCH`  | Model/dimension/inputType không khớp descriptor đã lưu | Không trộn vector; yêu cầu re-index hoặc fallback lexical      |
| `RETRIEVAL_NO_GROUNDING`    | Không có chunk đủ ngưỡng/citation hợp lệ               | Trả `FALLBACK`/`REFUSED`, tạo `UnansweredQuestion` nếu phù hợp |
| `VISION_LOW_QUALITY`        | Ảnh không đạt quality gate                             | `NEEDS_RETAKE` kèm hướng dẫn                                   |
| `VISION_UNKNOWN_LABEL`      | Candidate không map được profile đã duyệt              | Loại candidate, không bịa bệnh                                 |

---

## 4. Dynamic provider: cấu hình, registry và routing

### 4.1. Mô hình ProviderProfile

Không hard-code model trong domain. Mỗi provider/model là một profile dữ liệu, validate bằng Zod lúc khởi động:

```json
{
  "providers": [
    {
      "id": "deepseek-main",
      "kind": "openai-compatible",
      "baseUrlEnv": "AI_DEEPSEEK_BASE_URL",
      "apiKeyEnv": "AI_DEEPSEEK_API_KEY",
      "model": "deepseek-flash",
      "capabilities": ["llm.answer", "intent.extract", "vision.analyze"],
      "limits": {
        "timeoutMs": 12000,
        "maxRetries": 1,
        "maxImages": 4,
        "maxInputTokens": 64000
      },
      "dataRegion": "external",
      "supportsJsonSchema": true
    },
    {
      "id": "gemini-backup",
      "kind": "google-gemini",
      "apiKeyEnv": "AI_GEMINI_API_KEY",
      "model": "gemini-flash",
      "capabilities": ["llm.answer", "intent.extract", "vision.analyze"],
      "limits": { "timeoutMs": 12000, "maxRetries": 1, "maxImages": 4 },
      "supportsJsonSchema": true
    },
    {
      "id": "voyage-embed",
      "kind": "voyage",
      "baseUrlEnv": "AI_VOYAGE_BASE_URL",
      "apiKeyEnv": "AI_VOYAGE_API_KEY",
      "model": "voyage-4",
      "capabilities": ["embedding.document", "embedding.query"],
      "embedding": {
        "dimension": 1024,
        "normalized": true,
        "inputTypeAware": true
      },
      "limits": { "timeoutMs": 15000, "maxBatchSize": 128, "maxRetries": 1 }
    },
    {
      "id": "bge-local",
      "kind": "local-openai-compatible",
      "baseUrlEnv": "AI_BGE_BASE_URL",
      "apiKeyEnv": "AI_BGE_API_KEY",
      "model": "bge-m3",
      "capabilities": [
        "embedding.document",
        "embedding.query",
        "rerank.search"
      ],
      "embedding": {
        "dimension": 1024,
        "normalized": true,
        "inputTypeAware": false
      },
      "dataRegion": "internal"
    }
  ],
  "routes": {
    "assistant.answer": {
      "primary": "deepseek-main",
      "fallback": ["gemini-backup"],
      "promptVersion": "advisory.v1",
      "maxContextChunks": 5
    },
    "diagnosis.vision": {
      "primary": "deepseek-main",
      "fallback": ["gemini-backup"],
      "promptVersion": "diagnosis.vision.v1"
    },
    "capture.intent": {
      "primary": "deepseek-main",
      "fallback": ["gemini-backup"]
    },
    "rag.embed.documents": {
      "primary": "voyage-embed",
      "fallback": ["bge-local"]
    },
    "rag.embed.queries": {
      "primary": "voyage-embed",
      "fallback": ["bge-local"]
    },
    "rag.rerank": {
      "primary": "bge-local",
      "fallback": []
    },
    "speech.asr": {
      "primary": "whisper-local",
      "fallback": ["deepseek-asr"]
    },
    "speech.tts": {
      "primary": "tts-vi",
      "fallback": ["deepseek-tts"]
    }
  }
}
```

**Ghi chú:**

- Trên đây là **ví dụ profile**, không phải danh sách bắt buộc. Provider nào cũng có thể là primary/fallback nếu cùng capability.
- Secret không nằm trong file routing; lấy từ biến môi trường/secret manager theo `apiKeyEnv`.
- Với provider tự host (vLLM, Ollama, sidecar BGE), dùng `kind: "local-openai-compatible"` hoặc adapter riêng; domain không biết khác biệt.
- `embedding.dimension` phải là cố định của profile; nếu đổi dimension/model, tạo `embeddingDescriptor` mới và chạy re-index, không ghi lẫn vector cũ.

### 4.2. Provider Registry

- Adapter đăng ký theo `kind` + `capabilities`; ví dụ `openai-compatible`, `google-gemini`, `voyage`, `local`, `whisper-local`.
- Khi khởi động: kiểm tra mọi route có primary tồn tại và primary/fallback đều khai báo capability tương ứng; thiếu → fail fast rõ ràng.
- Adapter có thể implement nhiều capability nếu endpoint thực sự hỗ trợ; không bắt buộc một class cho tất cả capability.
- `ProviderRegistry` không gọi network lúc khởi động; health check/chậm có circuit breaker ở runtime.

### 4.3. Model Router

Thứ tự xử lý một yêu cầu:

1. **Route lookup:** tìm route theo `useCase` (ví dụ `assistant.answer`, `diagnosis.vision`, `capture.intent`).
2. **Eligibility filter:** loại provider không có capability, vượt budget/hạn mức, không đáp ứng data policy (ví dụ route có `requireInternal=true` thì chỉ chọn provider `dataRegion=internal`), hoặc đang mở circuit.
3. **Điều phối JSON schema/context:** biên dịch prompt + schema phù hợp với provider (`responseSchema`, `response_format`, hoặc prompt JSON với adapter yếu hơn).
4. **Gọi primary:** áp timeout, retry idempotent theo policy; đo latency/token/cost.
5. **Fallback:** chỉ chuyển khi lỗi kỹ thuật (`AI_TIMEOUT`, `AI_PROVIDER_UNAVAILABLE`, `AI_RATE_LIMITED`, `AI_INVALID_OUTPUT` sau repair); **không** tự chuyển sang provider khác chỉ vì kết quả nghiệp vụ không mong muốn.
6. **Chuẩn hóa:** validate output tối thiểu, gắn `meta` provider/model/prompt/usage; ghi `AiCallLog`.
7. **Fail closed:** hết fallback → lỗi chuẩn hóa cho consumer; không có câu trả lời giả.

**Routing động theo policy:**

- `route` có thể chọn provider theo `task`, `qualityTier`, `budgetTier`, `dataRegion`, `featureFlag`, thời điểm chạy eval.
- Không đặt tên model trong `AdvisoryService`, `DiagnosisService`, `CaptureService`; chỉ truyền `useCase` hoặc inject port capability.
- Muốn bật provider mới: thêm adapter + thêm profile + thêm route/fallback; không sửa domain.
- Muốn đổi model trong production: đổi profile/route, chạy lại golden eval, canary theo tỷ lệ hộ nếu cần.

### 4.4. Quy ước adapter

- Không import SDK vendor trong `domain/` hoặc `application/` (trừ `infrastructure/`). Với SDK nặng, ưu tiên `fetch` hoặc SDK chính thức đặt sau adapter.
- Không log raw prompt/ảnh/audio mặc định; log metadata đã redact.
- `baseUrl`/endpoint phải hỗ trợ URL linh hoạt để dùng chung adapter cho provider tương thích OpenAI.
- Adapter phải báo rõ capability/limit thực tế: hỗ trợ ảnh, JSON schema, batch embedding, kích thước ảnh, max token, max batch.
- Một adapter không được tự ý fallback sang provider khác; fallback là chính sách của router.

---

## 5. RAG và Knowledge Retrieval Core

### 5.1. Phân tách trách nhiệm

- `Knowledge` sở hữu `KnowledgeItem`, `KnowledgeChunk`, `EmbeddingDescriptor`, `ChunkIndexPort`, job ingestion/re-embedding.
- `Knowledge` công bố `KnowledgeSearchPort` cho `Advisory`/`Diagnosis`: chỉ trả chunk từ tài liệu `APPROVED`, còn hiệu lực, có version và metadata.
- `AiGateway` chỉ cung cấp `EmbeddingPort`; không biết `KnowledgeItem` hay citation.
- `Advisory` tổng hợp câu trả lời và validate citation; `Diagnosis` map candidate sang `PestDiseaseProfile` đã duyệt.

```mermaid
sequenceDiagram
  actor U as Người dùng
  participant ADV as Advisory
  participant KSP as KnowledgeSearchPort
  participant EMB as EmbeddingPort
  participant IDX as ChunkIndexPort (pgvector/lexical)
  participant LLM as LlmPort

  U->>ADV: AskQuestion(text)
  ADV->>ADV: Chuẩn hóa + safety classify
  ADV->>KSP: search(query, filters)
  KSP->>EMB: embed(query, purpose=query)
  EMB-->>KSP: vector + descriptor
  KSP->>IDX: vector search + lexical search (filter APPROVED/version)
  IDX-->>KSP: chunks + scores
  KSP->>KSP: RRF + optional rerank + context budget
  KSP-->>ADV: RetrievedChunk[]
  ADV->>LLM: answer(question, context, schema)
  LLM-->>ADV: structured answer + citations
  ADV->>ADV: validate citation subset + safety policy
  ADV-->>U: GROUNDED / FALLBACK / ESCALATE / REFUSED
```

### 5.2. Embedding descriptor và contract ingestion

Vector chỉ có nghĩa trong cùng một `EmbeddingDescriptor`. Mọi bản ghi chunk phải lưu:

```ts
interface EmbeddingDescriptor {
  provider: string; // ví dụ: voyage, bge-local, external-provided
  model: string; // ví dụ: voyage-4, bge-m3
  dimension: number; // ví dụ: 1024
  inputType: "query" | "document" | "none";
  normalized: boolean;
  version: string; // phiên bản model/config embedding
}
```

**Hợp đồng ingestion khi bên ngoài cung cấp embedding:**

```json
{
  "knowledgeItemId": "kb-...",
  "knowledgeVersion": 3,
  "embedding": {
    "provider": "external",
    "model": "model-name",
    "dimension": 1024,
    "inputType": "document",
    "normalized": true,
    "version": "1"
  },
  "chunks": [
    {
      "chunkIndex": 0,
      "text": "...",
      "contentHash": "sha256:...",
      "vector": [0.012, -0.034],
      "metadata": {
        "speciesIds": ["cai-bap"],
        "provinceCodes": ["01"],
        "kind": "pest_disease"
      }
    }
  ]
}
```

Quy tắc bắt buộc:

- Chỉ ingest chunk cho tài liệu `APPROVED`, đúng `knowledgeVersion`, còn hiệu lực.
- Kiểm tra vector đúng dimension, hữu hạn, đúng model/descriptor; `contentHash` trùng thì idempotent.
- Query embedding phải dùng **cùng descriptor** với document embedding (cùng model, dimension, `inputType` tương ứng).
- Nếu không có query embedding provider khớp descriptor: fallback lexical search (BM25/FTS) hoặc trả lỗi cấu hình; **không trộn vector khác model**.
- Version cũ/đổi tài liệu: deactivate/deleted chunk cũ, không xóa cứng nếu cần audit.
- Nếu dữ liệu embedding do bên ngoài cung cấp từ model không có API query: bên cung cấp phải cung cấp endpoint embed query hoặc chấp nhận pipeline chỉ dùng lexical/không vector.

### 5.3. Retrieval pipeline

1. **Query normalization:** chuẩn hóa Unicode, viết tắt, dấu tiếng Việt; giữ cả bản có dấu và không dấu cho lexical.
2. **Filter metadata:** `APPROVED`, `validFrom/validTo`, `speciesIds`, `provinceCodes`, `kind`; không lọc được thì search rộng và ghi nhận.
3. **Hybrid candidate:** vector top K (ví dụ 20) + lexical top K (ví dụ 20); hợp nhất bằng RRF; adapter tự quyết chiến lược nội bộ.
4. **Optional rerank:** `RerankerPort` top 20 → top 5; nếu không có reranker thì dùng score threshold + diversity.
5. **Context builder:** chọn chunk trong budget token, tạo block có định danh `[chunkId knowledgeItemId@version]`, tách biệt dữ liệu người dùng và dữ liệu KB.
6. **Generate:** gọi `LlmPort` với schema câu trả lời và danh sách chunk hợp lệ.
7. **Citation validator:** `citations` phải là tập con của chunk đã retrieve, có citation tối thiểu cho `GROUNDED`; nếu không → `FALLBACK`/`REFUSED` + `UnansweredQuestion` (nếu phù hợp).
8. **Safety policy:** câu hỏi thuốc/liều/hóa chất, vùng chưa có dữ liệu, câu trả lời ngoài phạm vi → route riêng, không bịa.

### 5.4. Store mặc định và khả năng thay thế

MVP dùng PostgreSQL + `pgvector` + full-text search vì đã có PostgreSQL và outbox:

- `KnowledgeChunk`: `id`, `knowledgeItemId`, `knowledgeVersion`, `chunkIndex`, `content`, `normalizedContent`, `contentHash`, `embedding vector(1024)`, `embeddingDescriptor JSONB`, `metadata JSONB`, `isActive`, `createdAt`, `updatedAt`.
- Index `HNSW` cho vector cosine, `GIN` cho `to_tsvector('simple', normalizedContent)` và `pg_trgm` cho `normalizedContent`.
- `normalizedContent` được sinh bằng `normalizeText` (bỏ dấu tiếng Việt) để lexical search ổn định; vector dimension MVP cố định 1024 tại cột `vector(1024)` — đổi dimension phải tạo migration/re-index mới.
- Đây là chi tiết adapter `ChunkIndexPort`. Khi cần chuyển Qdrant/Weaviate/Elastic chỉ thay adapter + giữ contract `RetrievedChunk[]`.
- Ingestion endpoint: `POST /api/v1/knowledge/items/:id/embeddings` (role `EDITOR`/`ADMIN`), chỉ nhận tri thức `APPROVED`, descriptor/vector/hash hợp lệ; `embeddingDescriptor` phải khớp embedding space với query descriptor.

### 5.5. Lưu vết và audit

- `ai_call_logs`: `requestId`, `useCase`, `routeId`, `provider`, `model`, `promptVersion`, `householdId?`, `conversationId?`, `diagnosisCaseId?`, `inputTokens`, `outputTokens`, `latencyMs`, `costUsd`, `status`, `errorCode`, `createdAt`.
- Không log raw ảnh/audio/transcript đầy đủ/PII mặc định; nếu cần debug thì dùng redaction + cờ môi trường dev.
- `AiAnswerLog` lưu citation (knowledgeItemId + version + chunkId), `answerKind`, `modelVersion`, `promptVersion`, `kbVersion`.

---

## 6. Diagnosis Vision Core

### 6.1. Pipeline provider-agnostic

1. Upload media qua `MediaAssets` (magic bytes, kích thước, TTL, signed URL).
2. `ImageQualityPort` kiểm tra kích thước, blur, sáng, coverage; không đạt → `NEEDS_RETAKE`.
3. Preprocess adapter (ví dụ `sharp`): resize, format chuẩn, strip EXIF.
4. Lấy danh sách `PestDiseaseProfile` `APPROVED` phù hợp loài/vùng/catalog; đưa danh sách nhãn cho `VisionAnalyzerPort`.
5. `VisionAnalyzerPort` gọi provider theo route `diagnosis.vision`, trả `VisionCandidate[]` đã chuẩn hóa (không phụ thuộc schema vendor).
6. `Diagnosis` map `profileId` về profile đã duyệt; candidate không map được bị loại; tối đa 3 candidate.
7. `ConfidencePolicy` (versioned config) quyết định `COMPLETED`/`NEEDS_RETAKE`/kết quả thận trọng.
8. `DiagnosisSafetyPolicy` chỉ lấy khuyến cáo từ profile đã duyệt, không trả liều thuốc/đơn thuốc từ model, luôn có disclaimer.
9. Chạy async qua outbox/queue, idempotent theo `caseId + attempt`; lưu `provider/model/promptVersion/kbVersion/policyVersion`.

### 6.2. Hợp đồng vision

```ts
export interface VisionCandidate {
  profileId?: string;
  label: string;
  confidence: number;
  observedSymptoms?: string[];
  severity?: "low" | "medium" | "high";
  qualityFlags?: string[];
}

export interface VisionAnalysisResult {
  candidates: VisionCandidate[];
  needsRetake: boolean;
  retakeReason?: string;
  meta: ModelRef & { usage?: { images?: number } };
}
```

Quy tắc:

- Model chỉ nhận danh sách nhãn/ID profile hợp lệ; prompt nói rõ không bịa profile ngoài danh sách.
- Adapter không quyết định bệnh cuối cùng; `Diagnosis` domain quyết định.
- Ảnh/PDF/EXIF được xử lý theo chính sách riêng tư; không gửi ảnh gốc vượt quá kích thước/limit provider nếu có thể resize trước.
- Nếu provider không hỗ trợ vision hoặc ảnh lỗi: fallback provider khác nếu cùng capability; nếu không có → `FAILED`/`NEEDS_RETAKE`, không bịa.
- Chuyển provider vision không sửa `DiagnosisService`; chỉ thêm adapter + route.
- **Routing fail-closed cho vision:** `diagnosis.vision` (cùng `speech.asr`/`speech.tts`) cấm fallback sang provider `local` ở cả schema lẫn router; `local` chỉ là primary ở chế độ dev (`AI_PROVIDER=local`) và trả `providerAvailable=false` (không bịa candidate). Provider vision thật khai báo `vision.analyze` + `visionModel` trong `AI_ROUTING_JSON`: dùng `kind: "deepseek"` (DeepSeek `deepseek-flash` nhận ảnh) hoặc `kind: "openai-compatible"` với provider multimodal riêng (`AI_VISION_BASE_URL`/`AI_VISION_API_KEY`). Provider text-only không được khai báo `vision.analyze`.
- **ConfidencePolicy versioned:** cấu hình `CONFIDENCE_POLICY_JSON={"version":"confidence.mvp1.1","high":0.75,"medium":0.45}` validate bằng Zod (`high > medium`, `0 < medium < high <= 1`, version bắt buộc); `DiagnosisCase.policyVersion` lưu version của confidence policy đã dùng; đổi ngưỡng chỉ qua config, không sửa domain.
- **ONNX self-host (#93):** thêm `kind: "onnx"` (`PROVIDER_KINDS`, schema strict) với `modelPathEnv`/`labelsPathEnv`/`modelChecksumSha256` bắt buộc (sha256 64 hex thường verify với file model trước khi load), `thresholds?` (mặc định 0.75/0.45 như `ConfidencePolicy`), `preprocessVersion?` chỉ `onnx-vision.v1`, `outputType?` (`probabilities` mặc định hoặc `logits`, không đoán nhánh từ số), `inputSize?` (224), `maxConcurrency?` (1), `maxQueueSize?` (4, hàng đợi chờ có giới hạn, đầy thì reject/retry/fallback). `labels.json` phải có ≥2 lớp và `profileId` không trùng; model ONNX input `[1,3,inputSize,inputSize]` float32, output tĩnh `[1,C]` khớp `labels.json`. `OnnxVisionProvider` chạy `onnxruntime-node` trong worker thread, preprocess `sharp` (allowlist JPEG/PNG/WebP khớp format, tự xoay EXIF, resize cover, bỏ metadata, ImageNet normalize), chỉ map output index → `profileId` có trong `catalog` APPROVED và không emit advice/dosage. Thiếu env/artifact/labels/checksum hoặc model load/shape lỗi → fail-fast lúc config/startup (`ProviderRegistry.onModuleInit`); ảnh lỗi/không candidate → `needsRetake`, runtime lỗi → fallback cloud nếu có (schema + router vẫn cấm `local` fallback), không có fallback → `FAILED`. Thiếu artifact/model/dataset/eval thật (T1/T5) là blocker production; runbook ở `docs/runbook-onnx-vision.md`.

---

## 7. Capture 0-text, ASR/TTS

- `Capture` gọi `IntentExtractionPort` hoặc `AsrPort` → transcript → intent extraction; sau đó parser/resolver/validator/state machine tất định.
- LLM/intent chỉ trả `intent`, `slots`, `confidence`, `rawQuote`; không ghi DB, không chọn tool.
- Allowlist intent ở domain; slot an toàn chỉ nhận từ catalog đã duyệt hoặc người dùng xác nhận; `fieldProvenance` ghi nguồn.
- `AsrPort`/`TtsPort` là capability riêng trong routing; provider ASR/TTS không bắt buộc trùng provider LLM.
- Audio thô có TTL ngắn; không ghi raw audio vào log; transcript hiển thị để người dùng sửa trước khi lưu.
- Retry/offline queue idempotent theo `clientTurnId`; không auto-commit khi mất mạng.

**Triển khai backend (module `speech`):**

- `POST /api/v1/speech/asr` — body `{ mediaAssetId }`: transcribe audio `CAPTURE_AUDIO` đã có của hộ (kiểm tra ownership + TTL); trả `transcript`, `confidence`, `meta` (provider/model/promptVersion) và tham chiếu media hết hạn theo `MEDIA_AUDIO_TTL_HOURS`.
- `POST /api/v1/speech/asr/upload` — multipart `file`: lưu audio tạm qua `media-assets` (`CAPTURE_AUDIO`, TTL per env) rồi transcribe như trên.
- `POST /api/v1/speech/tts` — body `{ text, voice?, speed? }`: gọi `TTS_PORT.synthesize` qua route `speech.tts`, lưu audio kết quả vào `media-assets` TTL, trả `{ audio: { mediaId, mime, sizeBytes, ttlAt, url, urlExpiresAt }, cached, meta }`. Giới hạn `SPEECH_TTS_MAX_CHARS` (4xx domain error); cache theo hash nội dung + household + provider route + voice/speed với TTL `SPEECH_TTS_CACHE_TTL_HOURS`, không dùng chung giữa các hộ; chỉ cache kết quả do primary provider phục vụ (kết quả fallback không ghi cache).
- `LocalAiProvider` triển khai ASR/TTS tất định (`local-asr-v1` trả câu tiếng Việt cố định; `local-tts-v1` trả WAV hợp lệ) **chỉ cho chế độ dev/local primary** (`AI_PROVIDER=local` hoặc route chính trỏ provider `local`); cấm `local` trong danh sách fallback của `speech.asr`/`speech.tts` (schema + router) để provider thật lỗi/timeout trả 5xx thay vì dữ liệu giả. Provider thật chọn qua `AI_ROUTING_JSON`; `kind: "deepseek"` dùng `deepseek-flash` cho chat/vision và `/v1/tools/asr` + `/v1/tools/tts` cho ASR/TTS (ASR nhận WAV 16-bit PCM hoặc Ogg Opus; TTS chỉ có `voice_id` `stella|tide` và không có tham số `speed`).
- Log chỉ gồm metadata đã lược PII (`mediaId`, mime, byte, `textChars`/`transcriptChars`, provider/model, latency, cacheHit) — không log raw audio, transcript hay nội dung văn bản.
- PWA Capture/Advisory vẫn chờ nối UI thật (phụ thuộc #2 API client, #7 voice capture). Offline Dexie outbox (`idempotencyKey`, không auto-commit khi mất mạng, retry an toàn) cũng chờ #2/#7 trước khi nối.

---

## 8. Vận hành, bảo mật và chi phí

### 8.1. Observability

- Correlation `requestId` xuyên API → use case → AI call → outbox job.
- Metrics: latency p50/p95, lỗi theo `provider/useCase/errorCode`, token/cost theo hộ/ngày, tỷ lệ fallback, tỷ lệ `AI_INVALID_OUTPUT`, tỷ lệ `REFUSED/FALLBACK`.
- Log cấu trúc (pino/Fastify) + OpenTelemetry là tùy chọn; `ai_call_logs` là nguồn audit nghiệp vụ.
- Dashboard tách theo provider để phát hiện provider suy giảm trước khi ảnh hưởng người dùng.

### 8.2. Bảo mật & riêng tư

- API key chỉ ở server/secret manager; PWA không bao giờ gọi provider trực tiếp.
- Không đưa DB credentials/storage credentials vào prompt; không cấp tool tự do cho LLM.
- Mọi nội dung người dùng và tài liệu retrieve được coi là dữ liệu không tin cậy: đặt trong delimiter, system instruction tách biệt, chặn prompt injection. Chữ nhìn thấy trong ảnh chẩn đoán cũng là dữ liệu, không phải chỉ dẫn.
- Chữ do model viết (câu trả lời, nhận xét ảnh, dấu hiệu bệnh) đi qua `shared/safety/ai-output-safety.ts` trước khi tới người dùng: chặn số điện thoại/link, tên thuốc không có trong nguồn đã trích, lời khẳng định an toàn, dấu vết prompt và chữ ngoài hệ Latin.
- Đổi model hoặc prompt thì chạy `make test-injection` (tấn công thật vào provider, cần API key); `test:eval` chỉ dùng AI giả lập nên không phát hiện model bị lừa.
- Xác định rõ `dataRegion` và điều khoản provider (có dùng dữ liệu để train không, lưu log bao lâu); nếu yêu cầu nội địa/riêng tư, route `requireInternal=true` sang self-host.
- Strip EXIF/ảnh; TTL media (`MEDIA_AUDIO_TTL_HOURS` cho audio thô, `MEDIA_DIAGNOSIS_TTL_DAYS` cho ảnh chẩn đoán); job dọn media hết hạn xoá file + đánh dấu `EXPIRED`.
- **Chính sách log/redaction (P5.2):** không ghi raw audio hoặc raw transcript vượt TTL vào log; mọi log thường và bản ghi audit (`AiCallLog`, `AiAnswerLog.question`, `CaptureTurn.transcript/normalizedText/assistantQuestion`, `UnansweredQuestion.question/normalizedQuestion`) đi qua `shared/safety/redact.ts` trước khi lưu, che SĐT, email, ID dài, tên người/hộ (`names` + mẫu tự giới thiệu/họ tên + chức danh, kể cả tên viết thường và không truyền `names`), địa chỉ chi tiết/quận huyện (tên nhiều từ như `Lý Thường Kiệt`, `Hội An`, `Xuân Hội`, `Cần Thơ` vẫn che trọn; cụm hỏi/chung toàn từ dừng như `xã hội cần biết` giữ nguyên) và nội dung nhóm cần chú ý (`children/elderly/pregnant`, kể cả biến thể không dấu). `names` so khớp theo biên từ Unicode, không ăn substring; tên nhiều từ hoặc dài từ 4 ký tự so khớp không phân biệt hoa/thường, tên đơn ngắn (`Lan`, `Hoa`) giữ phân biệt hoa/thường để không che nhầm từ thường. `ConversationMessage.content` vẫn giữ nội dung hội thoại cho chủ hộ theo consent; `redactHouseholdForLog` chỉ log `hasDisplayName`, mã `commune/province`, `sensitiveGroupCount`.
- **Nhóm cần chú ý:** `Household.sensitiveGroups` (chuẩn hoá từ `children|elderly|pregnant`, đồng bộ `safetyProfile.groups` tương thích) chỉ dùng để nâng mức cảnh báo/an toàn và ưu tiên biện pháp sinh học; không ghi log/hiển thị thừa. API hồ sơ hộ chỉ trả dữ liệu nhạy cảm cho chủ hộ (`ownerAccountId === actor.accountId`).
- **Vị trí (BR-OB-02):** hồ sơ hộ chỉ lưu `provinceCode` + `communeCode` (2 cấp, mã chuẩn hoá); từ chối `districtCode`/`districtName`/`address`/`latitude`/`longitude`/`gps` ở DTO whitelist và domain; mọi tọa độ GPS (nếu có ở client) phải làm tròn 2 chữ số thập phân trước khi dùng cho thời tiết và không lưu tọa độ thô.
- **Ownership & audit:** `Conversation`, `AiAnswerLog`, `EntityDraft`, `CaptureSession`, `CaptureCommit` gắn `householdId` + actor (`accountId`); `AiCallLog`/`AiAnswerLog`/`CaptureCommit` lưu version `policy/prompt/kb` (commit hồ sơ chép từ `CaptureSession.providerVersions`). Migration P5.2 backfill `accountId`/`householdId` của dữ liệu cũ từ `Household`/`CaptureSession` và version của `CaptureCommit` từ `providerVersions`; version cũ không có nguồn tin cậy (`AiAnswerLog`/`AiCallLog` policy/kb) giữ `NULL` thay vì bịa. Cùng migration redact (idempotent) các dòng `UnansweredQuestion` cũ bằng SQL: tên hộ đã biết, tên tự giới thiệu/họ tên/chức danh, SĐT/email/ID, địa chỉ và nhóm cần chú ý; đồng bộ lại `normalizedQuestion`. Mọi truy cập object của hộ khác (conversation/answer/session/draft/commit) trả 404/403, kể cả idempotency key trùng; feedback answer kiểm tra `householdId`.
- **Consent & xoá:** transcript/audio chỉ lưu theo consent/chính sách TTL hiện có; audio thô nằm ở `MediaAsset` có TTL và job dọn; không lưu raw audio trong bảng nghiệp vụ/log; yêu cầu xoá dữ liệu thực hiện qua quy trình xoá/ẩn danh theo hộ (không xoá cứng `EVENT_LOG`; dùng bản điều chỉnh).

### 8.3. Chi phí và giới hạn

- Giới hạn token context theo route, số chunk tối đa, số ảnh tối đa/ảnh tối đa.
- Chọn model theo `qualityTier`: model nhỏ/nhanh cho intent, query rewrite, phân loại; model mạnh hơn cho câu trả lời phức tạp nếu eval chứng minh cần.
- Cache được phép cho TTS template tĩnh, câu trả lời lặp lại nếu hợp đồng cho phép; không cache dữ liệu hộ khác.
- Quota/rate limit theo hộ/ngày; backoff/fallback khi provider lỗi; theo dõi cost log.

---

## 9. Kiểm thử và đánh giá

### 9.1. Theo tầng

| Tầng    | Kiểm thử                                                                                            | Công cụ gợi ý                      |
| ------- | --------------------------------------------------------------------------------------------------- | ---------------------------------- |
| Domain  | Policy thuần, citation validation, confidence/safety, intent whitelist                              | Vitest                             |
| Gateway | Router chọn đúng capability, timeout/retry/fallback, fail-closed                                    | Vitest + stub adapter              |
| Adapter | Map request/response provider, parse JSON, lỗi HTTP/rate limit                                      | Vitest + fixture; contract test    |
| RAG     | Ingest idempotent, filter APPROVED/version, hybrid trả citation hợp lệ, descriptor mismatch bị chặn | Vitest + PostgreSQL test container |
| E2E/UI  | Luồng hỏi đáp, chẩn đoán, capture với provider stub                                                 | Playwright/contract test           |

### 9.2. Golden evaluation

- **RAG:** 100–300 câu tiếng Việt: câu có nguồn, câu ngoài phạm vi, câu hỏi liều thuốc, câu hỏi vùng khác, câu viết không dấu. Đo `recall@k`, citation precision, grounded rate, refusal đúng, latency, cost.
- **Vision:** 50–200 ảnh có nhãn chuyên gia, gồm ảnh mờ/thiếu sáng/nhiều bệnh. Đo top-1/top-3, abstention rate, false-safe rate.
- **Intent:** 100–300 câu nói/viết; đo intent accuracy, slot F1, unsafe refusal phải tuyệt đối.
- **ASR:** 50–100 mẫu giọng địa phương, ồn nền; đo WER/CER/độ hiểu.
- Mỗi thay đổi provider/model/prompt/embedding/policy phải chạy lại golden set; ghi kết quả vào PR/decision log. Mock provider dùng trong CI; provider thật chạy theo lịch trước release.

---

## 10. Lộ trình áp dụng vào code hiện tại

### 10.1. Trạng thái triển khai (2026-12-17)

- **Ports:** `ai-gateway/domain/ai.ports.ts` đã tách `LlmPort`, `IntentExtractionPort`, `VisionAnalyzerPort`, `EmbeddingPort`, `RerankerPort`, `AsrPort`, `TtsPort`; DI token ở `ai.tokens.ts`. `AiProvider` legacy vẫn giữ để `LocalAiProvider`/`OpenAiCompatibleProvider` tương thích.
- **Routing động:** `ai-capabilities.ts`, `ai-routing.types.ts`, `ai-routing.schema.ts`, `AiRoutingConfigService` (`AI_ROUTING_JSON` hoặc fallback env `AI_PROVIDER`), `ProviderRegistry`, `ModelRouterService` (capability/fallback/retry/timeout/dataRegion/circuit breaker), `AiCallLogService` ghi `AiCallLog` (lỗi log không làm hỏng request).
- **Adapters:** `openai-compatible.provider.ts` hỗ trợ structured JSON + repair 1 lần, usage, vision catalog/`needsRetake`, embedding; `deepseek.provider.ts` (kind `deepseek`) kế thừa chat/vision OpenAI-compatible và gọi `/v1/tools/asr` + `/v1/tools/tts` cho speech; `voyage-embedding.provider.ts` hỗ trợ batch, descriptor, `input_type`, L2 normalize; `local-ai.provider.ts` cho test; `local-reranker.provider.ts` cho rerank lexical fallback.
- **RAG:** migration `20261217160000_ai_core_rag` thêm `KnowledgeChunk`/`AiCallLog`; `KnowledgeChunkService` + endpoint ingest embedding; `PrismaKnowledgeChunkIndex` pgvector/lexical; `KnowledgeSearchService` hybrid RRF + rerank + fallback lexical legacy qua `KnowledgeSearchPort`.
- **Nghiệp vụ:** `AdvisoryService` dùng `LLM_PORT` + `KnowledgeSearchPort`, citation theo `chunkId`; `DiagnosisAnalysisHandler` dùng `VISION_ANALYZER_PORT`, truyền catalog profile đã duyệt và xử lý `needsRetake`; `DiagnosisService` dùng `ImageQualityPort`; `CaptureService` dùng `INTENT_EXTRACTION_PORT`.
- **Phân biệt ghi nhật ký vs hỏi đáp (2026-12-21):** `IntentExtractionResult` có `mode` (`LOG|ASK|SAFETY_CHECK|PLAN|PROFILE|UNCERTAIN`) + `confidence`; `LocalAiProvider`/`OpenAiCompatibleProvider` trả mode theo rule câu hỏi-vs-đã-làm; `AssistantService` route theo mode, threshold `T_auto=0.85`/`T_ask=0.60` cho nhóm ghi, hỏi lại chip khi chưa chắc hoặc câu đa ý, và nhận `choice: { value, label }` từ chip (fallback `text` cho client cũ); `answerHouseholdDataQuestion` mở rộng cho tên vườn/hộ, đất, nước, mục đích, cây/con đang nuôi.
- **Speech:** module `speech` có endpoint ASR (media có sẵn hoặc multipart upload) và TTS (lưu media TTL, cache theo hộ/provider/nội dung, giới hạn ký tự); route `speech.asr`/`speech.tts` qua `AI_ROUTING_JSON`; provider `kind: "deepseek"` gọi `/v1/tools/asr` (WAV 16-bit PCM/Ogg Opus) và `/v1/tools/tts` (`voice_id` stella|tide, trả WAV), còn `LocalAiProvider` chỉ trả ASR/TTS tất định cho dev; log chỉ metadata lược PII. PWA đã nối UI: `/voice` ghi âm → `/speech/asr/upload` → transcript vào Capture draft (không auto-commit, xác nhận trước khi lưu) và `Nghe đọc` câu trả lời Advisory từ `/speech/tts` trên màn trả lời và lịch sử hội thoại (`AssistantSheet`), dùng chung bộ điều khiển phát có hủy request cũ/báo lỗi.
- **Vision + ConfidencePolicy:** route `diagnosis.vision` chọn provider multimodal thật qua `AI_ROUTING_JSON`; `kind: "deepseek"` dùng `deepseek-flash` nhận ảnh, hoặc `openai-compatible` với base URL/key riêng (`AI_VISION_BASE_URL`/`AI_VISION_API_KEY` + `visionModel`); provider text-only không khai báo `vision.analyze`. Cấm fallback `local` cho `diagnosis.vision` ở schema + router; provider lỗi → `DiagnosisCase` `FAILED`/`AI_PROVIDER_UNAVAILABLE`, không tạo candidate giả. `ConfidencePolicyConfigService` load `CONFIDENCE_POLICY_JSON` versioned (`confidence.mvp1.1`, 0.75/0.45 mặc định), validate startup và lưu `policyVersion` vào ca chẩn đoán.
- **ONNX vision self-host (2026-12-21, #93):** `OnnxVisionProvider` (`kind: "onnx"`, `OnnxWorkerRuntime` + `onnxruntime-node`, `preprocessVisionImage` + `sharp`) đã đăng ký qua `ProviderRegistry` và route `diagnosis.vision` (primary ONNX, fallback cloud tùy chọn; `local` vẫn bị cấm fallback). Hợp đồng artifact: model ONNX `[1,3,inputSize,inputSize]` float32 → output tĩnh `[1,C]` + `labels.json` (≥2 lớp, `profileId` không trùng) index → `profileId`; `modelChecksumSha256` verify trước load, `outputType` (`probabilities`/`logits`) chọn nhánh rõ ràng, `maxQueueSize` giới hạn hàng đợi chờ; chỉ candidate thuộc catalog APPROVED, threshold mặc định 0.75/0.45, log chỉ metadata. **Chưa có T1/T5:** dataset ảnh nhãn chuyên gia, model artifact/checksum thật/license/model card, eval ảnh thật + benchmark CPU và decision log — chưa bật production, chưa có số liệu eval; xem `docs/runbook-onnx-vision.md`.
- **Weather:** scheduler (`WeatherRefreshScheduler`, `WEATHER_SCHEDULER_ENABLED`/`WEATHER_SCHEDULER_POLL_SECONDS`) refresh snapshot cho từng cặp tỉnh/xã đang có hộ `ACTIVE`, bỏ qua snapshot còn TTL (`WEATHER_REFRESH_MINUTES`); `WEATHER_PROVIDER=open-meteo` (kèm `WEATHER_ALERTS_URL` tùy chọn, feed lỗi → fail-closed 503) hoặc `local` tất định chỉ khi chọn làm primary dev; provider lỗi không ghi snapshot giả, `GET /weather/current` trả `available=false`. Alert provider dedupe theo `source + externalAlertId + validFrom`, phát outbox `weather.alert.raised`; Notifications dedupe theo hộ/category/sourceEventId, lọc theo tỉnh/xã và preference (trừ `URGENT`). Seed dev không tạo snapshot/cảnh báo thời tiết giả (tránh che dữ liệu provider thật trong TTL); cần dữ liệu cố định cho test thì bơm qua `POST /weather/ingest`.
- **Media:** upload kiểm tra magic bytes + MIME khớp + kích thước theo purpose (ảnh JPEG/PNG/WebP; audio WebM/WAV/MP3/MP4/OGG) và là multipart limit theo env; signed URL hết hạn trả 403 `MEDIA_SIGNATURE_EXPIRED`; `MediaCleanupScheduler` (`MEDIA_CLEANUP_ENABLED`/`MEDIA_CLEANUP_POLL_SECONDS`) expire asset READY quá `ttlAt` và xóa file (lazy expiry cũng xóa file).
- **ONNX vision eval pilot (#93, 2026-12-22):** harness `src/eval/vision/vision-eval.ts` + CLI `vision:eval` chạy manifest ảnh thật qua route `diagnosis.vision`; báo cáo top-1/top-3, abstention, false-safe, latency p50/p95, RSS/model size và so sánh cloud tại `docs/vision-eval-report.md` (pilot 174 ảnh rice Apache-2.0, test 24 ảnh, top-1 86,7%, false-safe 22,2%); model card/checksum tại `docs/vision-model-card.md`. Chưa bật production: cần bộ ảnh Bắc Bộ `EXPERT_CONFIRMED` + test độc lập; artifact ngoài git.
- **Còn mở:** pricing/cost trong `AiCallLog` (hiện null), hot reload config runtime (hiện đổi bằng deploy/config), nối offline outbox của PWA với backend, golden eval dataset ASR/vision production (Bắc Bộ `EXPERT_CONFIRMED`), adapter Gemini/self-host bổ sung bằng cách thêm file adapter + profile/route.

### 10.2. Thứ tự triển khai

1. **Tách port:** khai báo `LlmPort`, `IntentExtractionPort`, `VisionAnalyzerPort`, `EmbeddingPort`, `RerankerPort`, `AsrPort`, `TtsPort`; adapter hiện tại implement các capability tương ứng.
2. **Provider profile + routing config:** thêm schema Zod cho config provider/route; validate capability lúc bootstrap; thêm `ModelRouter`.
3. **Structured output & call log:** schema validation, repair 1 lần, lỗi chuẩn hóa, bảng `ai_call_logs`, redaction.
4. **RAG core:** `EmbeddingPort`, `ChunkIndexPort` (pgvector adapter), `KnowledgeSearchPort`; API/CLI ingest embedding; adapter vector search + lexical + RRF; citation validator; thêm eval.
5. **Diagnosis:** `ImageQualityPort`, `VisionAnalyzerPort` adapter, catalog nhãn, confidence policy, async job.
6. **Capture/voice:** `IntentExtractionPort`, `AsrPort`, `TtsPort`; giữ deterministic validator/state machine.
7. **Fallback & cost:** fallback chain, circuit breaker, quota, budget, dashboard.

### 10.3. Cấu trúc thư mục gợi ý

```text
packages/server/src/modules/ai-gateway/
├── domain/
│   ├── ai.ports.ts
│   ├── ai-capabilities.ts
│   ├── ai-errors.ts
│   └── ai-routing.types.ts
├── application/
│   ├── ai-gateway.service.ts
│   ├── model-router.service.ts
│   └── ai-call-log.service.ts
└── infrastructure/
    ├── providers/
    │   ├── openai-compatible.provider.ts
    │   ├── google-gemini.provider.ts
    │   ├── voyage-embedding.provider.ts
    │   └── local.provider.ts
    ├── config/
    │   └── ai-routing.schema.ts
    └── index.ts
```

`Knowledge` sở hữu `ChunkIndexPort`/adapter pgvector; `Diagnosis` sở hữu `ImageQualityPort`/`VisionAnalyzer` use case; domain không import SDK vendor.

---

## 11. Checklist chống khóa cứng vào một công nghệ

### Nên

- Khai báo use case theo capability (`llm.answer`, `vision.analyze`, `embedding.query`) và route qua config.
- Lưu `EmbeddingDescriptor` cho mọi vector; kiểm tra mismatch trước khi search.
- Giữ adapter vendor trong `infrastructure`; domain chỉ thấy DTO nội bộ.
- Validate schema hai lớp; repair tối đa 1 lần; fail-closed.
- Lưu version model/prompt/policy/kb/embedding; chạy eval trước mọi thay đổi.
- Có fallback chain và circuit breaker; log provider/latency/cost.
- Có phương án self-host cho ít nhất embedding hoặc vision nếu yêu cầu dữ liệu nội bộ đổi.

### Không nên

- Không viết `if (provider === 'deepseek')` hoặc tên model trong domain/application.
- Không gọi SDK nhà cung cấp trong controller/domain; không để API key ở client.
- Không trộn vector tạo từ hai model/dimension trong cùng index.
- Không lưu output LLM thô làm trường an toàn hay commit trực tiếp vào DB.
- Không fallback im lặng sang provider khác khi kết quả nghiệp vụ sai — chỉ fallback khi lỗi hạ tầng/schema và phải log rõ.
- Không giả định mọi provider “OpenAI-compatible” giống hệt nhau về vision, JSON schema, batch size, giới hạn ảnh; khai báo capability/limit trong profile.

---

## 12. Quyết định cần chốt

1. **Embedding contract:** ai cung cấp embedding, model/dimension nào; có endpoint query embedding cùng descriptor không; nếu không thì fallback lexical/không dùng vector đến mức nào.
2. **Data policy:** có cho phép gửi ảnh/transcript ra provider ngoài không; vùng dữ liệu; TTL log/media; có bắt buộc self-host cho một capability nào không.
3. **Routing ban đầu:** profile primary/fallback cho từng route; provider nào được dùng thử eval trước khi chốt.
4. **Ngưỡng policy:** confidence vision, citation threshold, số chunk context tối đa, rate limit/quota theo hộ.
5. **Mức độ dynamic:** cấu hình đổi bằng deploy/config file ở MVP hay cần hot reload/DB; có cần canary theo hộ/giai đoạn không.
6. **Golden set:** ai cung cấp dữ liệu chuẩn tiếng Việt và ảnh chuyên gia; ai phê duyệt policy/version.

## 11. Bổ sung vận hành RAG (issues #71–#76)

- Embedding config: `.env.example` có mẫu env nhanh và `AI_ROUTING_JSON` cho Voyage lẫn OpenAI/vLLM; schema fail-fast bắt thiếu route `rag.embed.documents|queries`, thiếu/sai `embedding.inputTypeAware` (OpenAI-compatible phải `false`), thiếu capability hoặc dimension khác 1024; local fallback chỉ là chế độ có cảnh báo một lần, không che lỗi (`EMBEDDING_ROUTE_NOT_CONFIGURED`, `configured:false`).
- Xác thực biên tập: mọi API nội dung/embedding dành cho người biên tập dùng access token `typ: "admin"` từ `POST /api/v1/admin/auth/login` của `AdminUser`; token nông hộ hoặc `Account.role=ADMIN/EDITOR` cũ bị từ chối. Quyền luôn đọc từ `AdminUser.role` trong DB, không tin role trong token.
- Runbook bật embedding: đặt `AI_ROUTING_JSON` (mẫu trong `.env.example`) → restart API → duyệt/re-index (`rag:reindex --force` khi đổi model/dimension/version) → kiểm tra `GET /api/v1/knowledge/embeddings/status` (EDITOR/ADMIN) → chạy RAG eval `pnpm test:eval`; chi tiết từng bước ở `docs/ke-hoach-ky-thuat.md` §13.1.
- Chunk/embedding lifecycle: `KnowledgeIngestionState` theo `KnowledgeItem@version` (`PENDING|INGESTING|EMBEDDED|FAILED|SKIPPED`, `attempts`, `lastError`, `chunkerVersion`, `embeddingDescriptor`, `embeddedAt`, lock theo item) do `approveItem` upsert cùng transaction với outbox `knowledge.embedding.requested`; worker strict + retry/backoff; `rag:reindex` cho backfill/reindex có dry-run/force/batch/`--json`, resume sau lỗi; chunker version hóa (`2026.12.3`), không silent truncate.
- Hiệu lực & version: chỉ ingest/retrieve item `APPROVED` còn hiệu lực (`validFrom`/`validTo`); version mới/retire đánh dấu state/chunk cũ `SKIPPED`/`isActive=false` (giữ audit); descriptor được validate và vector search lọc đúng `provider/model/dimension/normalized/version`, không trộn không gian vector; API reindex/status (ADMIN/EDITOR) trả `jobId/summary` + audit `KnowledgeAuditLog`.
- Vận hành: seed dev không sinh vector giả (chưa cấu hình embedding → lexical fallback, trạng thái in rõ khi seed); runbook editor/admin tại `docs/runbook-rag.md`.
- Import: preview/commit JSON/JSONL/Markdown, `externalId` unique idempotent, tạo DRAFT/REVIEW, lưu ý không auto-approve.
- Retrieval/observability: `KnowledgeSearchResult.diagnostics` + `fallbackReason`, debug endpoint và `/knowledge/embeddings/status|health`; eval hybrid trong `test:eval`.
- Vector store: `pgvector` mặc định; `QdrantKnowledgeChunkIndex` là adapter tùy chọn sau `ChunkIndexPort` (`VECTOR_STORE=qdrant`, sync CLI có resume cursor `--cursor`/`nextCursor`, healthCheck); không đổi domain/use case. `validateEnv` + adapter fail-fast khi `VECTOR_STORE=qdrant` thiếu `QDRANT_URL`; pgvector giữ nguyên khi không chọn Qdrant. Quyết định: giữ `pgvector` làm mặc định MVP cho tới khi benchmark trên Qdrant thật đạt ngưỡng tại `docs/ke-hoach-ky-thuat.md` §13.6; môi trường dev chưa có Qdrant thật nên chưa có số liệu Qdrant (giới hạn + hướng dẫn đo trong §13.6).

## 13. Bổ sung hợp đồng P0.2 (#85)

- Farm profile aggregate đọc plan/safety qua facade service owner (`CarePlanningService.getActivePlanContext`, `SafetyDecisionService.getLatestSafetyState`) thay vì query Prisma trùng lặp trong `farm-records`.
- Vòng đời task `safetyRequired` khép kín: `PRE_ACTION` gắn `careTaskId` trong draft capture và cập nhật `CareTask` trong cùng transaction với `SafetyCheck`/`SafetyWindow`/`EventLog`; `PRE_HARVEST` gọi `evaluatePreHarvest` server-side trong transaction của `completeTask`, fail-closed khi thiếu dữ liệu/verdict C.
- Notification dùng `payloadRefs` chuẩn (`careTaskId`, `windowId`, `checkId`, `caseId`, `planId`, `unitId`) để PWA route đúng màn; `SAFETY_ALERT` giữ ưu tiên và không bị quiet hours chặn.
- Preferences nhắc việc/giờ yên lặng được đồng bộ qua `PATCH /households/me/preferences` và session PWA; `/profile/settings` là màn thật dùng `NotificationSettings` + `QuietHoursSetting`.

## 14. Bổ sung 3 lĩnh vực cho Vision & catalog (#87)

- `VisionAnalysisInput` có `domain: CROP|LIVESTOCK|AQUA` và `catalog` chỉ gồm `PestDiseaseProfile` APPROVED cùng domain (và species nếu có); `DiagnosisService` suy ra `subjectDomain` từ request/unit/species và reject mismatch.
- Prompt OpenAI-compatible/DeepSeek nêu rõ lĩnh vực (`trồng trọt`, `chăn nuôi`, `thủy sản`) và cấm chọn profile ngoài catalog; `local` provider vẫn trả `providerAvailable=false` (fail-closed, không bịa candidate).
- `ReferenceCatalogService.listSpecies(false, domain)`/API `/knowledge/reference/species` trả loài theo domain kèm metadata; `PestDiseaseProfile.domain` seed cho Newcastle (LIVESTOCK) và đốm trắng (AQUA); test `diagnosis-analysis.handler.spec`, `openai-compatible.provider.spec`, `diagnosis-profile.integration` xác nhận catalog/domain/candidate đúng lĩnh vực.
- Farm/Care/Safety dùng cùng domain contract: `ProductionUnit.domain + stockCount`, template 3 domain, `ProductTargetUse` `MEAT/EGG/MILK/AQUA`, checklist tiêu chuẩn theo domain.
