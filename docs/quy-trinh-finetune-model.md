# Quy trình fine-tune model nhận diện bệnh cây trồng (NomoGreen)

> Trạng thái 2026-12-22: **chưa thay model production**. `diagnosis.vision` vẫn dùng ONNX
> pilot `rice-mobilenetv2-pilot-v1` (3 bệnh lúa) + fallback DeepSeek khi ONNX abstain.
> Tài liệu này là quy trình chuẩn bị dataset, fine-tune, đánh giá và thay model theo từng bước;
> crop router đã có trong backend để chọn loài theo ngữ cảnh/vision mà không bắt người dùng
> chọn thủ công 25 loài.

## 1. Mục tiêu và nguyên tắc

1. **Model ảnh chỉ nhận diện bệnh/sâu**, không sinh phác đồ, liều lượng hay tên thuốc. Phác đồ
   lấy từ `PestDiseaseProfile`/`KnowledgeItem` đã duyệt và phải qua `SafetyDecision`.
2. **Không train một model 75 lớp cho cả cây trồng + vật nuôi + thủy sản.** Ưu tiên model theo
   domain/cây (ví dụ: lúa, ngô, khoai tây, cà chua, rau họ cải) với lớp `healthy`/ảnh khó và
   danh mục `PestDiseaseProfile` rõ ràng.
3. **Crop router là tầng riêng:** thứ tự ưu tiên hiện tại là `REQUEST` (loài gửi kèm) → `UNIT`
   (đơn vị sản xuất) → `CONVERSATION` (ngữ cảnh hội thoại) → `HOUSEHOLD` (hộ chỉ có một loài
   active duy nhất) → `UNRESOLVED`. Khi `UNRESOLVED`, model hiện tại chạy trên toàn bộ catalog
   domain; handler suy ra `speciesId` từ `PestDiseaseProfile.speciesIds` của candidate thắng và
   lưu vào `subjectRef.cropRouting.inferredSpeciesId` (không đổi schema DB).
4. **Mỗi model mới phải thay thế được qua env/config**, không sửa code model adapter nếu giữ
   đúng hợp đồng ONNX classifier hiện tại; có thể rollback ngay về model cũ/cloud.
5. **Không dùng accuracy tổng để nghiệm thu**; phải xem recall từng bệnh, nhầm lẫn giữa bệnh
   tương tự, false-safe và kết quả trên ảnh thực địa Bắc Bộ do chuyên gia xác nhận.

## 2. Hợp đồng ONNX classifier hiện tại

`OnnxVisionProvider` (`kind: "onnx"`) nhận một ảnh, không nhận box:

| Thành phần    | Yêu cầu                                                                                                                                                                                                               |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Input         | 1 tensor `float32` NCHW `[1, 3, inputSize, inputSize]`, mặc định `inputSize=224`; ảnh đã resize theo `onnx-vision.v1` và ImageNet-normalize                                                                           |
| Output        | 1 tensor tĩnh `[1, C]` đúng thứ tự `labels.json`; `C = số label`                                                                                                                                                      |
| `outputType`  | `probabilities` (mặc định, tổng ≈ 1, mọi giá trị trong `[0,1]`) hoặc `logits`                                                                                                                                         |
| `labels.json` | JSON array ≥ 2 phần tử, dạng `{"profileId":"...", "observedSymptoms":["..."]?}`; `profileId` không trùng, là `id` của `PestDiseaseProfile` `APPROVED` (có thể có sentinel `OUT_OF_CATALOG_*` để model có lớp từ chối) |
| `catalog`     | Handler truyền các `PestDiseaseProfile` `APPROVED` thuộc domain/loài; candidate có `profileId` ngoài catalog bị bỏ                                                                                                    |
| Checksum      | `modelChecksumSha256` 64 hex thường trong `AI_ROUTING_JSON`, verify trước khi load                                                                                                                                    |
| Threshold     | `high`/`medium` trong provider config (mặc định `0.75/0.45`; pilot đang dùng `0.8/0.6`)                                                                                                                               |

Ví dụ `labels.json`:

```json
[
  {
    "profileId": "<profile-id-benh-dao-on>",
    "observedSymptoms": ["vết bệnh hình thoi"]
  },
  {
    "profileId": "<profile-id-benh-kho-van>",
    "observedSymptoms": ["vết loang xám"]
  },
  { "profileId": "OUT_OF_CATALOG_0" }
]
```

Lưu ý: `OUT_OF_CATALOG_*` giúp model có lớp “không thuộc danh mục”; provider sẽ bỏ các label
này khi map candidate. Không đặt `profileId` giả trùng với profile `APPROVED`.

## 3. Chuẩn bị dữ liệu

### 3.1 Danh mục lớp

- Chọn cây/domain và danh sách `PestDiseaseProfile` `APPROVED`, ghi rõ `speciesIds`, tên bệnh,
  triệu chứng, mùa/vùng.
- Tạo class `healthy`/cây khỏe và các **lớp dễ nhầm**: thiếu dinh dưỡng, cháy nắng, tổn thương
  do thuốc, côn trùng gây hại, bệnh tương tự trên cùng cây.
- Có nhóm ảnh **ngoài catalog** (bệnh khác, cây khác, ảnh không rõ) gắn sentinel hoặc tách khỏi
  catalog để kiểm tra abstention; không gán nhãn bệnh khi chuyên gia chưa xác nhận.
- Với mỗi ảnh, lưu nguồn, license, người gắn nhãn, trạng thái nhãn (`EXPERT_REVIEWED` /
  `EXPERT_CONFIRMED`), điều kiện chụp nếu có.

### 3.2 Cấu trúc thư mục (classification)

```text
datasets/<crop>-<version>/
├── images/
│   ├── train/<profileId>/*.jpg
│   ├── val/<profileId>/*.jpg
│   └── test/<profileId>/*.jpg
├── manifest.jsonl
└── labels.json        # copy theo contract ONNX sau khi chốt class
```

`manifest.jsonl` tối thiểu nên có:

```json
{
  "imageId": "...",
  "path": "images/train/<profileId>/001.jpg",
  "sha256": "...",
  "profileId": "...",
  "speciesId": "CROP_RICE",
  "split": "train",
  "source": "...",
  "license": "...",
  "labelStatus": "EXPERT_CONFIRMED"
}
```

Quy tắc bắt buộc:

1. **Chia train/val/test theo cây, ruộng, hộ hoặc phiên chụp**, không chia ngẫu nhiên các ảnh
   của cùng một lá/cây sang nhiều split.
2. Ảnh thực địa là chính; ảnh lab/PlantVillage chỉ bổ sung, không dùng để kết luận chất lượng
   thực địa.
3. Không để ảnh trùng lặp hoặc gần trùng (cùng nguồn crop) ở cả train và test.
4. Tối thiểu theo collection plan hiện có (`packages/server/prisma/seed-data/north-vietnam/vision/collection-plan.json`):
   15 train + 5 val + 5 test + 3 ảnh khó cho mỗi hồ sơ; production cần nhiều hơn và có xác nhận
   chuyên gia. Đây là ngưỡng tối thiểu để thử nghiệm, không phải cam kết độ chính xác.
5. Cân bằng lớp bằng cách thu thập thêm ảnh, không chỉ tăng loss weights; lớp thiểu số phải có
   đủ ảnh trong cả 3 split.
6. Kiểm tra license ảnh/dataset và quyền riêng tư trước khi đưa ảnh ruộng/hộ dân lên cloud; dùng
   dữ liệu đã ẩn danh hoặc lưu local.

## 4. Fine-tune classifier cho hợp đồng ONNX hiện tại

Đây là hướng khuyến nghị cho MVP vì không cần đổi adapter/DB và nhẹ hơn detection.

1. Tạo môi trường Python riêng (không cài vào project Node):
   ```sh
   python3.11 -m venv .venv-vision
   . .venv-vision/bin/activate
   pip install --upgrade pip
   pip install torch torchvision timm onnx onnxruntime pillow numpy scikit-learn
   ```
   Nên dùng `torch`/`onnxruntime` CPU cho export; train có thể dùng GPU nếu có. Ghi lại version
   để tái lập.
2. Chọn backbone pretrained có license hợp lệ:
   - MobileNetV2/V3 (nhẹ, ưu tiên CPU), ConvNeXt/EfficientNet (mạnh hơn, nặng hơn).
   - Có thể khởi tạo từ checkpoint công khai như IXR/PlantVillage nếu license cho phép (ghi
     attribution/CC-BY/CC-BY-SA), nhưng vẫn phải fine-tune lại trên ảnh Bắc Bộ.
3. Thay classification head bằng `nn.Linear(feature_dim, C)`; giữ preprocessing đúng
   `onnx-vision.v1` (RGB, resize cover `inputSize`, ImageNet mean/std). Không tự ý đổi
   normalization giữa train và provider.
4. Huấn luyện 2 giai đoạn:
   - Giai đoạn 1: freeze backbone, chỉ train head vài epoch để head ổn định.
   - Giai đoạn 2: unfreeze phần cuối/last block, fine-tune learning rate nhỏ, early stopping
     theo macro recall/val loss; dùng class weights nếu mất cân bằng.
   - Augmentation phù hợp ảnh bệnh: lật ngang, crop nhẹ, thay đổi sáng/tương phản nhẹ; không
     dùng Augment quá mạnh làm mất triệu chứng nhỏ. Không augment ảnh test.
5. Skeleton PyTorch (minh họa, cần điều chỉnh theo class và dataset thực tế):
   ```python
   import torch
   import torch.nn as nn
   from torchvision import datasets, models, transforms
   from torch.utils.data import DataLoader

   IMG = 224
   transform_train = transforms.Compose([
       transforms.Resize((IMG, IMG)),
       transforms.RandomHorizontalFlip(),
       transforms.RandomRotation(10),
       transforms.ColorJitter(brightness=0.15, contrast=0.15),
       transforms.ToTensor(),
       transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
   ])
   transform_eval = transforms.Compose([
       transforms.Resize((IMG, IMG)),
       transforms.ToTensor(),
       transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
   ])
   train_ds = datasets.ImageFolder("datasets/rice-v1/images/train", transform_train)
   val_ds = datasets.ImageFolder("datasets/rice-v1/images/val", transform_eval)
   model = models.mobilenet_v2(weights=models.MobileNet_V2_Weights.DEFAULT)
   model.classifier[1] = nn.Linear(model.last_channel, len(train_ds.classes))
   # ... train loop, optimizer AdamW, CrossEntropyLoss(weight=...), early stopping ...
   torch.save(model.state_dict(), "best.pt")
   ```
6. Xuất ONNX tĩnh:
   ```python
   import torch
   model.load_state_dict(torch.load("best.pt", map_location="cpu"))
   model.eval()
   dummy = torch.randn(1, 3, IMG, IMG)
   torch.onnx.export(
       model,
       dummy,
       "model.onnx",
       opset_version=17,
       input_names=["pixel_values"],
       output_names=["probabilities"],
       dynamic_axes=None,
   )
   ```
   Nếu model xuất logits thay vì softmax, đặt `outputType: "logits"` trong provider; nếu xuất
   probabilities, kiểm tra tổng từng ảnh trong `[0.95, 1.05]`. Giữ input/output shape tĩnh đúng
   `[1, 3, 224, 224]` và `[1, C]`, nếu không `ProviderRegistry` sẽ fail-fast.
7. Tạo `labels.json` đúng thứ tự class output; lưu bản map tên class → `profileId` và ghi lại
   lý do chọn sentinel. Tính checksum:
   ```sh
   sha256sum model.onnx
   ```
8. Chạy eval ngay ngoài server (trước khi bật route):
   ```sh
   pnpm --dir packages/server run vision:eval -- \
     --manifest /path/manifest.jsonl \
     --image-root /path/images \
     --split test \
     --model /path/model.onnx \
     --labels /path/labels.json \
     --catalog /path/catalog.json \
     --checksum <sha256> \
     --model-version <model-version> \
     --high 0.8 --medium 0.6 \
     --output /tmp/vision-report.json
   ```
   `catalog.json` cần chứa các profile `APPROVED` tương ứng (xem script eval để đúng schema).

## 5. Phương án YOLOv13 detection (tuỳ chọn, không cắm thẳng vào classifier hiện tại)

Chỉ dùng khi cần **khoanh vùng nhiều đối tượng** (ve Varroa, sâu non, tổn thương trên gia cầm,
đếm tổn thương). Không dùng thay classifier lá đơn.

- Repo: `iMoonLab/yolov13` (AGPL-3.0, Python 3.11/torch 2.2.2 theo README); cần dataset box
  YOLO (`labels/*.txt` dạng `class x_center y_center w h` normalized).
- Train từ `yolov13n.pt`/`yolov13s.pt` rồi export ONNX (`model.export(format="onnx", imgsz=640,
opset=17, simplify=True)`). Cần thêm adapter detection trong backend vì output là boxes +
  class + score, không phải `[1,C]`; chưa thuộc phạm vi adapter hiện tại.
- License AGPL-3.0 của Ultralytics/iMoonLab: nếu sản phẩm đóng mã nguồn, phải có Enterprise
  license hoặc tuân thủ AGPL. Kiểm tra kỹ trước khi phát hành.
- Tham khảo quy trình dữ liệu/đánh giá của Ultralytics; không upload ảnh nông dân lên Platform
  công khai (dataset Free/Pro mặc định Public) nếu chưa có quyền riêng tư.

## 6. Đánh giá và cổng chuyển model

Bắt buộc đo trên test độc lập (không dùng để chọn hyperparameter):

- Top-1/top-3, macro recall/F1 từng lớp, confusion matrix các cặp bệnh dễ nhầm.
- Abstention rate trên ảnh khó/ngoài catalog và **false-safe rate** (tỷ lệ trả bệnh khi thực tế
  ngoài catalog/không đủ tin cậy).
- Kiểm tra ảnh thực địa Bắc Bộ do chuyên gia `EXPERT_CONFIRMED`; gồm mờ, thiếu sáng, nhiều bệnh,
  lá khỏe, các bệnh tương tự.
- Latency p50/p95, RAM RSS, kích thước ONNX, checksum; đánh giá trên CPU server thật.
- Với từng lớp bệnh, kiểm tra ngược `PestDiseaseProfile.ipmSteps` và `SafetyDecision`: model chỉ
  trả candidate; không kê liều thuốc ngoài dữ liệu đã duyệt.

Cổng chấp nhận trước khi thay `diagnosis.vision`:

1. Có model card (nguồn data, license, version, checksum, người duyệt).
2. Có eval report đạt ngưỡng sản phẩm (không chỉ dựa vào top-1; false-safe phải được chấp nhận bởi
   người phụ trách an toàn nông nghiệp).
3. Có test ảnh thực địa độc lập; không rò rỉ ảnh train/test.
4. Có kế hoạch rollback (giữ provider cũ/cloud trong `AI_ROUTING_JSON`).
5. Tài liệu vận hành/runbook cập nhật; chạy lại test `ai-gateway`, `diagnosis`, `eval`.

## 7. Kích hoạt và rollback

Sau khi eval đạt:

1. Đặt artifact ngoài git (volume read-only hoặc thư mục local đã ignore):
   `ONNX_MODEL_PATH`, `ONNX_LABELS_PATH`.
2. Cập nhật provider `onnx-vision` trong `AI_ROUTING_JSON`: `model`, `modelChecksumSha256`,
   `thresholds` (`high`/`medium`), `outputType`, `inputSize`.
3. Giữ route `diagnosis.vision` primary `onnx-vision`, fallback cloud nếu muốn; restart API; kiểm
   tra health + một ca chẩn đoán thật + `AiCallLog`.
4. Quan sát `cropRouting.source`/`inferredSpeciesId`, tỷ lệ `NEEDS_RETAKE`, lỗi provider và phản
   hồi người dùng trước khi mở rộng sang cây khác.
5. Rollback: đổi `diagnosis.vision` về provider cũ/cloud hoặc bỏ `onnx-vision`, restart; ca cũ
   giữ `modelVersion`/`cropRouting` đã lưu.

## 8. Lộ trình thực dụng

1. **Hiện tại:** giữ nguyên model ONNX pilot + DeepSeek fallback; dùng crop router
   context-first như đã triển khai. Không chờ train xong mới có sản phẩm dùng được.
2. **Đợt 1:** thu thập bộ ảnh một cây ưu tiên (lúa hoặc cà chua/rau cải) theo collection plan;
   fine-tune classifier, chạy `vision:eval`, so sánh với model hiện tại.
3. **Đợt 2:** thêm 1–2 cây tiếp theo, mỗi cây một model hoặc head riêng; dùng lazy-load theo cây;
   giữ fallback DeepSeek cho cây chưa có model.
4. **Đợt 3:** nếu cần detection (Varroa/sâu/tổn thương), tạo dataset box và adapter detection riêng;
   không trộn vào classifier.
5. **Chỉ cân nhắc model dùng chung backbone + nhiều head** khi đã có đủ dữ liệu từng lớp và
   eval cho thấy không làm giảm recall các bệnh hiếm.
