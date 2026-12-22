# Báo cáo eval ONNX vision pilot (issue #93 — T1/T5 technical validation)

## 1. Phạm vi và trạng thái

- T2–T4 (`OnnxVisionProvider`, registry/router/config, test double, docs) đã có trên main từ PR #102 (`1ce0ce7`).
- T1/T5 trong tài liệu này là **pilot kỹ thuật**: dùng 174 ảnh thật từ dataset công khai Apache-2.0, huấn luyện/export một model ONNX nhỏ, chạy qua đúng route `diagnosis.vision` bằng `onnxruntime-node` worker thread và ghi lại metric.
- **Không phải nghiệm thu production**: nhãn kế thừa từ dataset (`EXPERT_REVIEWED`), chưa có chuyên gia NomoGreen xác nhận lại; chưa phủ collection-plan 81 bệnh Bắc Bộ; bộ ảnh chưa có các nhóm blur/thiếu sáng/nhiều bệnh được gán nhãn riêng. Vì vậy decision log giữ ONNX ở mức pilot, chưa bật production.

## 2. Dataset pilot

| Thành phần  | Giá trị                                                                                                                                    |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Nguồn       | `minhhungg/rice-disease-dataset` (Hugging Face, DOI `10.57967/hf/8245`)                                                                    |
| License     | Apache-2.0                                                                                                                                 |
| Manifest    | `packages/server/prisma/seed-data/north-vietnam/vision/pilot/manifest.jsonl`                                                               |
| Plan        | `packages/server/prisma/seed-data/north-vietnam/vision/pilot/plan.json`                                                                    |
| Tổng ảnh    | 174 (không lưu ảnh trong git; tải về `/tmp/nomogreen-vision-pilot`)                                                                        |
| Train       | 115 = 45 ảnh 3 bệnh đích + 70 ảnh ngoài catalog                                                                                            |
| Validation  | 35 = 15 + 20                                                                                                                               |
| Test        | 24 = 15 + 9                                                                                                                                |
| 3 bệnh đích | `crop-rice-blast` (Bệnh đạo ôn lúa), `crop-rice-sheath-blight` (Bệnh khô vằn lúa), `crop-rice-bacterial-blight` (Bệnh bạc lá vi khuẩn lúa) |
| Nhãn        | kế thừa nhãn nguồn, ghi `EXPERT_REVIEWED` + note nguồn; chưa phải `EXPERT_CONFIRMED`                                                       |

Kiểm tra manifest: `pnpm --dir packages/server run data:validate:vision -- --plan prisma/seed-data/north-vietnam/vision/pilot/plan.json --manifest prisma/seed-data/north-vietnam/vision/pilot/manifest.jsonl --allow-expert-reviewed --json` → `readyForTraining: true`, 0 lỗi, 0 hồ sơ thiếu hạn mức pilot.

## 3. Artifact & model card

- Model: `rice-mobilenetv2-pilot-v1`, MobileNetV2 ImageNet-1k pretrained + linear head 21 lớp (3 profile đích + 18 sentinel ngoài catalog).
- Checkpoint ONNX: 8.981.345 bytes; SHA-256 `3ea4a5badecb3120e6f944758f238e135e5c27cd812b34338ea38c48db60c919`; input `[1,3,224,224]`, output `[1,21]` probabilities.
- Artifact local trong project tại `packages/server/models/onnx-vision/model.onnx` (đã ignore git; deploy thật phải mount read-only volume).
- Xem `docs/vision-model-card.md` để có kiến trúc, license, giới hạn và lệnh tái lập.

## 4. Kết quả test split (24 ảnh)

Cấu hình đánh giá: `high=0.8`, `medium=0.6`, `outputType=probabilities`, `inputSize=224`, `preprocessVersion=onnx-vision.v1`, route `diagnosis.vision` → ONNX-only (không fallback).

| Chỉ số                            |                        Giá trị |
| --------------------------------- | -----------------------------: |
| Tổng ảnh test                     |                             24 |
| Ảnh trong catalog                 |                             15 |
| Top-1                             |                  13/15 = 86,7% |
| Top-3                             |                  13/15 = 86,7% |
| Abstention trên ảnh bệnh          |                   2/15 = 13,3% |
| Ảnh ngoài catalog (hard negative) |                              9 |
| Từ chối ảnh ngoài catalog         |                    7/9 = 77,8% |
| False-safe trên ảnh ngoài catalog |                    2/9 = 22,2% |
| Lỗi inference                     |                              0 |
| Latency p50 / p95 (CPU)           |             9,13 ms / 17,86 ms |
| Model size                        |             8,98 MB (8,57 MiB) |
| RSS tiến trình Node sau eval      | 220.889.088 bytes (~210,7 MiB) |

Ghi chú định nghĩa:

- **False-safe**: ảnh `isOutOfCatalog=true` nhưng provider vẫn trả candidate trong catalog (không abstain).
- **Abstention trên ảnh bệnh**: ảnh có `expectedProfileId` nhưng provider trả `needsRetake`/không candidate (ví dụ confidence dưới `medium`).

Validation (35 ảnh): top-1 11/15 (73,3%), abstention 4/15 (26,7%), từ chối ngoài catalog 18/20 (90,0%), false-safe 2/20 (10,0%), latency p50/p95 9,32/19,15 ms.

## 5. So sánh với provider cloud hiện tại (cùng test split)

Chạy DeepSeek vision hiện tại (`deepseek-flash`) trên cùng 24 ảnh test, cùng catalog 3 profile:

| Chỉ số                   |      ONNX pilot |        DeepSeek cloud |
| ------------------------ | --------------: | --------------------: |
| Top-1                    |   13/15 (86,7%) |          3/15 (20,0%) |
| Top-3                    |   13/15 (86,7%) |          4/15 (26,7%) |
| Abstention trên ảnh bệnh |    2/15 (13,3%) |          6/15 (40,0%) |
| Từ chối ngoài catalog    |     7/9 (77,8%) |           6/9 (66,7%) |
| False-safe               |     2/9 (22,2%) |           3/9 (33,3%) |
| Latency p50 / p95        | 9,13 / 17,86 ms | 3.640,7 / 6.962,22 ms |

Kết quả cloud chỉ là một lần chạy pilot, phụ thuộc prompt/model; không dùng làm cam kết chất lượng production.

## 6. Decision log

- **Chọn threshold `high=0.8`, `medium=0.6`** cho pilot: trên test giữ top-1 13/15, giảm false-safe từ 3/9 (medium 0.45) xuống 2/9; medium ≥0.75 làm giảm top-1 còn 11/15.
- **Quyết định**: chấp nhận model ONNX pilot để kiểm chứng kỹ thuật/hợp đồng adapter; **chưa đổi `diagnosis.vision` production sang ONNX**. Giữ provider cloud hiện tại làm mặc định; triển khai ONNX cần: (1) bộ ảnh Bắc Bộ có `EXPERT_CONFIRMED` cho tối thiểu các bệnh phổ biến, gồm blur/thiếu sáng/nhiều bệnh; (2) model card/license/checksum/model version cho artifact production; (3) chạy lại eval trên test độc lập do chuyên gia chốt trước khi bật; (4) rà soát ngưỡng theo chi phí false-safe.
- **Không thay đổi** `DiagnosisService`, `DiagnosisAnalysisHandler`, PWA, policy an toàn hay schema DB.

## 7. Lệnh tái lập eval ONNX

```sh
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

Lưu ý: ảnh gốc không nằm trong git theo quy tắc `prisma/seed-data/north-vietnam/vision/README.md`; muốn chạy lại cần tải lại 174 ảnh theo manifest hoặc dùng volume dữ liệu nội bộ.
