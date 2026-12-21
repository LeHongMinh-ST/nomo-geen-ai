# Nguồn ảnh mở có thể dùng cho bộ dữ liệu Bắc Bộ

Đã kiểm tra license/cấu trúc của các bộ ảnh công khai ngày 2026-12-21. **Có thể kiếm được
nguồn ảnh**, nhưng không có bộ nào phủ đủ 81 hồ sơ bệnh/sâu Bắc Bộ; phần lớn là ảnh quốc tế
(Ấn Độ, Bangladesh, châu Phi, Mỹ) và lệch điều kiện đồng ruộng/giống cây Việt Nam.

## 1. Bộ ảnh nên dùng ngay

| Bộ dữ liệu                                                                                                                        | License          | Quy mô / nhãn                                                                                                                                                            | Phủ tương ứng trong catalog Bắc Bộ                                                                                                                                                                                                                                              |
| --------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Vietnamese Rice Disease & Crop Recommendation Dataset** — Hugging Face `minhhungg/rice-disease-dataset`; DOI `10.57967/hf/8245` | **Apache-2.0**   | 37.978 ảnh, 21 lớp: 8 bệnh lúa (đạo ôn, khô vằn, đốm nâu, bạc lá, gạch nâu, cháy lá, lúa von, than vàng), 9 sâu hại, 3 thiếu dinh dưỡng, khỏe; split 70/15/15; ~14,7 GB  | `crop-rice-blast`, `crop-rice-sheath-blight`, `crop-rice-bacterial-blight`; bổ sung thêm hồ sơ đốm nâu/gạch nâu/cháy lá/lúa von/than vàng/sâu hại                                                                                                                               |
| **PlantVillage** — Hugging Face `mohanty/PlantVillage`; GitHub `spMohanty/PlantVillage-Dataset`                                   | **CC BY-SA 3.0** | 54.306 ảnh, 38 lớp, 14 loài cây; ảnh nền sạch trong phòng thí nghiệm; ~2 GB                                                                                              | `crop-maize-northern-leaf-blight` (Northern Leaf Blight), `crop-potato-late-blight` (Late blight), `seed-anthracnose`/bệnh thán thư ớt (Bell pepper bacterial spot không hoàn toàn tương đương), `crop-citrus-greening` (Orange HLB), cà chua (nhiều bệnh), bí (Powdery mildew) |
| **PlantDoc** — GitHub `pratikkayal/PlantDoc-Dataset`                                                                              | **CC BY 4.0**    | 2.598 ảnh, 13 loài, 17 lớp bệnh; ảnh ngoài đồng/internet-scraped đa dạng hơn PlantVillage                                                                                | Ngô (gray leaf spot/leaf blight/rust), khoai tây (late blight), cà chua (leaf mold/Septoria/spotted wilt), ớt (bacterial spot), táo/nho…; dùng để bổ sung domain field                                                                                                          |
| **UCI Rice Leaf Diseases** — DOI `10.24432/C5R013`                                                                                | **CC BY 4.0**    | 120 ảnh, 3 lớp (bạc lá, đốm nâu, lá smut); ảnh nền trắng                                                                                                                 | Tập tham chiếu nhỏ cho lúa; không đủ train                                                                                                                                                                                                                                      |
| **ShrimpDiseaseImageBD** — Mendeley DOI `10.17632/jhrtdj9txm.3`                                                                   | **CC BY 4.0**    | 1.149 ảnh raw: Healthy 403, Black Gill 198, WSSV 328, BG+WSSV 220; có ảnh annotated và nhãn                                                                              | `seed-white-spot-shrimp` (WSSV); cần thêm hồ sơ bệnh đốm đen mang (Black Gill) nếu muốn dùng đủ lớp                                                                                                                                                                             |
| **TigerShrimpBD** — Mendeley DOI `10.17632/9dj4sk5d55.1`                                                                          | **CC BY 4.0**    | 3.574 ảnh (1.001 ảnh gốc + phần còn lại là augmented), 4 lớp: WSSV, Yellow Head, Black Gill, Healthy; tại trại Bangladesh                                                | `seed-white-spot-shrimp` (WSSV), `aqua-yhv` (Yellow Head); phải lọc chỉ ảnh gốc khi đánh giá/tách split                                                                                                                                                                         |
| **MatsyaDx-BD** — Mendeley DOI `10.17632/sxkynv9t7n.2`                                                                            | **CC BY 4.0**    | 2.137 ảnh, 3 loài cá chép (trắm cỏ, cá trôi/Rohu, cá mè trắng/silver carp), 4 lớp: bacterial gill disease, bacterial red disease, EUS, healthy; chụp tại trại Bangladesh | `aqua-red-spot` (bacterial red disease), `AQUA_GRASS_CARP`, `AQUA_ROHU`, `AQUA_BIGHEAD_CARP`; EUS có thể thêm hồ sơ mới                                                                                                                                                         |
| **FMD–LSD Cattle Benchmark** — Mendeley DOI `10.17632/ggpwpscjvm.1`                                                               | **CC BY 4.0**    | 1.683 ảnh bò ngoài đồng: FMD 247, LSD 476, Healthy-FMD 268, Healthy-LSD 692; Bangladesh                                                                                  | `livestock-fmd`, `livestock-lsd` và lớp healthy                                                                                                                                                                                                                                 |
| **Poultry Diseases Diagnostics (PCR annotated)** — Zenodo `5801834`                                                               | **CC BY 4.0**    | 1.255 ảnh phân gà: cầu trùng 373, khỏe 347, Salmonella 349, Newcastle 186; PCR xác nhận; Tanzania                                                                        | `livestock-coccidiosis-poultry`, `livestock-pullorum` (Salmonella), `seed-newcastle`; là ảnh phân, không phải ảnh hô hấp/toàn thân                                                                                                                                              |
| **Poultry Birds Poo Imagery** — Mendeley DOI `10.17632/8pnbzpt2k9.1`                                                              | **CC BY 4.0**    | 14.618 ảnh 100×100, chỉ healthy/non-healthy; Nigeria                                                                                                                     | Phân loại nhị phân khỏe/bệnh cho gà; chất lượng thấp, không đủ phân biệt từng bệnh                                                                                                                                                                                              |

## 2. Nguồn bổ sung theo chủ đề

- **IPM Images / Bugwood Images** (`ipmimages.org`, API `api.bugwoodcloud.org/v2/image`):
  kho ảnh sâu bệnh cây trồng lớn (hàng trăm nghìn ảnh). Từng ảnh có **Creative Commons
  license** riêng; cần đọc license/metadata của từng ảnh (thường CC BY hoặc CC BY-NC),
  giữ attribution tác giả. Wikimedia Commons có category `Images from IPM Images` để tìm
  nhanh các ảnh này.
- **Wikimedia Commons API**: phù hợp cho bệnh/sâu hiếm hoặc minh họa triệu chứng; license
  lấy tự động từ `extmetadata` (CC0/CC BY/CC BY-SA/CC BY-NC/…). Chỉ nhận CC0/CC BY/CC BY-SA
  nếu dùng thương mại; loại CC BY-NC/ND khỏi tập thương mại.
- **iNaturalist / GBIF**: ảnh quan sát sinh vật có license CC theo từng observation; dùng
  để bổ sung ảnh loài ký chủ/côn trùng, không thay thế ảnh triệu chứng bệnh được chuyên gia
  gán nhãn.
- **Durian Vietnam** (Data in Brief 2025, DOI `10.1016/j.dib.2025.112244`, 5.452 ảnh, 10 bệnh):
  dữ liệu Việt Nam nhưng **CC BY-NC 4.0** (phi thương mại) và là cây ăn quả miền Nam; chỉ
  tham khảo nếu có phép/không dùng cho sản phẩm thương mại.
- **Saon110/bd-fish-disease-dataset** (Hugging Face): **CC BY-NC-SA 4.0** — phi thương mại,
  không dùng cho pipeline thương mại khi chưa có phép.
- **Kaggle/Roboflow/community datasets**: license do người upload khai báo, nhiều bộ không
  truy được nguồn ảnh gốc; chỉ dùng sau khi kiểm tra provenance từng file.

## 3. Ma trận khoảng trống so với 81 hồ sơ Bắc Bộ

Các nguồn mở trên trợ giúp tốt cho khoảng 25–35% hồ sơ, chủ yếu:

- Lúa (rất tốt nếu chấp nhận domain miền Nam Việt Nam), ngô (PlantVillage/PlantDoc),
  khoai tây/cà chua/ớt (PlantVillage/PlantDoc), cam greening (PlantVillage).
- Tôm sú/thẻ (WSSV, Yellow Head, Black Gill), cá chép/trắm cỏ/trôi/mè (đốm đỏ, EUS),
  bò (FMD, LSD), gà (cầu trùng, Salmonella, Newcastle qua ảnh phân).

Còn **thiếu nhiều** và cần thu thập thực địa/đặt hàng chụp:

- Rau màu Bắc Bộ: cải ngọt, cải bắp, cải chíp, xà lách, hành lá, tỏi, gừng, bí xanh,
  dưa hấu, dưa leo/ớt bệnh thán thư — sương mai — phấn trắng đầy đủ.
- Cây ăn quả/công nghiệp: chuối Panama, bưởi/cam/chanh loét và greening ngoài đồng, vải
  sương mai, chè phồng lá, xoài phấn trắng.
- Chăn nuôi: lợn (ASF, CSF, PRRS, tụ huyết trùng), gia cầm (cúm, Gumboro, dịch tả vịt,
  viêm gan vịt), trâu bò (tụ huyết trùng, tiên mao trùng, viêm da nổi cục ngoài đồng Bắc
  Bộ), dê/cừu/thỏ/dúi/hươu/nhím/ong/tằm/côn trùng.
- Thủy sản: AHPND, IHHN, phân trắng, Vibrio phát sáng, tôm càng xanh, cua biển, hàu/ngao,
  ếch, ba ba, lươn, cá giò/cá chẽm/cá mú, cá trê/lóc/lăng/rô đồng.

## 4. Nguyên tắc dùng ảnh mở

1. **Không commit ảnh vào git**: ảnh vài GB; lưu ngoài repo hoặc object storage, commit
   manifest + license/attribution + checksum. Không đưa ảnh vào DB; DB chỉ lưu URI/key.
2. **Ghi license gốc**: `sourceUrl`, `doi`, `license`, tác giả, `accessedAt`; bộ CC BY-SA
   phải giữ share-alike cho phần phái sinh; loại CC BY-NC/ND khỏi thương mại.
3. **Label mapping có duyệt**: ánh xạ nhãn nguồn (ví dụ `Corn___Northern_Leaf_Blight` →
   `crop-maize-northern-leaf-blight`) phải do chuyên gia xác nhận; không gộp nhãn gần nghĩa
   nếu định nghĩa hồ sơ khác nhau (ví dụ `bacterial red disease` vs `đốm đỏ` ở cá).
4. **Chống rò rỉ**: dùng leaf-group/session/specimen gốc để tách train/validation/test;
   TigerShrimpBD phải loại ảnh augmented khi làm test; không để ảnh cùng lá/phiên chụp ở
   nhiều split.
5. **Test Bắc Bộ riêng**: dùng ảnh mở cho pretrain/train; golden test cuối phải có ảnh
   Bắc Bộ do chuyên gia gán nhãn, không lấy từ nguồn mở để lách yêu cầu thực địa.
6. **Chỉ giữ ảnh có giấy phép rõ ràng**; nếu dataset ghi “internet-scraped” mà license do
   uploader tự gán, cần pháp lý/nguồn gốc xác minh trước khi phát hành thương mại.

## 5. Đề xuất triển khai tiếp

- Đợt 1 (tải/chuẩn hóa ngoài git): `minhhungg/rice-disease-dataset` (lọc ảnh lúa bệnh +
  khỏe, ưu tiên bộ lúa Việt Nam), PlantDoc subset ngô/khoai tây/cà chua/ớt, ShrimpDiseaseImageBD,
  MatsyaDx-BD, FMD–LSD cattle.
- Tạo script map nhãn nguồn → `diseaseExternalId`, checksum/perceptual-hash dedupe, split
  theo session/source, xuất `manifest.jsonl` + file attribution; chạy `data:validate:vision`.
- Thu thập ảnh trường Bắc Bộ cho các hồ sơ thiếu (ưu tiên 10 bệnh phổ biến nhất: đạo ôn lúa,
  sâu keo mùa thu ngô, sương mai cà chua, thán thư ớt, phấn trắng dưa leo/bí, sâu tơ cải,
  ASF lợn, Gumboro gà, đốm đỏ cá, WSSV/AHPND tôm).
