# Kiến trúc frontend PWA

Quy chuẩn source cho `packages/pwa`, dùng **SvelteKit 3 (SPA tĩnh)** và học bố cục feature-based của frontend Nomo Green (apps/nomo-green + packages/ui + tools checker). Cấu trúc `features`/`kernel` chỉ là cách tổ chức tham khảo; mọi quy ước SvelteKit vẫn là nền tảng: route trong `src/routes`, code dùng chung trong `src/lib`, import qua subpath `#lib`.

## 1. Phân lớp theo chuẩn SvelteKit 3

| Lớp / vị trí                                  | Đường dẫn                                                                                                  | Trách nhiệm                                                                                                                                                                                                    |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Routes                                        | `src/routes/`                                                                                              | Cây route SvelteKit (`+page.svelte`, `+layout.svelte`, `+layout.ts`, `+error.svelte`, `+page.ts`, `+server.ts` khi có backend ngay trong app). Chỉ compose màn hình, không chứa logic nghiệp vụ hay markup lớn |
| Lib                                           | `src/lib/`                                                                                                 | Toàn bộ code ngoài route; import qua subpath `#lib` khai báo trong `package.json`                                                                                                                              |
| Features                                      | `src/lib/features/<name>/`                                                                                 | Một năng lực sản phẩm: UI, copy, kiểu dữ liệu, truy vấn, test và gateway public                                                                                                                                |
| Kernel                                        | `src/lib/kernel/`                                                                                          | Hạ tầng dùng chung toàn app: navigation/chuyển màn, app shell, provider, guard                                                                                                                                 |
| UI kit                                        | `src/lib/components/`                                                                                      | Design System kit dùng chung                                                                                                                                                                                   |
| Styles / icons / offline / query / perf / pwa | `src/lib/styles/`, `src/lib/icons/`, `src/lib/offline/`, `src/lib/query/`, `src/lib/perf/`, `src/lib/pwa/` | Tài nguyên và hạ tầng không gắn nghiệp vụ                                                                                                                                                                      |
| Server-only                                   | `src/lib/server/`                                                                                          | Dành riêng cho code chỉ chạy server nếu sau này bật SSR/API route; hiện app là SPA tĩnh nên chưa dùng                                                                                                          |

File chuẩn ở `src/`:

- `app.html`: template HTML (meta, icon, preload font, `data-sveltekit-preload-data="tap"`).
- `app.css`: Tailwind + token CSS.
- `app.d.ts`: khai báo namespace `App` (Error/Locals/PageData/PageState/Platform).
- `ambient.d.ts`: khai báo module ambient (`virtual:pwa-register`), theo khuyến nghị SvelteKit docs tách khỏi `app.d.ts`.
- `hooks.client.ts`: hook `init` của client — khởi tạo một lần trong browser (install manager, web vitals, đăng ký service worker).
- `hooks.server.ts` / `hooks.ts`: chỉ thêm khi có server-side handling.

**Alias import chuẩn SvelteKit 3:** SvelteKit 3 đã bỏ `$lib`; dùng package.json subpath imports trong `packages/pwa/package.json`:

```json
"imports": {
  "#lib": "./src/lib",
  "#lib/*": "./src/lib/*"
}
```

`tsconfig.json` map paths tương ứng để svelte-check/TS resolve `#lib`; `vitest.config.ts` alias `#lib` về `src/lib`. Không tạo thêm `#features/*`, `#kernel/*` hay alias khác.

## 2. Layout chuẩn của một feature

```text
src/lib/features/<name>/
├── components/       # UI riêng của feature
├── __test__/         # unit test đặt cạnh code
├── constants.ts      # copy tiếng Việt (as const), route/query key/API path
├── types.ts          # kiểu domain (khi cần)
├── queries.ts        # TanStack Query/API hooks (khi cần)
├── schema.ts         # validation (khi cần)
└── index.ts          # public gateway — bên ngoài chỉ import từ đây
```

Quy tắc:

- Feature khác **chỉ** import `#lib/features/<name>`, không import `components/...`, `constants...` hay đường dẫn nội bộ.
- Không tạo `src/components/`; component nghiệp vụ thuộc feature, component dùng chung thuộc `src/lib/components/` (UI kit) hoặc `src/lib/kernel/`.
- `constants.ts` giữ toàn bộ copy tiếng Việt dưới dạng `as const`; code/identifier/comment viết tiếng Anh. Không đưa chuỗi hiển thị vào DB.
- Route `+page.svelte` chỉ compose màn hình từ feature, ví dụ:

```svelte
<script lang="ts">
	import { HomeScreen } from '#lib/features/home';
</script>

<HomeScreen />
```

- Feature mới: tạo thư mục theo layout trên, khai báo gateway `index.ts`, thêm test trong `__test__/`, rồi kiểm tra bằng `pnpm check:structure`.

## 3. Best practices SvelteKit áp dụng cho dự án

### 3.1. Định tuyến & điều hướng

- Route chỉ khai báo trong `src/routes`; tên file theo chuẩn `+page.svelte`, `+layout.svelte`, `+layout.ts`, `+error.svelte`, `+server.ts`; file/thư mục nội bộ của route dùng tiền tố `_` hoặc đặt ngoài `routes`.
- Dùng `resolve()` từ `$app/paths` cho link/goto nội bộ để hỗ trợ `base` path và route id typed, không hard-code đường dẫn trong component. Ví dụ `const href = resolve('/design-system'); goto(href);`.
- Dùng API `$app/navigation` (`onNavigate`, `goto`, `preloadData`, `preloadCode`) và `$app/state` (`page`) — không dùng `$app/stores` cũ.
- Preload khi chạm trên mobile: `data-sveltekit-preload-data="tap"` trong `app.html`; giữ app shell `+layout` không remount để chuyển màn mượt.
- Dữ liệu route đi qua `load` (`+page.ts` / `+layout.ts`) hoặc query client; không fetch trong `onMount` của layout dùng chung. Chưa có backend riêng trên frontend nên không thêm `+server.ts`; API gọi qua lớp `queries.ts` của feature.
- Điều hướng cùng trang (hash/query) không chạy View Transition.

### 3.2. Chế độ app & build

- App là **SPA tĩnh**: `src/routes/+layout.ts` đặt `export const ssr = false; export const prerender = false;`; `@sveltejs/adapter-static` fallback `index.html` để PWA/service worker phục vụ mọi route.
- Cấu hình SvelteKit 3 nằm trong `vite.config.ts` qua `sveltekit(config)` / `withPwa(config, options)` (không cần `svelte.config.js`).
- Chỉ dùng `static/` cho asset phát hành nguyên trạng (icon, font, robots); asset xử lý bởi Vite import từ `src`.
- Không truy cập `window`/`document` ở top-level module; luôn guard `typeof window !== 'undefined'` hoặc đặt trong hook/onMount để giữ code SSR-safe nếu sau này bật SSR.
- Biến môi trường public tương lai dùng cơ chế env của SvelteKit (`import.meta.env`/env module); không đưa secret vào bundle client.

### 3.3. Svelte 5 & TypeScript

- Dùng Svelte 5 **runes** (`$state`, `$derived`, `$props`) — đã bật trong `vite.config.ts`.
- Dùng `./$types` cho `LayoutProps`/`PageProps`; giữ TypeScript strict trong `tsconfig.json`.
- `pnpm check` (`svelte-kit sync && svelte-check`) là cổng type bắt buộc; `pnpm check:structure` giữ quy chuẩn thư mục.
- UI truy cập dữ liệu qua `#lib/...`; không dùng `$lib` (SvelteKit 3 yêu cầu `#lib`).

### 3.4. Hook, PWA & tiện ích toàn cục

- Khởi tạo browser-side một lần nằm ở `src/hooks.client.ts` (`export async function init()`): install manager, web-vitals, đăng ký service worker production.
- `virtual:pwa-register` chỉ import động sau khi kiểm tra `import.meta.env.PROD` vì module chỉ có ở bản build production; không đăng ký SW trong dev.
- PWA dùng `@vite-pwa/sveltekit` với `registerType: 'autoUpdate'`, `injectRegister: false`; manifest và icon đặt trong `static/`.

### 3.5. UI & accessibility

- Không dùng native `<input>`, `<textarea>`, `<select>` ngoài `src/lib/components/` (UI kit). Trong feature/kernel/routes dùng `Button`, `TextField`, `SearchField`, `Chip`, `BottomSheet`, `ConfirmDialog`… từ `#lib/components`.
- Không dùng native picker (`type="date|time|datetime-local|month|week"`); bổ sung component kit tương ứng khi cần.
- Màu, chữ, bo góc, bóng, chuyển động lấy từ `packages/pwa/DESIGN.md` → `src/lib/styles/tokens.css`. Không thêm token/màu trong component.
- Giữ semantic HTML, focus visible, vùng chạm ≥44px, không bỏ qua `prefers-reduced-motion`.

## 4. Chuyển màn native-like

Chuyển màn được xử lý tập trung tại `src/lib/kernel/navigation/`:

- `route-transitions.ts`: `createRouteTransitionHandler` gắn vào `onNavigate` của SvelteKit trong `src/routes/+layout.svelte`. Handler đặt `data-nav-direction="forward|back"` trên `<html>`, mở `document.startViewTransition`, chờ `navigation.complete` trong update callback và dọn attribute khi transition kết thúc.
- `route-transitions.css`: animation `ngRoute` dùng token `--duration-route` (240 ms) và `--ease-screen`; forward màn mới trượt từ phải vào, màn cũ lùi nhẹ; back đảo chiều. Chỉ animate `transform`/`opacity`.
- Quy ước:
  - Link, `goto`, form → forward; browser/hardware back (`popstate`, `delta < 0`) → back.
  - Điều hướng cùng pathname (hash/query) không chạy View Transition.
  - Trình duyệt chưa hỗ trợ `document.startViewTransition` hoặc `prefers-reduced-motion: reduce` → chuyển trang tức thời, không snapshot, vẫn giữ điều hướng bình thường.
  - `app.html` đặt `data-sveltekit-preload-data="tap"` để bắt đầu tải route đích ngay khi chạm, giảm thời gian chờ trước khi chuyển màn.
  - App shell (`+layout`) và các phần dùng chung phải giữ nguyên giữa các route; không tự viết animation chuyển trang trong từng feature, không dùng `prefers-reduced-motion` khác đi.
  - Nếu cần shared element sau này, đặt `view-transition-name` qua class/attribute ở kernel hoặc feature, nhưng không đặt tên cho toàn bộ danh sách dài.

## 5. Kiểm thử

- Unit test nằm trong `src/lib/**/__test__/*.test.ts` (Vitest + jsdom).
- E2E nằm trong `tests/e2e/*.spec.ts` (Playwright, mobile viewport 390×844).
- Test liên quan chuyển màn: `src/lib/kernel/navigation/__test__/route-transitions.test.ts` và `tests/e2e/route-transitions.spec.ts`.
- Chạy kiểm tra:

```bash
cd packages/pwa
pnpm check:structure
pnpm check
pnpm test:unit
pnpm build
pnpm test:e2e
```

## 6. Ngoại lệ có chủ đích

- `src/lib/features/design-system/` là workbench tài liệu Design System nội bộ; UI copy tham chiếu trong đó chưa tách hết ra `constants.ts`, nhưng mọi feature sản phẩm mới phải theo quy tắc `constants.ts`.
- Checker `tools/check-frontend-structure.mjs` kiểm tra layout SvelteKit (`routes`/`lib`), alias `#lib` chuẩn, gateway feature, test placement, boundary import, native control/picker và route composition. Quy tắc copy/đặt tên được review thủ công khi thêm feature.
