# Runbook vận hành ONNX vision self-host (issue #93)

Áp dụng cho adapter `OnnxVisionProvider` (`kind: "onnx"`) sau `VisionAnalyzerPort`, route `diagnosis.vision`.
Phạm vi PR: T2–T4 (adapter/config/registry/test) + tài liệu. **T1 và T5 chưa có**:
repo chưa có dataset ảnh thật 50–200 ảnh gắn nhãn chuyên gia, chưa có model artifact
ONNX/`labels.json`/checksum/license/model card, chưa có eval ảnh thật hay benchmark CPU.
Không có số liệu accuracy/latency nào trong tài liệu này; mọi chỗ `<...>` là placeholder chờ T1/T5.

## 1. Trạng thái & blocker (T1/T5)

- **T1 (chưa xong):** dataset ảnh 50–200 ảnh (gồm mờ/thiếu sáng/nhiều bệnh) gắn nhãn
  `PestDiseaseProfile` `APPROVED`, split train/validation/test, quy trình train/export ONNX,
  model card/license/checksum. Repo chỉ có kế hoạch/schema tại
  `packages/server/prisma/seed-data/north-vietnam/vision/` — không có ảnh hay model artifact.
- **T5 (chưa xong):** eval ảnh thật qua route `diagnosis.vision`, báo cáo top-1/top-3,
  abstention, false-safe, latency CPU p50/p95, RAM/model size; so sánh cloud; decision log
  threshold/calibration; chạy lại `pnpm test:eval` + vision eval trước khi bật production.
- Artifact thật **không** commit vào git; đặt ở volume read-only khi deploy
  (ví dụ `/models/onnx-vision/`, xem mục 2). Không bật ONNX production khi T1/T5 còn thiếu.

## 2. Hợp đồng artifact & labels (placeholder T1)

| Thành phần         | Placeholder / yêu cầu                                                                                                        |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| Model path         | `/models/onnx-vision/<model-file>.onnx` (volume read-only, không nằm trong git)                                              |
| Model version      | `model: "onnx-effnet-v1"` trong `AI_ROUTING_JSON` (đổi khi artifact đổi; ghi vào `DiagnosisCase.modelVersion`)               |
| Checksum           | `modelChecksumSha256` (64 hex thường) — bắt buộc trong config, verify với file model trước load; giá trị thật `<PENDING_T1>` |
| License/model card | `<PENDING_T1>` — ví dụ EfficientNet classifier; chỉ dùng YOLO nếu bbox + license rõ (Ultralytics AGPL/commercial)            |
| Labels path        | `/models/onnx-vision/labels.json` (cùng thư mục volume)                                                                      |
| Input ONNX         | 1 tensor float32 NCHW `[1, 3, inputSize, inputSize]`, RGB đã ImageNet-normalize theo `preprocessVersion`                     |
| Output ONNX        | 1 tensor tĩnh `[1, C]` đúng thứ tự `labels.json`; `C` phải khớp số label; chọn `outputType` rõ ràng                          |
| `labels.json`      | JSON array ≥2 lớp, `profileId` không trùng, theo index output; shape tĩnh `C` phải khớp; sai → fail-fast config              |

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
         "model": "onnx-effnet-v1",
         "capabilities": ["vision.analyze"],
         "thresholds": { "high": 0.75, "medium": 0.45 },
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

1. Cập nhật placeholder: giá trị `modelChecksumSha256` thật của artifact T1 (code đã verify bắt buộc),
   license, model card, `model` version, `outputType`, `labels.json` thật; ghi decision log
   threshold/calibration. Chưa có artifact/checksum thật từ T1 thì chưa bật ONNX.
2. Chạy bộ test xác định của repo:
   ```sh
   pnpm --dir packages/server run typecheck
   pnpm --dir packages/server run lint
   pnpm --dir packages/server exec vitest run src/modules/ai-gateway src/modules/diagnosis src/eval
   pnpm test:eval
   ```
3. Chạy golden eval vision thật (50–200 ảnh có nhãn chuyên gia, gồm mờ/thiếu sáng/nhiều bệnh)
   qua route `diagnosis.vision`: báo cáo top-1/top-3, abstention rate, false-safe rate,
   latency CPU p50/p95, RAM/model size; so sánh với provider cloud trên cùng bộ; chỉ bật production
   khi có decision log đạt ngưỡng sản phẩm. Không đưa số liệu vào tài liệu nếu chưa có báo cáo lặp lại.
