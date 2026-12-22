# Pilot vision dataset (issue #93)

Thư mục này lưu **manifest + plan** của đợt pilot kỹ thuật, không lưu ảnh.

- Nguồn ảnh: `minhhungg/rice-disease-dataset` (Hugging Face, DOI `10.57967/hf/8245`, giấy phép **Apache-2.0**).
- 174 ảnh thật thuộc 3 bệnh lúa (`crop-rice-blast`, `crop-rice-sheath-blight`, `crop-rice-bacterial-blight`) + ảnh ngoài catalog làm hard negative.
- Nhãn ghi `EXPERT_REVIEWED` (kế thừa nhãn nguồn) — chưa phải `EXPERT_CONFIRMED` của chuyên gia NomoGreen; không đủ điều kiện thay thế `collection-plan.json` 81 hồ sơ Bắc Bộ.
- Ảnh không commit vào git; tải về thư mục ngoài repo (ví dụ `/tmp/nomogreen-vision-pilot`) theo `manifest.jsonl` trước khi eval.
- Model sinh từ đợt pilot, checksum, metric và decision log nằm trong `docs/vision-model-card.md` và `docs/vision-eval-report.md`.

Kiểm tra manifest pilot:

```sh
pnpm --dir packages/server run data:validate:vision -- \
  --plan prisma/seed-data/north-vietnam/vision/pilot/plan.json \
  --manifest prisma/seed-data/north-vietnam/vision/pilot/manifest.jsonl \
  --allow-expert-reviewed --json
```
