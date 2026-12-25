# Docker infra — local dev + production

`infra/compose.yml` is the local development stack: **PostgreSQL 16 + pgvector**
in Docker (with optional `tts` and `stt` profiles for local VieNeu-TTS and
PhoWhisper-medium). The API (`packages/server`) and PWA (`packages/pwa`) run
directly on the host so their native watch/HMR workflows stay unchanged
(`pnpm start:dev`, `pnpm dev`).
Every `make` target runs Compose with `--project-directory .`, so `.env` and
paths resolve from the repo root.

## Layout

| Path                  | Purpose                                        |
| --------------------- | ---------------------------------------------- |
| `compose.yml`         | Single `postgres` service bound to 127.0.0.1   |
| `postgres/Dockerfile` | PostgreSQL 16 Alpine with pgvector compiled in |

There is no app container, Redis or MinIO: the outbox worker runs in process
and media is stored on the host filesystem (`MEDIA_DIR`, relative to
`packages/server`).

## Quick start

```bash
make env          # copy .env.example to .env
make db-setup     # build/start Postgres, wait healthy, run Prisma migrate deploy
make seed         # initial master data: 2-level admin units + coordinates, species, care templates
make db-seed      # optional: sample knowledge, catalog, user/editor/admin accounts

# Terminal 1
pnpm --dir packages/server start:dev

# Terminal 2
pnpm --dir packages/pwa dev
```

### Local PhoWhisper-medium STT

Start the CPU OpenAI-compatible STT container when the API should use local
`speech.asr` (default port `8132`, model `qbsmlabs/PhoWhisper-medium`, the public
CTranslate2 conversion of VinAI's `vinai/PhoWhisper-medium`). `HF_TOKEN` is
optional and only needed when overriding to a gated/private model:

```bash
docker compose --project-directory . -f infra/compose.yml --profile stt up -d --wait
curl -fsS http://127.0.0.1:8132/health
```

The first start downloads model weights into the `phowhisper_models` volume.
Route `speech.asr` to provider `pho-whisper` via `AI_ROUTING_JSON`; the
OpenAI-compatible adapter sends `language=vi`. Keep `PHO_WHISPER_BASE_URL` on
`http://127.0.0.1:8132/v1` when the host API runs, or
`http://phowhisper-stt:8000/v1` inside Compose. Stop with
`docker compose --project-directory . -f infra/compose.yml --profile stt down`.

Default endpoints:

| Component                      | URL / address                              |
| ------------------------------ | ------------------------------------------ |
| PWA                            | http://localhost:5173                      |
| API health                     | http://localhost:3000/health/ready         |
| Swagger                        | http://localhost:3000/api/docs             |
| PostgreSQL                     | 127.0.0.1:57433 (`nomo-green-ai-postgres`) |
| PhoWhisper STT (profile `stt`) | http://127.0.0.1:8132/health               |

`.env` at the repo root is shared by all three: Compose reads the `POSTGRES_*`
and `POSTGRES_PORT` values, the NestJS server loads it via `ConfigModule`,
and Vite loads it via `envDir` for `API_BASE_URL`. Keep `DATABASE_URL` in sync
with `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_PORT` and `POSTGRES_DB`;
`API_BASE_URL` must point at the same port as `PORT`; `CORS_ORIGIN` must
include the PWA origin (port 5173 for dev, 4173 for preview/E2E).

## Make targets

| Target                        | Action                                                                   |
| ----------------------------- | ------------------------------------------------------------------------ |
| `make env`                    | Create `.env` from `.env.example` when missing                           |
| `make db-up`                  | Start Postgres and wait until healthy                                    |
| `make db-setup`               | `db-up` + `db-deploy`                                                    |
| `make db-build`               | Build the Postgres image                                                 |
| `make db-down`                | Stop Postgres (data volume kept)                                         |
| `make db-down-v`              | Stop Postgres and delete its data volume                                 |
| `make db-restart`             | Restart Postgres                                                         |
| `make db-ps` / `make db-logs` | Container status / follow logs                                           |
| `make db-deploy`              | Run `prisma migrate deploy` from the host                                |
| `make db-migrate NAME=<name>` | Create and apply a Prisma migration from the host                        |
| `make db-generate`            | Regenerate the Prisma client                                             |
| `make db-seed-master`         | Seed initial master data: admin units/locations, species, care templates |
| `make db-seed`                | Seed sample catalog, knowledge and user/editor/admin accounts            |
| `make db-psql`                | Open `psql` inside the container                                         |
| `make db-studio`              | Open Prisma Studio on the host against 127.0.0.1                         |
| `make db-reset CONFIRM=yes`   | Drop/recreate the database, then migrate (all data is lost)              |

Short aliases: `make up`, `down`, `down-v`, `restart`, `ps`, `logs`, `setup`,
`deploy`, `migrate`, `seed`, `psql`, `studio`, `reset` (`seed` runs
`db-seed-master`). Run `make` with no target for the full grouped list,
including quality targets.

`db-deploy`, `db-migrate`, `db-seed-master`, `db-seed` and `db-studio` source
the root `.env` before calling Prisma from `packages/server`, so the host CLI
uses the same connection string as the running API. Prisma migrations/seed run
on the host (not in a container); Postgres must be up (`make db-up`).

## Data and reset

Postgres data lives in the named volume `postgres_data`. `make db-down` keeps
it; `make db-down-v` removes it; `make db-reset CONFIRM=yes` drops the logical
database while the container stays up and then re-runs migrations. Stop host
API processes before a reset if you do not want them holding stale pooled
connections.

Postgres is published on `127.0.0.1` only. In production, PostgreSQL, VieNeu-TTS
and the API run in Docker Compose while the PWA is served by PM2 on the host;
Cloudflare Tunnel on the host points at the published loopback ports.

## Production stack (Docker backend + PM2 PWA frontend)

Files:

- `compose.prod.yml` — PostgreSQL 16 + pgvector, VieNeu-TTS v3 Nano, PhoWhisper-medium STT and NestJS API. Only loopback ports are published (`127.0.0.1:${POSTGRES_PORT}`, `:${VIENEU_TTS_PORT}`, `:${PHO_WHISPER_PORT}`, `:${PORT}`).
- `packages/server/Dockerfile` — API runtime image (Prisma CLI + `tsx` included for migrations/seeds/RAG scripts).
- `ecosystem.config.cjs` — PM2 app `nomogreen-frontend` serving `packages/pwa/build` via `scripts/preview.mjs` on `FRONTEND_HOST:FRONTEND_PORT` (default `127.0.0.1:3005`).
- `.env.prod.example` — production template; copy to `.env.prod` and replace every `change-me-*` value (`.env.prod` is gitignored).
- `make/prod.mk` — `make prod-*` lifecycle and data-setup targets.

Host prerequisites for the PWA frontend: Node.js ≥ 22.17, pnpm 12 and PM2 (`npm install -g pm2`). The API, Postgres and TTS run in Docker.

Quick start (first deploy):

```bash
make prod-env          # copies .env.prod.example -> .env.prod (chmod 600)
# edit .env.prod: secrets, POSTGRES_* / VIENEU_* keys, API_BASE_URL, CORS_ORIGIN,
# COOKIE_SECURE=true, COOKIE_DOMAIN when PWA/API use different subdomains.

make prod-setup        # Docker: build, start Postgres, migrate, seed master, start backend stack
make prod-pwa-up       # host: build PWA with API_BASE_URL and start/reload PM2 frontend
make prod-ps           # Docker service state
```

`prod-setup` runs `prisma migrate deploy` and `prisma:seed:master` inside the
API image before starting the backend stack. For later releases:

```bash
git pull --ff-only
make prod-build        # rebuild Docker backend images
make prod-migrate      # apply pending migrations
make prod-up           # start/refresh Docker backend stack and wait for health
make prod-pwa-up       # rebuild PWA and reload PM2 frontend
```

Data setup commands:

| Target                                   | Action                                                                                                                                                                                                                |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `make prod-migrate`                      | Apply pending Prisma migrations in the API image.                                                                                                                                                                     |
| `make prod-seed-master`                  | Seed master data: admin units/locations, species, care templates (required, idempotent).                                                                                                                              |
| `make prod-seed`                         | Optional sample catalog/knowledge and demo accounts (dev-style seed, idempotent).                                                                                                                                     |
| `make prod-rag-sample ARGS="--approve"`  | Seed sample RAG knowledge items; `--approve` queues embedding ingestion.                                                                                                                                              |
| `make prod-rag-ingest`                   | Ingest `rag-data/md` (mounted read-only into the API container), approve and embed synchronously. Defaults to `--approve --embed`; use `ARGS="--dry-run"` to validate only or `ARGS="--approve"` to queue via outbox. |
| `make prod-rag-reindex ARGS="--dry-run"` | Backfill/reindex RAG embeddings; remove `--dry-run` to run (see `docs/runbook-rag.md`).                                                                                                                               |
| `make prod-psql`                         | Open `psql` inside the production Postgres container.                                                                                                                                                                 |

Frontend (PM2) commands:

| Target                | Action                                                                             |
| --------------------- | ---------------------------------------------------------------------------------- |
| `make prod-pwa-build` | Build static PWA on the host using `API_BASE_URL` from `.env.prod`.                |
| `make prod-pwa-up`    | Build PWA then `pm2 startOrReload ecosystem.config.cjs --only nomogreen-frontend`. |
| `make prod-pwa-logs`  | Follow `nomogreen-frontend` PM2 logs.                                              |
| `make prod-pwa-stop`  | Stop the `nomogreen-frontend` PM2 app.                                             |

Docker stack lifecycle:

| Target                                        | Action                                                          |
| --------------------------------------------- | --------------------------------------------------------------- |
| `make prod-up`                                | Build if needed and start the backend stack with `--wait`.      |
| `make prod-down`                              | Stop the stack; Postgres, TTS model and media volumes are kept. |
| `make prod-down-v CONFIRM=yes`                | Stop and delete all production volumes (destructive).           |
| `make prod-ps` / `make prod-logs SERVICE=api` | Service status / follow logs.                                   |
| `make prod-restart SERVICE=api`               | Restart one service or the whole stack.                         |

### Billing, quota và tài khoản admin

Thứ tự phát hành an toàn:

1. Chạy `make prod-migrate` và `make prod-up` với `QUOTA_ENFORCED=false` (mặc định); kiểm tra `GET /api/v1/billing/me` trả `enforced: false`.
2. Tạo hoặc đặt lại mật khẩu admin biên tập: `make prod-admin-create EMAIL=admin@example.com ROLE=ADMIN` (và `ROLE=EDITOR` cho từng biên tập viên). Lệnh hỏi mật khẩu hai lần qua terminal và thu hồi mọi phiên cũ; bản ghi `Account.role=EDITOR/ADMIN` cũ đã chép sang `AdminUser` ở trạng thái khoá cho tới khi chạy bước này.
3. Điền đủ `BILLING_BANK_NAME`, `BILLING_BANK_ACCOUNT_NUMBER`, `BILLING_BANK_ACCOUNT_HOLDER` trong `.env.prod`; kiểm tra `/admin/login`, `/admin`, `/profile/plan`.
4. Bật `QUOTA_ENFORCED=true` trong `.env.prod` rồi chạy `make prod-api-recreate` để container API đọc lại biến. `make prod-restart` **không** nạp lại `.env.prod`. Kiểm tra lại `GET /api/v1/billing/me` trả `enforced: true`.
5. Khi có sự cố: đặt `QUOTA_ENFORCED=false` rồi chạy `make prod-api-recreate`; hạn mức ngừng chặn và ngừng ghi lượt mới.

`make prod-seed` dừng nếu `NODE_ENV=production` và thiếu một trong `SEED_USER_PASSWORD`, `SEED_EDITOR_PASSWORD`, `SEED_ADMIN_PASSWORD`, ngắn hơn 12 ký tự hoặc bằng mật khẩu mẫu. Chỉ dùng `make prod-seed` cho dữ liệu mẫu; tài khoản vận hành nên tạo bằng `make prod-admin-create`.

Check:

```bash
curl -fsS http://127.0.0.1:8005/health/ready
curl -fsSI http://127.0.0.1:3005/
curl -fsS http://127.0.0.1:8131/health
curl -fsS http://127.0.0.1:8133/health
```

Notes:

- The first `vieneu-tts` and `phowhisper-stt` start downloads model weights into the `vieneu_models_prod` / `phowhisper_models_prod` volumes and can take several minutes; `make prod-logs SERVICE=vieneu-tts` or `SERVICE=phowhisper-stt` shows progress.
- `API_BASE_URL` is baked into the static PWA at build time on the host. Change it in `.env.prod` and run `make prod-pwa-up` whenever the public API URL changes.
- `ecosystem.config.cjs` reads `.env.prod`; set `FRONTEND_HOST=127.0.0.1` when Cloudflare Tunnel runs on the same host (use `0.0.0.0` only if the tunnel runs elsewhere).
- For `store.nomo.vn` (PWA) + `api-store.nomo.vn` (API), set `API_BASE_URL=https://api-store.nomo.vn/api/v1`, `CORS_ORIGIN=https://store.nomo.vn`, `COOKIE_SECURE=true` and `COOKIE_DOMAIN=.nomo.vn`. Route `cloudflared` hostnames to `127.0.0.1:3005` and `127.0.0.1:8005`.
- `api` uses the Compose service names `postgres:5432`, `vieneu-tts:8000` and `phowhisper-stt:8000`; `.env.prod` values are overridden inside Compose. `./rag-data` is mounted read-only at `/app/rag-data` for `make prod-rag-ingest`.
- Run `make prod-build` after pulling code that adds/changes CLI scripts before `make prod-rag-ingest` or `make prod-rag-reindex`.
- Postgres data (`postgres_data_prod`), TTS/STT weights (`vieneu_models_prod`, `phowhisper_models_prod`) and uploaded media (`media_data_prod`) are named volumes; back them up with `pg_dump`/volume snapshots.
- To stop production backend: `make prod-down` (volumes are kept). Use `make prod-pwa-stop` for the PM2 frontend.
