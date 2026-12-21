# Danh mục đơn vị hành chính 2 cấp 2025

- `vn-admin-units.json`: 34 tỉnh/thành, 3.321 xã/phường, mã GSO, cấu trúc `[{ code, name, wards: [{ code, name }] }]`.
- Nguồn: bản export 2 cấp 2025 của dự án `vietnamese-provinces-database`, copy nguyên từ `nomo-green/apps/api/src/kernel/core/database/seeds/data/vn-admin-units.json` (repo sibling, read-only). Không sửa tay cấu trúc/mã khi chưa đối chiếu GSO.
- `vn-location-coordinates.json`: tọa độ tỉnh/thành (34) và một số xã demo dùng cho `getLocationCoordinates`/thời tiết; xã không có tọa độ sẽ fallback tọa độ tỉnh.

## Seed

```bash
make seed
# hoặc: cd packages/server && pnpm prisma:seed:master
```

Khi deploy lên DB cũ vẫn nên chạy `make seed`/`prisma:seed:master` để đồng bộ đầy đủ master data (địa danh, tọa độ, loài, mẫu chăm sóc). Ngoài ra `ReferenceCatalogService.ensureDefaultCatalog()` không bỏ qua chỉ vì đã có vài entry demo: khi khởi động nó đối chiếu theo `code`, upsert entry thiếu/lệch và xóa mã legacy `00001`/`26734`.

`seedMasterData` upsert `ReferenceEntry` theo `code` (idempotent):

- `PROVINCE`: `kind=PROVINCE`, `code`, `name`, alias tên rút gọn (bỏ `Thành phố`/`Tỉnh`; `79` thêm `TP.HCM`, `TPHCM`), metadata `{ lat, lon }`.
- `COMMUNE`: `kind=COMMUNE`, `code`, `name`, `parentCode=province.code`, alias tên rút gọn (bỏ `Phường`/`Xã`), metadata tọa độ nếu có.
- Xóa mã legacy không còn trong danh mục: `00001`, `26734`.

Mapping mã demo cũ → 2025:

| Mã cũ   | Nhân xã/phường cũ   | Mã mới  | Xã/phường mới                                                  |
| ------- | ------------------- | ------- | -------------------------------------------------------------- |
| `00001` | Phúc Xá (Hà Nội)    | `00004` | Phường Ba Đình (Hà Nội)                                        |
| `26734` | Bến Thành (TP.HCM)  | `26743` | Phường Bến Thành (TP.HCM)                                      |
| `20194` | Hải Châu (Đà Nẵng)  | `20242` | Phường Hải Châu (Đà Nẵng); mã `20194` nay là Phường Hải Vân    |
| `31168` | Ninh Kiều (Cần Thơ) | `31135` | Phường Ninh Kiều (Cần Thơ); mã `31168` nay là Phường Bình Thuỷ |

"Uy Nỗ" không có trong dataset cũ lẫn mới: resolver trả `match=null` (không candidates nếu chỉ có tên xã lạ) và không tự đoán.
