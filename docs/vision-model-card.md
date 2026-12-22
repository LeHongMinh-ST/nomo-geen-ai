# Model card — ONNX vision pilot `rice-mobilenetv2-pilot-v1`

> **Trạng thái: PILOT / kiểm chứng kỹ thuật — chưa bật production.**  
> Model này được tạo để kiểm chứng end-to-end `VisionAnalyzerPort` + `kind: "onnx"` + route `diagnosis.vision` trên ảnh thật. Nhãn của bộ ảnh pilot kế thừa từ dataset công khai, **chưa có chuyên gia NomoGreen xác nhận lại** và mới phủ 3 bệnh lúa (không phủ 81 hồ sơ Bắc Bộ).

## 1. Định danh & artifact

| Trường                        | Giá trị                                                                                                                                                                                                                                                      |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Model version                 | `rice-mobilenetv2-pilot-v1`                                                                                                                                                                                                                                  |
| Kiến trúc                     | MobileNetV2 ImageNet-1k (pretrained) → pooled feature 1280 chiều → linear classifier 21 lớp → Softmax                                                                                                                                                        |
| Base model                    | `onnx-community/mobilenet_v2_1.0_224-ONNX`, base `google/mobilenet_v2_1.0_224` (Apache-2.0)                                                                                                                                                                  |
| Input                         | `input` / `pixel_values`: `float32 [1, 3, 224, 224]`, ImageNet normalize (`onnx-vision.v1`)                                                                                                                                                                  |
| Output                        | `probabilities`: `float32 [1, 21]`, `outputType: "probabilities"`                                                                                                                                                                                            |
| Kích thước model              | 8.981.345 bytes (~8.57 MiB)                                                                                                                                                                                                                                  |
| SHA-256 model                 | `3ea4a5badecb3120e6f944758f238e135e5c27cd812b34338ea38c48db60c919`                                                                                                                                                                                           |
| Artifact path (local project) | `packages/server/models/onnx-vision/model.onnx` — **không commit vào git** (đã ignore); deploy thật cần mount read-only volume (ví dụ `/models/onnx-vision/`) và cấu hình `AI_ROUTING_JSON`                                                                  |
| Labels                        | `packages/server/models/onnx-vision/labels.json` — 21 lớp: 3 `PestDiseaseProfile` APPROVED (`crop-rice-blast`, `crop-rice-sheath-blight`, `crop-rice-bacterial-blight`) + 18 lớp `OUT_OF_CATALOG_*` (bị `OnnxVisionProvider` loại vì không có trong catalog) |

## 2. Dữ liệu huấn luyện & đánh giá

- Nguồn: **Vietnamese Rice Disease & Crop Recommendation Dataset** — Hugging Face `minhhungg/rice-disease-dataset`, DOI `10.57967/hf/8245`, license **Apache-2.0**.
- Manifest: `packages/server/prisma/seed-data/north-vietnam/vision/pilot/manifest.jsonl` (174 ảnh thật, không commit ảnh gốc; ảnh tải về thư mục ngoài repo khi chạy).
- Phân chia: **train 115** (45 ảnh 3 bệnh đích + 70 ảnh ngoài catalog), **validation 35** (15 + 20), **test 24** (15 + 9).
- Nhãn: kế thừa nhãn nguồn (`labelStatus: EXPERT_REVIEWED` trong manifest); **chưa phải `EXPERT_CONFIRMED` của chuyên gia NomoGreen**.
- Huấn luyện lại ngoài repo: trích feature MobileNetV2 từ ảnh đã resize/normalize giống `onnx-vision.v1`, augmentation lật ngang/độ sáng/crop nhẹ trên train, huấn luyện linear softmax bằng NumPy, ghép layer phân loại vào graph ONNX. Không dùng ảnh test để chọn trọng số hay threshold.
- Giới hạn dữ liệu: 3 bệnh lúa, ảnh ngoài catalog lấy từ các lớp khác trong cùng dataset; **chưa có bộ blur/thiếu sáng/nhiều bệnh được chuyên gia gán nhãn riêng**; chưa đủ điều kiện thay thế collection plan 81 hồ sơ Bắc Bộ.

## 3. Kết quả pilot (test split 24 ảnh, threshold `high=0.8`, `medium=0.6`)

| Chỉ số                              |                     ONNX pilot | Cloud DeepSeek vision (cùng bộ test) |
| ----------------------------------- | -----------------------------: | -----------------------------------: |
| Ảnh trong catalog                   |                             15 |                                   15 |
| Top-1                               |                  13/15 (86,7%) |                         3/15 (20,0%) |
| Top-3                               |                  13/15 (86,7%) |                         4/15 (26,7%) |
| Abstention trên ảnh bệnh            |                   2/15 (13,3%) |                         6/15 (40,0%) |
| Ảnh ngoài catalog                   |                              9 |                                    9 |
| Từ chối ảnh ngoài catalog           |                    7/9 (77,8%) |                          6/9 (66,7%) |
| False-safe (trên ảnh ngoài catalog) |                    2/9 (22,2%) |                          3/9 (33,3%) |
| Latency p50 / p95                   |             9,13 ms / 17,86 ms |             3.640,7 ms / 6.962,22 ms |
| RSS tiến trình Node lúc eval        | 220.889.088 bytes (~210,7 MiB) |                                    — |
| Lỗi inference                       |                              0 |                                    0 |

Validation (35 ảnh): top-1 11/15 (73,3%), abstention 4/15 (26,7%), từ chối ngoài catalog 18/20 (90,0%), false-safe 2/20 (10,0%), latency p50/p95 9,32/19,15 ms.

## 4. Quyết định sử dụng & giới hạn an toàn

- **Đã xác minh**: ONNX runtime chạy thật qua worker thread, preprocess ImageNet, labels mapping catalog APPROVED, threshold/abstention, route `diagnosis.vision`; không log raw ảnh.
- **Chưa bật production**: false-safe 22,2% trên ảnh ngoài catalog và dataset chưa có xác nhận chuyên gia Bắc Bộ; model mới phủ 3 bệnh lúa, không phủ đủ danh mục `PestDiseaseProfile` APPROVED.
- **Không dùng** làm kết luận chắc chắn / kê liều; mọi kết quả vẫn qua `DiagnosisAnalysisHandler` + `ConfidencePolicy` + disclaimer.
- Rollback: giữ `diagnosis.vision` trỏ provider cloud hiện tại hoặc bỏ provider ONNX khỏi `AI_ROUTING_JSON` (xem `docs/runbook-onnx-vision.md`).

## 5. Tái lập kiểm thử

```sh
# 1. Kiểm tra manifest pilot (cần ảnh ngoài repo nếu muốn chạy inference)
pnpm --dir packages/server run data:validate:vision -- \
  --plan prisma/seed-data/north-vietnam/vision/pilot/plan.json \
  --manifest prisma/seed-data/north-vietnam/vision/pilot/manifest.jsonl \
  --allow-expert-reviewed --json

# 2. Chạy eval ONNX qua route diagnosis.vision (model/labels ở volume ngoài repo)
pnpm --dir packages/server run vision:eval -- \
  --manifest prisma/seed-data/north-vietnam/vision/pilot/manifest.jsonl \
  --image-root /tmp/nomogreen-vision-pilot --split test \
  --model models/onnx-vision/model.onnx \
  --labels models/onnx-vision/labels.json \
  --catalog models/onnx-vision/catalog.json \
  --checksum 3ea4a5badecb3120e6f944758f238e135e5c27cd812b34338ea38c48db60c919 \
  --model-version rice-mobilenetv2-pilot-v1 --high 0.8 --medium 0.6 \
  --output /tmp/vision-pilot-test-report.json
```

Chi tiết báo cáo: `docs/vision-eval-report.md`. Runbook vận hành: `docs/runbook-onnx-vision.md`.
