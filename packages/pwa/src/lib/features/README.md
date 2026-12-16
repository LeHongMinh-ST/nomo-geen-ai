# Features

Mỗi thư mục trong `src/lib/features/` là một năng lực sản phẩm. Feature sở hữu màn hình, copy, dữ liệu và test của nó; bên ngoài chỉ import qua gateway `index.ts` với subpath `#lib/features/<name>`.

```text
src/lib/features/<name>/
├── components/       # UI riêng của feature
├── __test__/         # unit test
├── constants.ts      # copy tiếng Việt (as const), route/API/query key
├── types.ts          # domain types (khi cần)
├── queries.ts        # TanStack Query/API hooks (khi cần)
├── schema.ts         # validation (khi cần)
└── index.ts          # public gateway — bên ngoài chỉ import từ đây
```

Quy tắc SvelteKit 3:

- Route chỉ nằm trong `src/routes/`; `+page.svelte` chỉ compose screen từ feature (ví dụ `import { HomeScreen } from '#lib/features/home'`).
- Toàn bộ code ngoài route nằm trong `src/lib/` và import qua package subpath `#lib` khai báo trong `package.json` (`#lib`, `#lib/*`).
- Không dùng custom alias `#features/*`, `#kernel/*`, và không dùng `$lib` (đã bị bỏ ở SvelteKit 3).
- Import từ feature khác: `#lib/features/<name>`; không import sâu vào `components/`, `constants` hay file nội bộ.
- Hạ tầng dùng chung nằm ở `src/lib/kernel/`; UI kit ở `src/lib/components/`.
- UI copy tiếng Việt nằm trong `constants.ts` (`as const`); code, tên biến và comment bằng tiếng Anh.
- Không dùng native `<input>`, `<textarea>`, `<select>` hoặc native date/time picker ngoài UI kit `src/lib/components/`.
- Unit test đặt trong `__test__/`; E2E đặt trong `tests/e2e/`.
- Chuyển màn dùng chung `src/lib/kernel/navigation/route-transitions.ts`; feature không tự viết transition chuyển trang.
- Chạy `pnpm check:structure` sau khi thêm/đổi feature.

Xem chi tiết tại `docs/frontend-architecture.md`.
