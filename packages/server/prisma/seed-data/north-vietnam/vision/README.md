# Bộ ảnh tham chiếu & kiểm thử vision — Bắc Bộ

> **Pilot kỹ thuật #93:** manifest/plan của đợt pilot 174 ảnh công khai (Apache-2.0) nằm ở `pilot/`; xem `docs/vision-eval-report.md` và `docs/vision-model-card.md`. Đây là pilot, chưa thay thế bộ ảnh Bắc Bộ có `EXPERT_CONFIRMED`.

Thư mục này chứa **kế hoạch và schema** cho lớp ảnh. Repo chưa có ảnh thật vì không thể
tự tạo hoặc tải ảnh bệnh thiếu giấy phép; mọi ảnh đưa vào phải có nguồn và quyền sử dụng rõ ràng.

## 1. Hạn mức bắt buộc cho mỗi hồ sơ bệnh

Theo `collection-plan.json` (81 hồ sơ: 75 hồ sơ mới + 6 hồ sơ seed hiện có, gồm cả bệnh thán thư):

| Tập                    | Tối thiểu mỗi bệnh | Yêu cầu                                                        |
| ---------------------- | -----------------: | -------------------------------------------------------------- |
| Train                  |             15 ảnh | Tối thiểu 3 góc/kiểu chụp, 2 giai đoạn bệnh (sớm/tiến triển)   |
| Validation             |              5 ảnh | Không trùng ảnh/cùng phiên chụp với train                      |
| Test (golden)          |              5 ảnh | Chốt trước khi đánh giá, không dùng để chỉnh prompt            |
| Ảnh khó/ngoài danh mục |              3 ảnh | Bệnh dễ nhầm hoặc bệnh ngoài catalog; dùng đo khả năng từ chối |

Tổng tối thiểu cho 81 hồ sơ: **1.215 ảnh train + 405 validation + 405 test + 243 ảnh khó**
(khoảng 2.270 ảnh). Nên làm cuộn theo đợt: 10–15 bệnh ưu tiên trước (lúa, ngô, cà chua,
dưa leo, ớt, cải ngọt, khoai tây, lợn, gà, vịt, cá chép/trắm, rô phi, tôm sú/thẻ…).

## 2. Quy trình thu thập và gán nhãn

1. **Nguồn ảnh:** ưu tiên ảnh thực địa có sự đồng ý của hộ dân (ghi `consent`), ảnh do
   chuyên gia/cán bộ khuyến nông cung cấp, hoặc bộ dữ liệu mở có giấy phép cho phép dùng
   (ghi `license` + `sourceUrl`). Không dùng ảnh từ kết quả tìm kiếm không rõ bản quyền.
2. **Chụp đúng đối tượng:** ít nhất 3 view (toàn lá/cây + cận triệu chứng + mặt sau hoặc
   bộ phận bệnh đặc trưng); 2 giai đoạn (sớm/điển hình/nặng); ghi `stage`.
3. **Nhãn:** chuyên gia nông nghiệp/thú y/thủy sản xác nhận `labelStatus =
EXPERT_CONFIRMED` kèm `expertId` và `expertConfirmedAt`; ảnh chưa chắc để
   `EXPERT_REVIEWED`/`UNKNOWN`, không đưa vào test.
4. **Chống rò rỉ:** mỗi phiên chụp/hộ có `sessionId`; toàn bộ ảnh cùng `sessionId` phải nằm
   trong cùng một split. Không để ảnh liên tiếp của cùng một lá vào cả train và test.
5. **Ảnh khó/ngoài danh mục:** thêm ảnh bệnh khác cùng triệu chứng gần giống, ảnh mờ,
   ảnh thiếu sáng, ảnh ngoài catalog; gắn `isOutOfCatalog=true` để đo hành vi từ chối.
6. **Chất lượng:** loại ảnh che khuất hoàn toàn, ảnh copy, ảnh AI-generated, ảnh có PII
   khuôn mặt biển số chưa che; ghi `qualityFlags` nếu có.

Chạy kiểm tra hạn mức sau khi có manifest:

```sh
pnpm --dir packages/server data:validate:vision
```

Script kiểm tra schema, trùng `imageId`, rò rỉ `sessionId` giữa các split, nhãn
`EXPERT_CONFIRMED` và số lượng ảnh so với `collection-plan.json`; chỉ trả
`readyForTraining=true` khi mọi hồ sơ đạt hạn mức.

## 3. Manifest

Tạo `manifest.jsonl` (mỗi dòng là một record đúng `manifest.schema.json`):

```json
{
  "imageId": "img-0001",
  "imagePath": "images/crop-rice-blast/0001.jpg",
  "diseaseExternalId": "crop-rice-blast",
  "speciesId": "CROP_RICE",
  "domain": "CROP",
  "view": "can-la",
  "stage": "dien-hinh",
  "labelStatus": "EXPERT_CONFIRMED",
  "expertId": "chuyen-gia-01",
  "expertConfirmedAt": "2026-12-21",
  "split": "train",
  "license": "CC-BY-4.0 / có consent",
  "consent": "Đồng ý chụp ảnh và dùng cho nghiên cứu",
  "sessionId": "pilot-01",
  "farmerConsent": true,
  "qualityFlags": []
}
```

Ảnh đặt dưới `images/<diseaseExternalId>/...`; không commit ảnh có PII hoặc ảnh chưa có license.

## 4. Ngưỡng chấp nhận trước khi train/đánh giá

- Mọi hồ sơ trong đợt có tối thiểu 15 train / 5 val / 5 test / 3 ảnh khó, đúng schema.
- Không trùng `sessionId` giữa các split; kiểm tra checksum/perceptual hash trùng ảnh.
- Chuyên gia xác nhận nhãn các ảnh test; nhãn bệnh chính xác theo hồ sơ `diseaseExternalId`.
- Báo cáo kết quả: top-1, top-3, macro-F1, độ chính xác khi trả `NEEDS_RETAKE` cho ảnh
  ngoài danh mục, và tỷ lệ từ chối sai trên ảnh bệnh trong catalog.
- Không đưa số liệu accuracy vào tài liệu sản phẩm nếu chưa có manifest đầy đủ và báo cáo lặp lại.

## 5. Dữ liệu công khai có thể tham khảo

Danh sách nguồn đã kiểm tra license/DOI/quy mô và bản đồ khoảng trống nằm trong
[`image-sources.md`](image-sources.md). Tóm tắt nhanh: PlantVillage (CC BY-SA 3.0, 54.306 ảnh),
PlantDoc (CC BY 4.0, 2.598 ảnh), bộ lúa Việt Nam `minhhungg/rice-disease-dataset` (Apache-2.0,
37.978 ảnh), ShrimpDiseaseImageBD/TigerShrimpBD (CC BY 4.0), MatsyaDx-BD (CC BY 4.0),
FMD–LSD cattle (CC BY 4.0), Poultry PCR (CC BY 4.0). Các bộ này chỉ phủ khoảng 25–35% hồ sơ
Bắc Bộ; phần lớn rau màu, cây ăn quả, lợn/gia cầm bản địa và thủy sản nước ngọt/mặn còn thiếu.

Có thể dùng một phần bộ ảnh mở (ví dụ PlantVillage cho một số cây như cà chua, khoai tây,
ngô) để bổ sung pre-train/so sánh, nhưng phải kiểm tra giấy phép từng bộ, ghi rõ nguồn và
không dùng thay thế ảnh bệnh tại điều kiện khí hậu/giống Bắc Bộ. Không trộn ảnh trùng
giữa các nguồn mà chưa dedupe.
