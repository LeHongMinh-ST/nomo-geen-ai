# NomoGreen AI

NomoGreen AI là nền tảng **PWA-first** hỗ trợ nông hộ Việt Nam quản lý sản xuất nông nghiệp, ghi nhật ký, chăm sóc cây trồng – vật nuôi – thủy sản và kiểm tra an toàn trước hành động. Trọng tâm trải nghiệm là **hội thoại tạo dữ liệu, 0-text-first**: người dùng nói/chọn/chụp ảnh, AI hiểu ý định, hỏi bổ sung tối thiểu, tóm tắt để xác nhận rồi mới lưu.

> **RAG vận hành:** `pnpm --dir packages/server rag:reindex -- --dry-run`, `rag:sample`, `rag:sync-qdrant`, `rag:benchmark`; cấu hình embedding trong `.env.example` (xem `docs/ke-hoach-ky-thuat.md` §13).
>
> **Trạng thái hiện tại:** backend MVP-1 đã dựng modular monolith NestJS + Fastify + Prisma/PostgreSQL theo `docs/phan-tich-ddd.md`, gồm auth/hộ gia đình, tri thức có duyệt (duyệt xếp hàng ingest chunk/embedding bền vững qua outbox; citation có `scope`/`updatedAt`, fallback lexical + `UnansweredQuestion` khi thiếu nguồn), trợ lý AI có trích dẫn kèm phạm vi vùng/ngày cập nhật, media upload, chẩn đoán ảnh (hàng đợi outbox), hồ sơ trang trại, Capture 0-text (gồm **hồ sơ hộ + onboarding bằng hội thoại**: intent `onboarding_conversation`/`update_household_profile`, entity `HOUSEHOLD_PROFILE`, slot/Q_max/"Để sau"/"Dùng ngay", 34 tỉnh/3.321 xã theo danh mục 2 cấp 2025), thời tiết/cảnh báo, tin tức, thông báo. PWA đã có Design System v2, luồng start 4 màn → đăng nhập bằng tài khoản (SĐT hoặc email) & mật khẩu; PWA đã nối API thật cho Home 3 khu vực (`/home`: thời tiết, nhắc chăm sóc, AI entry), Trợ lý AI (`/voice`), Hồ sơ sản xuất (`/farm`, kiêm hub tài khoản/cài đặt + `/profile/info|settings|support`), Capture 0-text (ghi âm → `/speech/asr/upload` → draft xác nhận), Advisory (trả lời có nguồn + `Nghe đọc` qua `/speech/tts`) và thông báo. Phạm vi UI MVP AI-first có 3 mục điều hướng chính: Trang chủ (`/home`), Hỏi AI (`/voice`), Hồ sơ sản xuất (`/farm`); `/ai`, `/answer`, `/result` chỉ còn redirect sang `/voice`, `/profile` redirect sang `/farm`; `/setup` đã xoá (404); không còn route/mock Expert/Community/News trên luồng chính; onboarding 5 bước/OTP giữ trong gallery `/design-system` làm fallback UI.

## Tài liệu dự án

- [Phân tích nghiệp vụ & toán](docs/phan-tich-nghiep-vu.md) — quy tắc nghiệp vụ, luồng hội thoại, công thức toán, đặc tả chức năng, đối chiếu mock.
- [Kế hoạch kỹ thuật](docs/ke-hoach-ky-thuat.md) — kiến trúc, mô hình dữ liệu kỹ thuật, thuật toán hội thoại, API, state machine, stack, lộ trình và cổng chấp nhận.
- [Phân tích DDD cho MVP giai đoạn 1](docs/phan-tich-ddd.md) — bounded context, aggregate, ngôn ngữ chung, luồng AI/chẩn đoán/nhập liệu 0-text/thời tiết/tin tức và hướng mở rộng.
- [Kiến trúc AI Core linh hoạt theo Ports & Adapters](docs/ai-core-kien-truc.md) — AI Gateway theo capability, routing động, RAG/Vision/Intent qua port, embedding contract và lộ trình áp dụng.
- [Design System v2](packages/pwa/DESIGN.md) — token màu, typography, component và quy ước giao diện cho PWA.
- [Kiến trúc frontend PWA](docs/frontend-architecture.md) — chuẩn SvelteKit 3: `routes` / `lib`, alias `#lib`, feature gateway, best practices SvelteKit và chuyển màn native-like.
- [Quy trình fine-tune model nhận diện bệnh](docs/quy-trinh-finetune-model.md) — chuẩn bị dataset, train classifier/YOLOv13, eval và kích hoạt ONNX an toàn.

## Kiến trúc & công nghệ

| Thành phần                  | Công nghệ                                                                              | Ghi chú                                                                                                                                                           |
| --------------------------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PWA (`packages/pwa`)        | Svelte 5, SvelteKit 3 SPA, Vite 8, TypeScript                                          | `adapter-static` + `ssr = false`; phát hành tĩnh qua CDN                                                                                                          |
| PWA / offline shell         | `@vite-pwa/sveltekit` (Workbox)                                                        | Manifest, icon, service worker auto-update                                                                                                                        |
| Backend (`packages/server`) | NestJS 12, Fastify, Prisma 6, TypeScript ESM, JWT + bcrypt, Swagger                    | Modular monolith: `modules/<context>/{domain,application,infrastructure,api}`, `shared/` (config, database, auth, outbox, errors)                                 |
| Dữ liệu & hạ tầng MVP-1     | PostgreSQL 16+, Prisma Migrate, transactional outbox trong PostgreSQL, lưu media local | Outbox worker chạy cùng process (có thể tách role worker sau); AI/ASR/TTS/Vision qua adapter `local` hoặc `openai-compatible`; S3 và pg-boss để sau khi cần scale |
| Native (dự kiến)            | Capacitor hoặc TWA bọc lại PWA hiện có                                                 | Chỉ dùng khi PWA không đáp ứng push/background/store                                                                                                              |

Ràng buộc đã chốt trong kế hoạch kỹ thuật:

- Không dùng React/Next.js hay Flutter cho MVP; một mã nguồn PWA cho Android/iOS/web.
- AI/ASR chỉ tạo bản nháp và gợi ý; **không ghi trực tiếp DB**, không tự điền thông tin an toàn.
- Mọi lần lưu dữ liệu phải qua thẻ xác nhận + bộ kiểm tra nghiệp vụ và lưu trọn gói, chống trùng.
- Cảnh báo an toàn bắt buộc không phụ thuộc Web Push trên iOS; cần kênh dự phòng theo kế hoạch.
- Chuyển màn/điều hướng PWA phải **mượt như app native** theo gate §3.9.2 kế hoạch kỹ thuật (View Transitions API + app shell cố định + preload/cache; 60 fps, tap→phản hồi ≤100 ms, transition 180–250 ms, không long task/nháy trắng) trên Android cấu hình thấp + iPhone thật; fail gate → dùng Capacitor/TWA hoặc native, không hạ chuẩn.
- UI bám token trong `packages/pwa/DESIGN.md`; tiếng Việt, ưu tiên thao tác một tay và chữ lớn.

## Cấu trúc thư mục

```text
.
├── docs/
│   ├── phan-tich-nghiep-vu.md
│   ├── ke-hoach-ky-thuat.md
│   ├── frontend-architecture.md
│   └── mock/
├── tools/
│   └── check-frontend-structure.mjs
├── packages/
│   ├── pwa/          # SvelteKit SPA + PWA
│   │   ├── src/
│   │   │   ├── routes/            # route mỏng SvelteKit compose screen từ `#lib/features/<name>`
│   │   │   ├── lib/features/      # features theo gateway index.ts (onboarding, auth, home, ai-center, profile, design-system, …)
│   │   │   ├── lib/kernel/        # navigation/route-transitions.ts/.css (View Transitions native-like)
│   │   │   ├── lib/components/    # base component DS v2 (Button, Chip, BottomSheet, VerdictCard…)
│   │   │   ├── lib/styles/        # tokens.css, typography.css, motion.css, base.css, fonts.css
│   │   │   ├── lib/icons/         # 31 icon path từ mock + 24 icon UI
│   │   │   ├── lib/offline/       # Dexie outbox + cache
│   │   │   ├── lib/query/         # TanStack Query client
│   │   │   ├── lib/perf/          # web-vitals
│   │   │   ├── app.html / app.css / app.d.ts / ambient.d.ts
│   │   │   └── hooks.client.ts    # SvelteKit client hook init (PWA SW, web-vitals, install manager)
│   │   ├── static/fonts/         # SF Pro Display woff2 self-host (font iOS)
│   │   ├── DESIGN.md
│   │   └── vite.config.ts
│   ├── server/       # NestJS + Fastify + Prisma
│   │   ├── prisma/            # schema.prisma, migrations, seed.ts
│   │   └── src/
│   │       ├── main.ts / app.module.ts / app.controller.ts
│   │       ├── shared/        # config, database, auth, outbox, errors, utils
│   │       └── modules/
│   │           ├── access-household/ knowledge/ advisory/ ai-gateway/
│   │           ├── media-assets/ diagnosis/ capture/ farm-records/
│   │           └── weather/ news/ notifications/
│   ├── android/      # chỗ dành cho wrapper native (chưa có mã)
│   └── ios/          # chỗ dành cho wrapper native (chưa có mã)
└── README.md
```

## Bắt đầu

### Dev: Postgres trong Docker, API và PWA chạy trên host

Yêu cầu:

- Node.js **>= 22.17** (SvelteKit 3 yêu cầu) và pnpm 12 (khớp lockfile)
- Docker + Docker Compose plugin + GNU Make (chỉ cho PostgreSQL 16 + pgvector)

```bash
pnpm install
make env          # tạo .env ở root từ .env.example
make db-setup     # build/start Postgres trong Docker rồi chạy Prisma migrate deploy
make seed         # master data ban đầu: địa danh 2 cấp + tọa độ, loài, mẫu chăm sóc
make db-seed      # tuỳ chọn: seed tri thức, danh mục mẫu, tài khoản user/editor/admin

# Terminal 1 — API (watch mode)
pnpm --dir packages/server start:dev

# Terminal 2 — PWA (Vite/HMR)
pnpm --dir packages/pwa dev
```

| Thành phần | Địa chỉ mặc định                                     |
| ---------- | ---------------------------------------------------- |
| PWA        | http://localhost:5173                                |
| API        | http://localhost:3000/health/ready                   |
| Swagger    | http://localhost:3000/api/docs                       |
| Postgres   | 127.0.0.1:57433 (container `nomo-green-ai-postgres`) |

`.env` ở root được cả hai app đọc (`packages/server` qua `ConfigModule`, `packages/pwa` qua Vite `envDir`). Sửa `DATABASE_URL` và `POSTGRES_*` cùng nhau; `API_BASE_URL` phải khớp `PORT`; `CORS_ORIGIN` gồm origin PWA.

`make` không tham số liệt kê toàn bộ target: `db-*` (`db-up`, `db-down`, `db-down-v`, `db-restart`, `db-ps`, `db-logs`, `db-deploy`, `db-migrate NAME=...`, `db-generate`, `db-seed-master`, `db-seed`, `db-psql`, `db-studio`, `db-reset CONFIRM=yes`), `test*`, `build`, `verify`. `make seed` (alias của `db-seed-master`) nạp master data ban đầu; `make db-seed` nạp thêm dữ liệu mẫu/dev. E2E chạy với API host đang bật: `make test-e2e FILES="tests/e2e/onboarding-login.spec.ts"`. Chi tiết: [infra/docker/README.md](infra/docker/README.md).

Production: backend chạy Docker Compose (`compose.prod.yml`: PostgreSQL 16 + pgvector, VieNeu-TTS, API) publish loopback `127.0.0.1:8005`; PWA build trên host và chạy bằng PM2 (`ecosystem.config.cjs`, `nomogreen-frontend`) ở `127.0.0.1:3005`; cả hai trỏ thẳng từ Cloudflare Tunnel. Dùng `make prod-setup` + `make prod-pwa-up` cho lần deploy đầu, `make prod-up`/`make prod-build`/`make prod-migrate`/`make prod-pwa-up` cho các lần sau và `make prod-seed-master`/`make prod-seed`/`make prod-rag-ingest`/`make prod-rag-reindex` để nạp dữ liệu/tri thức. Chi tiết: [infra/docker/README.md](infra/docker/README.md).

### Tooling lint & hook commit (root)

```bash
pnpm install      # cài devDependencies root + kích hoạt husky hooks
pnpm lint         # Biome (PWA/Server/root) + Prettier Markdown/YAML + check:structure
pnpm lint:fix     # tự sửa format/lint an toàn
pnpm format       # format toàn repo: Biome cho code, Prettier cho Markdown/YAML
pnpm typecheck    # svelte-check PWA + tsc server
pnpm test         # Vitest unit PWA + server (domain policies)
pnpm test:eval    # Golden evaluation AI-first: 4 luồng + red-team, in-memory (không cần DB/LLM thật)
```

- **Biome 2.6.11** kiểm tra format + lint cho JS/TS/JSON/CSS/HTML/Svelte; cảnh báo bị coi là lỗi (`--error-on-warnings`). Cấu hình chung ở `biome.jsonc`, phần riêng theo package ở `packages/pwa/biome.jsonc` (tab, single quote, Tailwind directives, Svelte full support) và `packages/server/biome.jsonc` (single quote, tắt `useImportType` cho NestJS).
- **Prettier 3.9.9** chỉ sở hữu Markdown/MDX/YAML; `.prettierignore` loại lockfile, mock và static để không đè Biome/frontmatter.
- **Husky + lint-staged**: `.husky/pre-commit` chạy `lint-staged` (Biome cho code/JSON/CSS/HTML/Svelte, Prettier cho Markdown/YAML trên file staged); `.husky/commit-msg` chạy `commitlint` (Conventional Commits, header ≤100, type `feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert`).
- **commitlint**: thử nhanh bằng `echo "feat(pwa): thêm tooling" | pnpm commitlint`.

### PWA

```bash
cd packages/pwa
pnpm install
pnpm dev
# mở http://localhost:5173/ để xem splash → giới thiệu → đăng nhập (/login)
# http://localhost:5173/design-system để xem Design System v2
```

Thư viện PWA đã cài theo kế hoạch kỹ thuật (§3.9): Svelte 5 + SvelteKit 3 SPA + Vite 8, Tailwind CSS v4, bits-ui, Dexie 4, `@tanstack/svelte-query`, `openapi-fetch`/`openapi-typescript`, `web-vitals`, `@vite-pwa/sveltekit`.

- Token giao diện: nguồn chuẩn `packages/pwa/DESIGN.md` → `src/lib/styles/tokens.css`; chữ dùng rem để chế độ “Chữ lớn” ×1,15 giãn toàn bộ thang chữ (`html[data-text-scale="large"]`).
- Base component: `src/lib/components` (Button, IconButton, Chip, Badge, Card, SearchField, TextField, ChatComposer, SegmentedTabs, PageHeader, BottomNav, BottomSheet, ConfirmDialog, Toast, Skeleton, EmptyState, ErrorState, VerdictCard, CountdownRing, Timeline, icon & minh họa; bổ sung FormField, TextAreaField, SelectCombobox, NumberUnitInput, DateTimePicker, TimeSlotPicker, Checkbox/Radio/Switch, OtpInput, PhoneField, ResendTimer, InlineBanner, ProgressBar, ProgressSteps, WizardStepper, ActionSheet, Accordion, Avatar, SettingRow, ShareSheet, AudioPlayer/VoiceNote, Gauge/HealthScoreGauge, LineChart/BarChart/Sparkline).
- Domain component 0-text/AI: `src/lib/features/capture` (VoiceCaptureSheet, AssistantQuestionBubble, OptionChipGroup, DraftConfirmationCard/DraftEditSheet, provenance badges, OfflineCaptureQueue…) và `src/lib/features/assistant` (AiAnswerCard, AiSources, AiProcessingSteps, SuggestedQuestionChips, ChatHistoryList); xem gallery cuối màn `/design-system`.
- Màn hình PWA (`features/onboarding`, `home`, `ai-center`, `profile`, `capture`, `diagnosis`, `farm`, …): `/` màn mở app (icon + chữ có animation, tự chuyển vào 3 trang onboarding cũ giữ lại); `/login`, `/register`; `/pending` (chờ admin kích hoạt gói: mọi màn khác chặn nếu tài khoản chưa có thuê bao đang hiệu lực); `/home` và `/home/[field]` (3 lĩnh vực trồng trọt/chăn nuôi/thủy sản, 3 khu vực Thời tiết / Nhắc chăm sóc / AI entry); `/weather` (7 ngày); `/farm` (Hồ sơ sản xuất canonical, 5 khối, kiêm hub tài khoản/cài đặt: Thông tin cá nhân/Cài đặt/Hỗ trợ/Đăng xuất); `/profile` redirect 307 → `/farm`; `/profile/info`, `/profile/settings`, `/profile/support` là màn thật; `/voice` là Trợ lý AI canonical (ghi âm/chữ/chip → `/assistant/messages`; `?q=`, `?history=1`, `?capture=1` mở chẩn đoán ảnh trong hội thoại); `/ai`, `/answer`, `/result` redirect 307 → `/voice` (giữ query); `/capture` là màn quét ảnh canonical (`?field=`, `?unitId=`, `?speciesId=`) và `/capture?case=` mở kết quả chẩn đoán thật; `/diagnosis` đã gỡ (404); `/history` là màn lịch sử; `/notifications`. Toàn bộ dùng SF Pro Display self-host trong `static/fonts/sf-pro-display/`. Đăng nhập/đăng ký vẫn gọi API thật; đăng ký dùng mặc định Hà Nội, Ba Đình (`01`/`00004`). Không còn màn/mock cho luồng hồ sơ hội thoại.
- Màn hình sản phẩm đầu tiên: `features/onboarding` (splash có CTA “Bắt đầu” và liên kết “Đăng nhập”, khi nạp: logo bung + vệt sáng + vòng sóng + halo, wordmark reveal, tagline/CTA vào theo nhịp, nền aurora trôi nhẹ; chuyển từ splash bằng fade + scale, 3 màn giới thiệu dùng minh họa WebP trượt ngang theo carousel kèm parallax, chữ dưới trồi vào theo nhịp riêng, màn cuối sang `/login`) và `features/auth` (giai đoạn đầu chỉ đăng nhập bằng tài khoản là SĐT hoặc email và mật khẩu; OTP và đăng nhập mạng xã hội chưa mở). Logo và minh họa dùng WebP/PNG tối ưu trong `static/` và `features/onboarding/assets/`.
- Trang chủ MVP và hội thoại giọng nói: `features/home` (chào theo tên; 3 khu vực: Thời tiết dùng `weatherQueryOptions` refetch 1 giờ + cache offline, Nhắc chăm sóc dùng `careTodayQueryOptions` nhóm Hôm nay/Ngày mai/Quá hạn với complete/skip/reschedule + outbox `care_task`, AI entry gửi câu hỏi → `/voice?q=<encoded>&field=`, mic → `/voice`, quét ảnh → `/capture?field=`, 3 lĩnh vực Trồng trọt/Chăn nuôi/Thủy sản; không còn khối scan/ảnh mock; BottomNav 3 mục Trang chủ `/home` / Hỏi AI `/voice` / Hồ sơ sản xuất `/farm`) và `features/ai-center` (`/voice` ghi âm thật → `POST /speech/asr/upload` → transcript đi vào Capture draft có nguồn và chỉ lưu sau xác nhận, hoặc hỏi Advisory thật + `Nghe đọc` qua `POST /speech/tts`; `?q=` gửi câu hỏi, `?history=1` mở lịch sử; thẻ PROPOSAL sửa hồ sơ hộ có diff cũ→mới, tag nguồn, `~`/`?`, sửa bằng chip/giọng, xử lý stale 409). `/farm` là Hồ sơ sản xuất canonical (5 khối, sửa hồ sơ/đơn vị, `?taskId=` highlight task, back về `/home`) kiêm hub tài khoản/cài đặt (`/profile/info|settings|support` + Đăng xuất); `/profile` chỉ redirect 307 sang `/farm`, không còn dashboard sản xuất trùng lặp. `/profile/info` đọc dữ liệu thật từ `refreshHousehold()`/`GET /households/me`, CTA “Nói để sửa thông tin” đi `/ai?q=…` (redirect 307 → `/voice?q=`) và form sửa thủ công fallback gọi `PATCH /households/me`; không còn đường mock `/voice` cho hồ sơ. `/setup` đã xoá; onboarding 5 bước/OTP giữ trong gallery `/design-system` làm fallback UI, không nối luồng chạy.
- Xác thực thật: `features/auth` gọi API qua `openapi-fetch` + token store tại `src/lib/kernel/api` (`POST /auth/register|login|refresh|logout`, `GET /auth/me`, `GET /households/me`, `PATCH /households/me/preferences`); tự refresh khi gặp 401, 401 không refresh được (kể cả retry vẫn 401) thì xoá phiên và điều về `/login`; map lỗi backend `{ code, message }` sang UI. Refresh token nằm trong cookie `HttpOnly; Secure; SameSite=Lax; Path=/api/v1/auth` (không bao giờ lưu localStorage/IndexedDB/sessionStorage); access token chỉ giữ trong memory; double-submit CSRF cookie `ng_csrf_token` (không HttpOnly) + header `X-CSRF-Token` cho `POST /auth/refresh|logout`. Khi mở lại app (kể cả từ `start_url` `/`), phiên được khôi phục bằng gọi `/auth/refresh` dựa vào cookie; nếu hợp lệ thì vào `/home`, lỗi mạng được phép thử lại; các màn nghiệp vụ yêu cầu đăng nhập; cài đặt local được scope theo `householdId`. Backend URL cấu hình qua biến public `API_BASE_URL` trong `src/env.ts` (mặc định `http://localhost:3000/api/v1`).
- Cấu trúc source chuẩn SvelteKit 3: `src/routes` chỉ compose screen từ `#lib/features/<name>`; code ngoài route nằm trong `src/lib` và import qua subpath `#lib`/`#lib/*` (không dùng `$lib`); feature nằm ở `src/lib/features/<name>` có gateway `index.ts`, copy tiếng Việt trong `constants.ts`, test trong `__test__/`; hạ tầng dùng chung ở `src/lib/kernel`, UI kit ở `src/lib/components`. Chuyển màn View Transitions nằm tại `src/lib/kernel/navigation/`; khởi tạo browser-side ở `src/hooks.client.ts`; chi tiết ở [docs/frontend-architecture.md](docs/frontend-architecture.md).
- Font SF Pro Display 400/500/600/700 self-host subset tiếng Việt/Latin trong `static/fonts/sf-pro-display`, được precache cùng app shell. Stack ưu tiên SF native (`-apple-system`, `BlinkMacSystemFont`) trên Apple rồi mới tới bản self-host; Be Vietnam Pro tạm bỏ khỏi app.
- Hành vi native PWA: `viewport-fit=cover` + safe-area (`env(safe-area-inset-*)`), icon PNG 192/512/maskable + `apple-touch-icon`, manifest `standalone`/`portrait-primary`, chặn pull-to-refresh và tap highlight, không cho chọn chữ trên nút/link, input ≥16px (tránh iOS zoom), phản hồi nhấn (`active:scale`), và nút “Cài ứng dụng” theo `beforeinstallprompt`/`appinstalled`.
- Best practices SvelteKit PWA: CTA điều hướng dùng `<a>` (`ButtonLink`) thay vì `button + goto`; `data-sveltekit-preload-code="viewport"` + `data-sveltekit-preload-data="tap"`; `$app/env` (`dev`) thay `import.meta.env`; `init()` client đồng bộ, đăng ký SW không await; `afterNavigate` gọi `registration.update()`; fallback SPA `200.html`; `+error.svelte` + `error.html`; `resolve()`/`asset()` cho đường dẫn và asset; `<title>` + meta description từng trang.
- `pnpm preview` chạy static server (`scripts/preview.mjs`) mô phỏng CDN: SPA fallback về `200.html`, cache immutable cho `_app/immutable`, để service worker cài đúng khi thử bản build.

Kiểm tra và build bản tĩnh:

```bash
pnpm check:structure  # checker kiến trúc frontend PWA
pnpm check            # svelte-check
pnpm build            # kết quả ở packages/pwa/build/
pnpm preview          # static preview tại http://127.0.0.1:4173
```

Kiểm thử tự động:

```bash
pnpm test:unit    # Vitest + Testing Library (jsdom)
pnpm exec playwright install chromium   # một lần nếu máy chưa có Chromium
pnpm test:e2e     # Playwright E2E trên static preview (Chromium mobile 390×844)
pnpm test:pwa     # chạy cả unit + e2e
```

E2E xác thực gọi backend thật: cần chạy backend (PostgreSQL đã migrate, server ở `http://127.0.0.1:3000`, `CORS_ORIGIN` gồm `http://127.0.0.1:4173`, `COOKIE_SECURE=false` khi chạy http local; production mặc định `true`) trước khi chạy `pnpm test:e2e`. Playwright build PWA với `API_BASE_URL` cùng host `http://127.0.0.1:3000/api/v1` để cookie `SameSite=Lax` + `document.cookie` CSRF hoạt động; có thể đổi bằng `E2E_API_BASE_URL`.

**Bắt buộc khi triển khai PWA/API (cookie + CSRF):** PWA và API phải cùng site (ví dụ cùng domain, khác port/subdomain vẫn được) để browser gửi cookie refresh `SameSite=Lax`; nếu API khác subdomain production, phải cấu hình cookie `Domain` dùng chung ở cấp domain cha (HTTPS + `COOKIE_SECURE=true`, `COOKIE_DOMAIN`) hoặc đặt API sau reverse proxy cùng origin. CSRF token được trả trong JSON login/refresh và khôi phục qua `GET /api/v1/auth/csrf`, nên PWA không phụ thuộc vào việc `document.cookie` đọc được cookie ở subdomain khác.

### Backend

```bash
# từ root repo — dùng chung .env với Docker Postgres và PWA
make env                     # tạo .env từ .env.example
make db-setup                # build/start Postgres + chạy Prisma migrate deploy
make seed                    # master data ban đầu: địa danh 2 cấp + tọa độ, loài, mẫu chăm sóc
make db-seed                 # danh mục mẫu, tri thức đã duyệt, user/editor/admin dev
pnpm --dir packages/server prisma:generate
pnpm --dir packages/server start:dev
# GET http://localhost:3000/health        -> {"status":"ok"}
# GET http://localhost:3000/health/ready  -> kiểm tra kết nối PostgreSQL
# Swagger UI: http://localhost:3000/api/docs
```

Build và chạy production (Docker backend + PM2 PWA):

```bash
make prod-env          # tạo .env.prod từ .env.prod.example; điền secrets/domain
make prod-setup        # build Docker images, migrate DB, seed master data, chạy backend stack
make prod-pwa-up       # build PWA bằng API_BASE_URL trong .env.prod rồi start/reload PM2 frontend
make prod-up           # các lần sau: build lại và khởi động Docker backend
make prod-migrate      # áp migration mới trong container api
make prod-seed-master
make prod-seed         # tuỳ chọn: dữ liệu mẫu + tài khoản demo
make prod-rag-ingest   # ingest rag-data/md + duyệt APPROVED + embed
make prod-rag-reindex ARGS="--dry-run"
make prod-admin-create EMAIL=admin@example.com ROLE=ADMIN
make prod-api-recreate # nạp lại .env.prod (vd. sau khi đổi QUOTA_ENFORCED)
make prod-ps
```

Kiểm tra chất lượng:

```bash
pnpm lint        # biome check --error-on-warnings .
pnpm typecheck   # tsc --noEmit -p tsconfig.build.json
pnpm test        # Vitest unit test (domain policies, không cần DB)
pnpm test:eval   # Golden eval AI-first: 6 luồng + red-team (63 case) + hồ sơ hộ + RAG 187 case + hybrid, in-memory, in metrics + gate
```

Context đã dựng theo DDD: `access-household`, `knowledge`, `advisory`, `ai-gateway`, `media-assets`, `diagnosis`, `capture`, `farm-records`, `weather`, `news`, `notifications`. Prefix API `/api/v1` (health ở `/health`, OpenAPI ở `/api/docs`). Luồng chính: `POST /auth/register|login` (set cookie refresh HttpOnly + CSRF), `POST /auth/refresh` (đọc cookie refresh + header `X-CSRF-Token`, xoay refresh token CAS theo token cũ + set cookie mới), `POST /auth/logout` (CSRF, revoke session + xoá cookie), `GET /households/me` (chủ hộ) / `PATCH /households/me` (hồ sơ hộ) và `PATCH /households/me/{profile,location,preferences,safety-profile}`, `POST /assistant/messages` (một cổng vào hội thoại: intent `onboarding_conversation`/`update_household_profile` mở draft `HOUSEHOLD_PROFILE` trên Capture session, hỏi slot theo Q_max, trả `CLARIFY`/`PROPOSAL`/`ANSWER`/`BLOCKED`), `POST /advisory/questions`, `POST /capture/sessions` → `/turns` → `/correct-field` → `/confirm`|`/cancel`, `POST /knowledge/items/:id/approve` (xếp hàng ingest bền vững; worker `knowledge.embedding.requested` chunk/embed và deactivate version cũ), `POST /knowledge/items/:id/embeddings`, `POST /knowledge/import/preview`/`POST /knowledge/import`, `POST /knowledge/embeddings/reindex` (EDITOR/ADMIN), `GET /knowledge/embeddings/status|health`, `POST /media-assets?purpose=...` (multipart), `POST /diagnosis/cases`, `GET /farm-records/...`, `GET /weather/current`, `GET /news`, `GET /notifications`. CORS chỉ cho phép `GET,POST,PATCH,DELETE,OPTIONS` và header `Content-Type, Authorization, X-CSRF-Token`, credentials true, origin lấy từ `CORS_ORIGIN`.

- **AI Gateway:** theo kiến trúc port/adapter trong [Kiến trúc AI Core](docs/ai-core-kien-truc.md). `AI_PROVIDER=local` dùng adapter tất định (LLM trích xuất từ tri thức đã duyệt, intent parser tiếng Việt cơ bản, vision trả `VISION_PROVIDER_UNAVAILABLE` để ca chẩn đoán chuyển `FAILED` thay vì bịa kết quả). Có thể đặt `AI_PROVIDER=openai-compatible` + `AI_BASE_URL`/`AI_API_KEY`, `AI_PROVIDER=deepseek` (DeepSeek `deepseek-flash` cho LLM/vision và `/v1/tools/asr` + `/v1/tools/tts` cho ASR/TTS), hoặc dùng `AI_ROUTING_JSON` để khai báo nhiều provider theo capability, fallback, timeout/dataRegion (ví dụ DeepSeek + Voyage). AI Gateway có `ModelRouter`, circuit breaker, structured-output repair 1 lần và ghi `AiCallLog`; `KnowledgeSearchService` chạy hybrid vector + lexical + RRF/rerank qua `KnowledgeSearchPort`. Trợ lý AI phân loại `mode` (`LOG/ASK/SAFETY_CHECK/PLAN/PROFILE/UNCERTAIN`) + `confidence` từ extractor: câu hỏi/xin lời khuyên (`nên`, `có nên`, `thế nào`, `?`) đi Advisory, hành động đã xảy ra (`đã`, `vừa`, `hôm qua`, `rồi`) đi Capture draft; ngưỡng `T_auto=0.85`/`T_ask=0.60` trả chip `choice: { value, label }` (`ask_question`/`capture`) khi chưa chắc hoặc câu đa ý và không tạo `CaptureSession` trước xác nhận.
- **RAG ingest/citation/eval:** `KnowledgeChunk` + `KnowledgeIngestionState`/`KnowledgeAuditLog` (migration `20261217160000_ai_core_rag`, `20261221110000_knowledge_ingestion_state`) lưu chunk/descriptor (1024 chiều, provider/model/version) và trạng thái ingest; duyệt `KnowledgeItem` upsert state `PENDING` + outbox `knowledge.embedding.requested` (không chờ embedding trong request), worker claim atomic, chunk theo `DEFAULT_KNOWLEDGE_CHUNKER_POLICY` (`version=2026.12.3`, `maxChars=900`, `maxTokens=220`, `maxChunks=200`), retry/backoff, đổi model/dimension/chunker version bắt buộc reindex `--force`; retire/version mới deactivate chunk cũ. Citation (`KnowledgeCitation`) gồm `knowledgeItemId`, `version`, `title`, `chunkId`, `kind`, `sources`, `scope`, `updatedAt`; chỉ nhận citation từ chunk `APPROVED` còn hiệu lực đã retrieve, câu trả lời nêu "Phạm vi dữ liệu", thiếu nguồn → `FALLBACK` + `UnansweredQuestion` (đã redact PII). Query embedding phải cùng model/dimension với document embedding; thiếu/cấu hình lỗi → fallback lexical, không ghi chunk giả. Không cần PostgreSQL để chạy `pnpm test:eval`: 6 spec (golden 63 case, gate proof, hồ sơ hộ eval/vectors, RAG 187 case, RAG hybrid 8 case) với gate 100% recall@5/citation precision/grounded/fallback/refusal/safety/injection/unanswered, `pnpm --dir packages/server install` trước khi chạy.
- **Trả lời dần và ra lệnh bằng lời:** `POST /assistant/messages` với `Accept: text/event-stream` trả SSE: `partial` (phần câu trả lời đã qua kiểm tra nguồn + liều), rồi `done` (response đầy đủ) hoặc `error`; không có header này thì vẫn trả JSON như cũ. Khi thẻ nháp đang mở, "đồng ý/lưu", "hủy", "không phải, …" được hiểu là xác nhận, hủy, sửa thẻ đó mà không qua LLM; câu hỏi lịch việc cũng trả lời thẳng từ dữ liệu hộ. Trợ lý chữ tắt suy luận của DeepSeek và không đọc tên thuốc, liều thuốc.
- **Hồ sơ hộ bằng hội thoại (P1–P5):** `POST /assistant/messages` là cổng vào duy nhất; `onboarding_conversation` bắt `provinceCode`+`communeCode`+`species`+`productionStart` (≥1 `PRODUCTION_UNIT`), `update_household_profile` bắt ≥1 trường thay đổi; `HOUSEHOLD_PROFILE` chỉ commit sau thẻ xác nhận trong cùng `$transaction` với Farm/Site/ProductionUnit/EventLog, idempotent theo `idempotencyKey`, outbox `capture.committed` chỉ ghi `changedFields`. `Q_max` = 3 (onboarding) / 2 (update) câu assistant/phiên, hết ngân sách thì dừng hỏi và liệt kê slot còn thiếu (`?`) — thiếu required vẫn không commit. "Để sau" ghi provenance `user_skip/deferred`, bỏ khỏi commit, không hỏi lại trong phiên. "Dùng ngay" tách khỏi Q_max: hỏi tối đa 2 câu ngữ cảnh (cây/con gì, trồng/nuôi bao lâu), trả lời từ Advisory + ngữ cảnh, không tạo Capture session/không commit. P5.2: redact PII (tên/hộ, địa chỉ, SĐT/email, nhóm cần chú ý) khi lưu `AiCallLog`/`AiAnswerLog`/`CaptureTurn`/`UnansweredQuestion`; audit actor + `policy/prompt/kb` version trên Conversation/AiAnswerLog/AiCallLog/EntityDraft/CaptureCommit; cross-household conversation/answer/session/draft/commit trả 404; `GET /households/me` chỉ chủ hộ. Chi tiết: `docs/ke-hoach-ky-thuat.md` §12–§13, `docs/runbook-rag.md`.
- **Seed dev:** tạo sẵn `0912345678` / `NomoGreen@123` (role `USER`), `editor@nomogreen.local` / `NomoGreen@123` (role `EDITOR`) và `admin@nomogreen.local` / `NomoGreen@123` (role `ADMIN`) (đổi bằng biến `SEED_*`); chỉ dùng cho môi trường dev.
- **Media:** lưu local tại `MEDIA_DIR`, kiểm tra magic bytes ảnh JPEG/PNG/WebP, signed URL HMAC ngắn hạn, TTL theo purpose.

- **Gói thuê bao & quản trị:** đăng ký xong tài khoản dừng ở `/pending` — hiển thị thông báo liên hệ quản trị viên NomoGreen (hotline) và danh sách gói để thanh toán; **không còn gói miễn phí** (migration `remove_free_plan` xoá bản ghi `FREE` nếu không có thuê bao tham chiếu, nếu có thì chuyển `RETIRED`). Admin đăng nhập riêng tại `/admin/login`, thấy người dùng mới ở đầu danh sách `/admin/households` với nhãn "Chưa kích hoạt", rồi gán gói sau khi nhận thanh toán; user bấm "Tôi đã thanh toán — Kiểm tra kích hoạt" ở `/pending` hoặc đăng nhập lại sẽ vào app. Tài khoản chưa có thuê bao đang hiệu lực (mới đăng ký hoặc hết hạn) bị chặn khỏi mọi màn app và trả về `/pending`; `/profile/plan` chỉ xem gói, lượt đã dùng và liên hệ admin. Tài khoản `EDITOR`/`ADMIN` nằm ở bảng `AdminUser` (không dùng chung bảng với nông hộ); production dừng seed nếu thiếu hoặc dùng mật khẩu mẫu, và đặt lại mật khẩu bằng `pnpm --dir packages/server admin:create --email ... --role ADMIN|EDITOR` (hỏi mật khẩu qua terminal). Bật `QUOTA_ENFORCED=true` sau khi đã tạo admin, đặt lại mật khẩu biên tập viên và cấu hình đủ ba biến `BILLING_BANK_*`; đổi `.env.prod` rồi chạy `make prod-api-recreate`.
- **Biến billing:** `QUOTA_ENFORCED` (mặc định `false`) bật hạn mức và ghi lượt; `BILLING_BANK_NAME`, `BILLING_BANK_ACCOUNT_NUMBER`, `BILLING_BANK_ACCOUNT_HOLDER` điền đủ cả ba hoặc để trống cả ba.

### Biến môi trường backend

Xem đầy đủ ở `.env.example` ở root. Nhóm chính:

| Biến                                                                              | Mặc định                                                          | Mô tả                                                                                                             |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `PORT`                                                                            | `3000`                                                            | Cổng HTTP Fastify/NestJS                                                                                          |
| `DATABASE_URL`                                                                    | `postgresql://nomo:nomo@127.0.0.1:57433/nomo_green?schema=public` | PostgreSQL cho Prisma (khớp `POSTGRES_*` của Docker DB)                                                           |
| `JWT_ACCESS_SECRET`, `JWT_ACCESS_TTL_SECONDS`, `REFRESH_TTL_DAYS`                 | secret dev, `900`, `30`                                           | Access token JWT và refresh session                                                                               |
| `COOKIE_SECURE`                                                                   | `true`                                                            | Cờ `Secure` cho cookie refresh HttpOnly + CSRF; đặt `false` khi dev/E2E trên http local                           |
| `QUOTA_ENFORCED`                                                                  | `false`                                                           | Bật hạn mức gói và ghi `UsageCharge`; `false` thì không chặn và không ghi lượt                                    |
| `BILLING_BANK_NAME`, `BILLING_BANK_ACCOUNT_NUMBER`, `BILLING_BANK_ACCOUNT_HOLDER` | (trống)                                                           | Thông tin chuyển khoản hiển thị ở `/profile/plan`; điền đủ cả ba hoặc để trống cả ba                              |
| `MEDIA_DIR`, `MEDIA_SIGNING_SECRET`, `MEDIA_*_TTL_*`                              | `./storage/media`, secret dev                                     | Lưu media local + signed URL + TTL                                                                                |
| `AI_PROVIDER`, `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL`, `AI_VISION_MODEL`         | `local`                                                           | `local` dev tất định; `deepseek` dùng DeepSeek cho LLM+vision+ASR/TTS; `openai-compatible` cần base URL + API key |
| `AI_ROUTING_JSON`                                                                 | (không đặt)                                                       | Routing động theo capability/provider/fallback; ưu tiên hơn `AI_PROVIDER`; xem `.env.example`                     |
| `WEATHER_BASE_URL`, `WEATHER_TIMEOUT_MS`, `WEATHER_REFRESH_MINUTES`               | Open-Meteo                                                        | Nguồn thời tiết và TTL snapshot                                                                                   |
| `OUTBOX_WORKER_ENABLED`, `OUTBOX_POLL_MS`, `OUTBOX_MAX_ATTEMPTS`                  | `true`, `1000`, `8`                                               | Worker outbox chạy nền trong process                                                                              |
| `CARE_REMINDER_ENABLED`, `CARE_REMINDER_POLL_SECONDS`                             | `true`, `60`                                                      | Scheduler nhắc việc chăm sóc theo giờ Việt Nam (outbox `care.task.due/overdue`)                                   |
| `CORS_ORIGIN`                                                                     | `http://localhost:5173`                                           | Danh sách origin PWA cụ thể (phân tách dấu phẩy) được phép gọi API, credentials true                              |
| `PUSH_VAPID_PUBLIC_KEY`, `PUSH_VAPID_PRIVATE_KEY`, `PUSH_VAPID_SUBJECT`           | (trống = tắt Web Push)                                            | Cặp khóa VAPID + subject `mailto:`/`https://` để gửi Web Push tới PWA đã cài; cần HTTPS khi triển khai            |

- **Web Push:** `PushSubscription` lưu theo tài khoản/hộ + endpoint thiết bị; PWA bật quyền và đăng ký ở `/profile/settings` (hoặc tự đồng bộ lại khi đăng nhập nếu đã cấp quyền), service worker `sw.js` nhận `push` và mở deep link khi bấm thông báo (`/capture?case=`, `/home?taskId=`, `/farm?taskId=`, `/notifications`). API: `GET /notifications/push/config`, `POST /notifications/push/subscribe|unsubscribe`; gửi fan-out khi outbox tạo thông báo mới, tôn trọng giờ yên lặng (trừ `SAFETY_ALERT`/`URGENT`) và tự xóa endpoint chết (404/410).
- **Care planning & reminders (#26):** module `care-planning` sở hữu `CareTemplate` (seed APPROVED rau cải/rau muống), `CarePlan` (tối đa 1 `ACTIVE`/đơn vị, không có `DRAFT`), `CareTask`; Capture intent `request_care_plan` + entity `CARE_PLAN` chỉ tạo plan/task sau `POST /capture/sessions/:id/confirm`. API: `GET /care/today`, `GET /care/plans`, `GET /care/plans/:id`, `POST /care/tasks/:id/complete|skip|reschedule`; task bón/phun/thu hoạch có `safetyRequired=true` bị chặn complete generic và chuyển hướng `record_input_application`. Notification có thêm `CARE_REMINDER`/`SAFETY_ALERT`; scheduler dedupe qua outbox + `sourceEventId` theo loại due/overdue (phát lại overdue sau due), tôn trọng `reminderEnabled` và quiet hours hộ nhưng task `safetyRequired` vẫn phát `SAFETY_ALERT` kể cả khi hộ tắt nhắc hoặc trong giờ yên tĩnh.

## Quy ước phát triển

- Mỗi package có `package.json` và lockfile riêng (`packages/pwa`, `packages/server`).
- PWA tuân thủ [kiến trúc frontend](docs/frontend-architecture.md) theo chuẩn SvelteKit 3: route chỉ trong `src/routes`, code dùng chung trong `src/lib` import qua `#lib`, feature chỉ public qua `#lib/features/<name>`, UI copy trong `constants.ts`, unit test trong `__test__/`, không dùng native form control/picker ngoài UI kit. Chạy `pnpm check:structure` khi thêm/đổi feature.
- Thay đổi hành vi nghiệp vụ phải đối chiếu [phân tích nghiệp vụ](docs/phan-tich-nghiep-vu.md) và cập nhật [kế hoạch kỹ thuật](docs/ke-hoach-ky-thuat.md) khi hợp đồng/API/tham số thay đổi.
- Giữ đúng phạm vi MVP R1: cây trồng, gà, nhật ký, nhắc việc, thu hoạch và luồng hội thoại 0-text; các phần ao/cá, chi phí/kho, cộng đồng để sau theo lộ trình (ẩn khỏi điều hướng/màn chính, không để link chết).
- Với thay đổi giao diện PWA, dùng token trong `packages/pwa/DESIGN.md` và kiểm chứng bằng `pnpm check`, `pnpm build`, sau đó mở `pnpm preview` trên trình duyệt.
