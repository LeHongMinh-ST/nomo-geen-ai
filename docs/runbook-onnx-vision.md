# Runbook vận hành ONNX vision self-host (issue #93)

Áp dụng cho adapter `OnnxVisionProvider` (`kind: "onnx"`) sau `VisionAnalyzerPort`, route `diagnosis.vision`.
Phạm vi PR: T2–T4 (adapter/config/registry/test) + tài liệu; T1/T5 đã có **pilot kỹ thuật**
(bộ 174 ảnh thật Apache-2.0, model ONNX MobileNetV2+linear, eval qua route `diagnosis.vision`)
trong `docs/vision-model-card.md` và `docs/vision-eval-report.md`. Artifact/model ảnh **không nằm
trong git** (mount read-only khi deploy). Pilot chưa phải nghiệm thu production vì nhãn mới ở mức
`EXPERT_REVIEWED` kế thừa từ dataset và chưa phủ collection plan 81 bệnh Bắc Bộ; xem mục 1.

## 1. Trạng thái & blocker (T1/T5)

- **T1 (pilot xong, production còn thiếu):** pilot dùng 174 ảnh thật từ
  `minhhungg/rice-disease-dataset` (Apache-2.0), manifest/plan ở
  `packages/server/prisma/seed-data/north-vietnam/vision/pilot/`, train 115 / validation 35 / test 24;
  nhãn kế thừa nguồn ghi `EXPERT_REVIEWED`, **chưa có chuyên gia NomoGreen xác nhận** và chưa phủ
  đủ 81 hồ sơ Bắc Bộ, chưa có nhóm blur/thiếu sáng/nhiều bệnh gán nhãn riêng. Model pilot:
  `rice-mobilenetv2-pilot-v1` (MobileNetV2 ImageNet + linear head 21 lớp), checksum
  `3ea4a5badecb3120e6f944758f238e135e5c27cd812b34338ea38c48db60c919`; xem `docs/vision-model-card.md`.
- **T5 (pilot xong):** `packages/server/src/eval/vision/vision-eval.ts` + CLI
  `pnpm --dir packages/server run vision:eval` chạy manifest qua route `diagnosis.vision`,
  báo cáo top-1/top-3, abstention, false-safe, latency p50/p95, RSS/model size; test split 24 ảnh:
  top-1 13/15 (86,7%), abstention 2/15, từ chối ngoài catalog 7/9, false-safe 2/9,
  latency p50/p95 9,13/17,86 ms; so sánh cloud DeepSeek và decision log trong
  `docs/vision-eval-report.md`. Production vẫn cần bộ ảnh Bắc Bộ có `EXPERT_CONFIRMED` và
  nghiệm thu lại trên test độc lập.
- Artifact thật **không** commit vào git; đặt ở volume read-only khi deploy
  (ví dụ `/models/onnx-vision/`, xem mục 2). Không bật ONNX production khi chưa có
  artifact/checksum/model card và test độc lập được chuyên gia chốt.

## 2. Hợp đồng artifact & labels (pilot + production)

| Thành phần         | Placeholder / yêu cầu                                                                                                                                                        |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Model path         | `/models/onnx-vision/<model-file>.onnx` (volume read-only, không nằm trong git)                                                                                              |
| Model version      | Pilot: `rice-mobilenetv2-pilot-v1`; production đổi khi artifact đổi (ghi vào `DiagnosisCase.modelVersion`)                                                                   |
| Checksum           | `modelChecksumSha256` (64 hex thường) — bắt buộc verify trước load; pilot: `3ea4a5badecb3120e6f944758f238e135e5c27cd812b34338ea38c48db60c919`                                |
| License/model card | Pilot: MobileNetV2 ImageNet (`google/mobilenet_v2`, Apache-2.0) + dataset rice Apache-2.0; xem `docs/vision-model-card.md`; production cần model card/license/checksum riêng |
| Labels path        | `/models/onnx-vision/labels.json` (cùng thư mục volume)                                                                                                                      |
| Input ONNX         | 1 tensor float32 NCHW `[1, 3, inputSize, inputSize]`, RGB đã ImageNet-normalize theo `preprocessVersion`                                                                     |
| Output ONNX        | 1 tensor tĩnh `[1, C]` đúng thứ tự `labels.json`; `C` phải khớp số label; chọn `outputType` rõ ràng                                                                          |
| `labels.json`      | JSON array ≥2 lớp, `profileId` không trùng, theo index output; shape tĩnh `C` phải khớp; sai → fail-fast config                                                              |

Quy tắc map:

- Index output → entry `labels.json` → `profileId`; chỉ emit candidate nếu `profileId` có trong
  `catalog` APPROVED do `DiagnosisAnalysisHandler` truyền vào. Profile ngoài catalog bị bỏ.
- `labels.json` phải có ít nhất 2 lớp và không trùng `profileId`; thiếu/trùng fail-fast lúc load
  provider (không để softmax 1 lớp biến score thấp thành confidence 1.0 hoặc sinh candidate trùng).
- `outputType` là bắt buộc về mặt hành vi: mặc định `probabilities` (validate từng giá trị trong
  `[0,1]` và tổng trong `[0.95,1.05]`, sai → lỗi inference/fallback, không đoán softmax); đặt
  `logits` nếu model trả logits chưa softmax. Không có heuristic đoán nhánh từ giá trị output.
- Không emit advice/dosage; `VisionCandidate` chỉ có `profileId`, `label` (lấy từ catalog đã duyệt),
  `confidence`, `observedSymptoms?`, `qualityFlags?`. Domain `Diagnosis` vẫn quyết định kết quả cuối,
  tối đa 3 candidate, áp dụng `ConfidencePolicy` (`confidence.mvp1.1`: 0.75/0.45 mặc định).
- Threshold adapter mặc định `{ high: 0.75, medium: 0.45 }` (cùng ngưỡng `ConfidencePolicy`):
  candidate `< medium` bị loại; nếu không còn candidate → `needsRetake=true`
  (`LOW_CONFIDENCE` hoặc `NO_CATALOG_MATCH`); candidate `< high` gắn `qualityFlags: ["MEDIUM_CONFIDENCE"]`.
- Preprocess `onnx-vision.v1`: allowlist MIME `image/jpeg|image/png|image/webp` khớp format thật;
  decode `sharp`, tự xoay EXIF, resize cover về `inputSize` (mặc định 224), nền đen cho alpha,
  bỏ toàn bộ metadata EXIF/ICC, normalize ImageNet, tensor NCHW. Ảnh lỗi/sai MIME → `needsRetake=true`
  (`IMAGE_INVALID`); một phần ảnh lỗi → phân tích ảnh hợp lệ + flag `PARTIAL_IMAGE_SET`;
  ảnh nhỏ hơn `inputSize` → flag `LOW_RESOLUTION`.

## 3. Cấu hình bật ONNX

1. Mount artifact read-only và đặt env trỏ tới đường dẫn (tên env do `modelPathEnv`/`labelsPathEnv` chọn):
   ```sh
   # .env hoặc secret/volume deploy
   ONNX_MODEL_PATH=/models/onnx-vision/<model-file>.onnx
   ONNX_LABELS_PATH=/models/onnx-vision/labels.json
   ```
2. Cấu hình `AI_ROUTING_JSON` với provider `kind: "onnx"` primary cho `diagnosis.vision`,
   fallback cloud nếu muốn (ví dụ OpenAI-compatible/DeepSeek; `local` bị cấm làm fallback):
   ```json
   {
     "providers": [
       {
         "id": "onnx-vision",
         "kind": "onnx",
         "modelPathEnv": "ONNX_MODEL_PATH",
         "labelsPathEnv": "ONNX_LABELS_PATH",
         "modelChecksumSha256": "<64-hex-sha256-của-artifact-T1>",
         "model": "rice-mobilenetv2-pilot-v1",
         "capabilities": ["vision.analyze"],
         "thresholds": { "high": 0.8, "medium": 0.6 },
         "preprocessVersion": "onnx-vision.v1",
         "outputType": "probabilities",
         "inputSize": 224,
         "maxConcurrency": 1,
         "maxQueueSize": 4,
         "limits": { "timeoutMs": 30000, "maxRetries": 1 }
       },
       {
         "id": "cloud-vision",
         "kind": "openai-compatible",
         "baseUrlEnv": "AI_VISION_BASE_URL",
         "apiKeyEnv": "AI_VISION_API_KEY",
         "model": "gpt-4o-mini",
         "visionModel": "gpt-4o-mini",
         "capabilities": ["vision.analyze"],
         "limits": { "timeoutMs": 30000 }
       }
     ],
     "routes": {
       "diagnosis.vision": {
         "primary": "onnx-vision",
         "fallback": ["cloud-vision"]
       }
     }
   }
   ```
   Nếu không muốn fallback cloud: bỏ `cloud-vision` khỏi `fallback` (ONNX-only fail-closed).
   Khi có fallback cloud, router gọi provider dự phòng khi ONNX lỗi/timeout **hoặc** khi ONNX
   abstain với `retakeReason` `LOW_CONFIDENCE` / `NO_CATALOG_MATCH` (ảnh hợp lệ nhưng ngoài
   phạm vi 3 bệnh lúa của model) / `SPECIES_UNKNOWN` (chưa biết ảnh là loài nào: ONNX không đoán). ONNX vẫn fail-closed với `IMAGE_INVALID`, `NO_IMAGES`,
   `NO_APPROVED_CATALOG` (không gọi cloud). Nếu fallback trả candidate thì kết quả dùng
   `modelVersion` của provider fallback; nếu fallback lỗi thì trả lại kết quả abstain của ONNX.
3. Restart API. Provider ONNX chạy inference trong worker thread (`onnxruntime-node`),
   giới hạn `maxConcurrency` (mặc định 1) và hàng đợi chờ `maxQueueSize` (mặc định 4); request
   vượt quá hàng đợi bị reject ngay để router retry/fallback thay vì chặn event loop.
4. Fail-fast lúc startup/config load khi:
   - thiếu `modelPathEnv`/`labelsPathEnv`/`modelChecksumSha256`, env chưa đặt hoặc rỗng;
   - file model/labels không tồn tại, checksum file model không khớp `modelChecksumSha256`,
     hoặc labels JSON sai schema / ít hơn 2 lớp / trùng `profileId`;
   - `preprocessVersion` khác `onnx-vision.v1`, `outputType` ngoài `probabilities|logits`;
   - model không load được, input không phải `[1,3,inputSize,inputSize]`, hoặc output không
     phải shape tĩnh `[1,C]` / classes mismatch `labels.json`. `ProviderRegistry.onModuleInit`
     await bước load và fail bootstrap.
5. `AI_PROVIDER=local` giữ nguyên làm dev stub (`providerAvailable=false`, không bịa candidate)
   và không bao giờ là fallback của `diagnosis.vision`.

## 4. Tắt / rollback về provider cloud

Không cần migration DB hay đổi schema/PWA (chỉ đổi `AI_ROUTING_JSON` và restart API):

- **Rollback nhanh:** đổi `routes["diagnosis.vision"]` về provider cloud hiện có
  (`primary: "cloud-vision"` hoặc provider `deepseek`/`openai-compatible`), bỏ `onnx-vision`
  khỏi route/fallback; restart API. Ca chẩn đoán tiếp theo đi cloud; ca cũ giữ `modelVersion` đã lưu.
- **Tắt hẳn ONNX:** xoá provider `onnx-vision` khỏi `AI_ROUTING_JSON` (và bỏ env ONNX nếu muốn);
  route `diagnosis.vision` trỏ cloud hoặc `AI_PROVIDER=local` ở dev. Restart API.
- **Sự cố runtime ONNX khi còn fallback cloud:** lỗi inference/timeout được router retry theo
  `limits.maxRetries`/`timeoutMs` và fallback cloud; circuit breaker mở sau 3 lỗi liên tiếp
  provider ONNX (cooldown 30s) nên các request sau đi cloud mà không gọi ONNX. Không có fallback
  → `DiagnosisCase` `FAILED`/`AI_PROVIDER_FAILED` (hoặc `VISION_PROVIDER_UNAVAILABLE` khi runtime
  báo unavailable), không tạo candidate giả. Hàng đợi ONNX đầy (`maxQueueSize`) trả lỗi inference
  ngay, đi cùng đường retry/fallback/circuit breaker này.

## 5. Quan sát & riêng tư

- Log adapter chỉ metadata: `event=onnx_vision.analyze`, `providerId`, `modelVersion`,
  `promptVersion`, `imageCount`, `totalBytes`, `latencyMs`, `outcome`, `retakeReason?`,
  `errorCode?`. Không log raw ảnh/base64/EXIF, không log profileId/nhãn nhạy cảm.
- `AiCallLog` giữ nguyên (provider/model/promptVersion/latency/status/errorCode); không lưu ảnh.
- Ảnh được resize/strip EXIF trong bộ nhớ trước inference; không ghi file tạm; TTL/xoá ảnh vẫn
  do `MediaAssets` quản lý theo env hiện có.

## 6. Kiểm tra trước khi bật production (sau khi T1/T5 hoàn tất)

1. Pilot đã có model card/checksum/report (`docs/vision-model-card.md`, `docs/vision-eval-report.md`)
   với threshold đề xuất `high=0.8, medium=0.6`. Trước khi bật production phải thay artifact pilot bằng
   model được duyệt từ bộ ảnh Bắc Bộ có `EXPERT_CONFIRMED`, cập nhật `modelChecksumSha256`/`model`
   version/`labels.json`, rà soát license và chạy lại eval trên test độc lập do chuyên gia chốt.
2. Chạy bộ test xác định của repo:
   ```sh
   pnpm --dir packages/server run typecheck
   pnpm --dir packages/server run lint
   pnpm --dir packages/server exec vitest run src/modules/ai-gateway src/modules/diagnosis src/eval
   pnpm test:eval
   ```
3. Chạy eval vision qua route `diagnosis.vision` bằng CLI:
   `pnpm --dir packages/server run vision:eval -- --manifest prisma/seed-data/north-vietnam/vision/pilot/manifest.jsonl --image-root /tmp/nomogreen-vision-pilot --split test --model models/onnx-vision/model.onnx --labels models/onnx-vision/labels.json --catalog models/onnx-vision/catalog.json --checksum 3ea4a5badecb3120e6f944758f238e135e5c27cd812b34338ea38c48db60c919 --model-version rice-mobilenetv2-pilot-v1 --high 0.8 --medium 0.6 --output /tmp/vision-pilot-test-report.json`.
   Pilot đã ghi top-1/top-3, abstention, false-safe, latency CPU p50/p95, RSS/model size và so sánh
   cloud trong `docs/vision-eval-report.md`. Chỉ bật production khi có báo cáo lặp lại trên bộ ảnh
   Bắc Bộ `EXPERT_CONFIRMED` (gồm mờ/thiếu sáng/nhiều bệnh) và decision log đạt ngưỡng sản phẩm.
