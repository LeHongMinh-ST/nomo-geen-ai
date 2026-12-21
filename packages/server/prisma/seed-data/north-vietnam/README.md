# Bộ dữ liệu Bắc Bộ — Trồng trọt, Chăn nuôi, Thủy sản

Bộ dữ liệu seed cho vùng **Bắc Bộ và trung du miền núi phía Bắc**, gồm đủ các lớp:
danh mục loài, hồ sơ bệnh/sâu đã duyệt, tri thức cho RAG/vector DB, và khung thu thập
ảnh tham chiếu + bộ kiểm thử.

> Trạng thái: dữ liệu biên soạn từ hướng dẫn khuyến nông, danh mục giống và tài liệu
> chuyên ngành công khai (xem `sources.json`) để dùng cho **dev/seed và pipeline RAG**.
> Trước khi dùng cho khuyến cáo sản xuất hoặc phê duyệt chính thức, cần cán bộ bảo vệ
> thực vật / thú y / thủy sản rà soát. Không có liều thuốc hóa học trong bộ dữ liệu.

## 1. Thống kê

| Nhóm                  | Loài trong `species.json` | Hồ sơ bệnh/sâu mới | Tổng hồ sơ sau seed* |
| --------------------- | ------------------------: | -----------------: | -------------------: |
| Trồng trọt (CROP)     |                        27 |                 25 |                   29 |
| Chăn nuôi (LIVESTOCK) |                        25 |                 25 |                   26 |
| Thủy sản (AQUA)       |                        25 |                 25 |                   26 |
| **Tổng**              |                    **77** |             **75** |               **81** |

\* Gồm 6 hồ sơ mẫu hiện có trong `prisma/seed.ts` (sâu tơ, sương mai, đốm lá, thán thư,
Newcastle, đốm trắng trên tôm). Tất cả 77 loài trong bộ mới đều có ít nhất một hồ sơ
bệnh/sâu trong `crop-diseases.json`, `livestock-diseases.json`, `aqua-diseases.json`.

Danh mục trồng trọt tập trung cây lương thực, rau màu, cây ăn quả và cây công nghiệp
phổ biến ở phía Bắc; chăn nuôi gồm gia súc, gia cầm, thủy cầm, côn trùng/động vật đặc sản;
thủy sản gồm cá nước ngọt, tôm nước lợ, nhuyễn thể, cua, ếch, ba ba và cá biển lồng.
Danh sách mã loài và alias tiếng Việt nằm trong `species.json`.

## 2. Cấu trúc file

```
packages/server/prisma/seed-data/north-vietnam/
├── README.md                     # file này
├── sources.json                  # nguồn tham chiếu tập trung (12 nguồn)
├── species.json                  # 77 loài, mã CROP_/LIVESTOCK_/AQUA_, alias, vai trò
├── crop-diseases.json            # 25 hồ sơ bệnh/sâu trồng trọt
├── livestock-diseases.json       # 25 hồ sơ bệnh/sâu chăn nuôi
├── aqua-diseases.json            # 25 hồ sơ bệnh/sâu thủy sản
├── vector-db/
│   └── golden-queries.jsonl      # 21 câu hỏi kiểm thử truy xuất RAG
└── vision/
    ├── README.md                 # quy trình thu thập ảnh, nhãn, tách train/test
    ├── collection-plan.json      # hạn mức ảnh cho từng hồ sơ bệnh
    └── manifest.schema.json      # schema một dòng ảnh trong manifest.jsonl
```

Mỗi hồ sơ bệnh/sâu có: `externalId`, `domain`, `speciesIds`, tên thường gọi, tên khoa học,
alias, `symptomTags`, `distinguishingSigns` (phân biệt bệnh dễ nhầm), tóm tắt, mức độ,
nguy cơ lây lan, 2–3 bước IPM (canh tác/thủ công/sinh học), và `sourceIds` trỏ tới
`sources.json`.

## 3. Cài vào DB và vector DB

Chạy sau khi đã có tài khoản `EDITOR` + `ADMIN` (seed mẫu):

```sh
make seed                         # master data: địa danh, loài cơ bản, mẫu chăm sóc
make db-seed                      # tài khoản dev + tri thức mẫu + hồ sơ hiện có
pnpm --dir packages/server data:seed:north-vietnam --dry-run   # validate, không ghi DB
pnpm --dir packages/server data:seed:north-vietnam            # ghi DB + xếp hàng embedding
```

Script `scripts/seed-north-vietnam-dataset.ts`:

1. Validate toàn bộ file bằng schema Zod + kiểm tra tham chiếu chéo (domain loài/bệnh,
   nguồn, phủ loài, trùng mã).
2. Upsert `ReferenceEntry` kind `SPECIES` theo `code` (idempotent, gắn metadata
   `scientificName`, `role`, `sourceIds`, `dataset: north-vietnam@1`).
3. Với mỗi hồ sơ bệnh: tạo/cập nhật `KnowledgeItem` `PEST_DISEASE` đã duyệt (externalId
   `north-vietnam:<externalId>`, id xác định từ hash), tạo/cập nhật
   `PestDiseaseProfile` đã duyệt liên kết `knowledgeItemId` + `knowledgeVersion`, đồng thời
   tạo `KnowledgeIngestionState` và outbox `knowledge.embedding.requested` để worker
   chunk + embed vào vector DB.
4. Có thể chạy lại nhiều lần: bỏ qua item đã `EMBEDDED`, không nhân bản outbox đang chờ.
5. In JSON summary để kiểm tra; dùng `--export-knowledge` để in ra JSONL các
   `KnowledgeItem` (có thể đưa vào `POST /api/v1/knowledge/import` nếu cần import qua API).

Sau khi seed, kiểm tra trạng thái vector DB bằng API/CLI RAG hiện có (xem
`docs/runbook-rag.md`):

```sh
GET /api/v1/knowledge/embeddings/status
pnpm --dir packages/server rag:reindex -- --dry-run --limit 200
```

Nội dung mỗi hồ sơ được chunk tự động thành các đoạn:
`Dấu hiệu nhận biết`, vật chủ, dấu hiệu chính, phân biệt bệnh dễ nhầm, tên gọi khác,
và các bước phòng/xử lý — đủ ngữ cảnh cho truy vấn RAG tiếng Việt.

## 4. Lớp ảnh tham chiếu + bộ kiểm thử

**Chưa có ảnh thật trong repo.** Không thể bịa ảnh để “đủ dữ liệu train”: ảnh phải có
nguồn/license hợp lệ, có sự đồng ý của hộ dân nếu chụp thực địa, và được chuyên gia gán
nhãn. Bộ dữ liệu này cung cấp:

- `vision/collection-plan.json`: hạn mức đề xuất cho 81 hồ sơ (75 hồ sơ mới + 6 hồ sơ seed
  hiện có, gồm bệnh thán thư): 15 ảnh train, 5 validation, 5 test, 3 ảnh khó/ngoài danh mục
  mỗi hồ sơ; tối thiểu 3 góc chụp, 2 giai đoạn bệnh.
- `vision/manifest.schema.json`: schema manifest ảnh, có `license`, `consent`, `split`,
  `labelStatus`, `expertId`, `sessionId` chống rò rỉ giữa các split.
- `vision/README.md`: quy trình thu thập, gán nhãn, tách dữ liệu và ngưỡng chấp nhận.
- `vector-db/golden-queries.jsonl`: 21 câu hỏi kiểm thử truy xuất văn bản; mỗi câu có
  `expectedExternalIds` trỏ tới hồ sơ tương ứng.
- `pnpm --dir packages/server data:validate:vision`: kiểm tra manifest ảnh, hạn mức,
  nhãn chuyên gia, trùng ảnh và rò rỉ phiên chụp giữa các split.

Khi chưa có ảnh, hệ thống vẫn dùng được: catalog loài + hồ sơ bệnh cho vision closed-set
và tri thức đã duyệt cho RAG. Muốn **train / tinh chỉnh mô hình ảnh** cần thu thập ảnh
theo `vision/README.md` trước.

## 5. Nguồn research chính

Toàn bộ metadata nguồn nằm trong `sources.json`. Các nguồn định hướng chính:

- Trung tâm Khuyến nông Quốc gia — kế hoạch vụ Đông và cơ cấu cây trồng các tỉnh phía Bắc,
  hướng dẫn phòng trừ sâu bệnh lúa/rau màu, phòng chống rét thủy sản, phòng bệnh vật nuôi,
  bệnh dịch tả lợn châu Phi và bệnh đạo ôn lúa.
- Bộ Nông nghiệp và Môi trường — kế hoạch quốc gia phòng chống Cúm gia cầm, Lở mồm long
  móng, Dịch tả lợn Châu Phi 2026–2030.
- Thông tư 25/2015/TT-BNNPTNT — danh mục giống vật nuôi được sản xuất kinh doanh tại Việt Nam.
- Khoa Thủy sản, Học viện Nông nghiệp Việt Nam — các bệnh thường gặp trên tôm nước lợ
  (đốm trắng, AHPND, IHHN, đầu vàng và biện pháp an toàn sinh học).
- Aquaculture.vn / Vietstock — bệnh đốm đỏ cá nước ngọt và các nhóm thủy sản nước ngọt phổ biến.

Lưu ý phạm vi: tên bệnh, tên khoa học, dấu hiệu và hướng xử lý được biên soạn ở mức seed
phục vụ sản phẩm; không thay thế chẩn đoán của chuyên gia hoặc xét nghiệm phòng thí nghiệm.
Các tình huống nghi dịch nguy hiểm (cúm gia cầm, dịch tả lợn châu Phi, lở mồm long móng…)
phải khai báo cơ quan thú y địa phương.
