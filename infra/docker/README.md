# Docker infra — local dev + production

`infra/compose.yml` is the local development stack: **PostgreSQL 16 + pgvector**
in Docker (with an optional `tts` profile for VieNeu-TTS). The API
(`packages/server`) and PWA (`packages/pwa`) run directly on the host so their
native watch/HMR workflows stay unchanged (`pnpm start:dev`, `pnpm dev`).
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

Default endpoints:

| Component  | URL / address                              |
| ---------- | ------------------------------------------ |
| PWA        | http://localhost:5173                      |
| API health | http://localhost:3000/health/ready         |
| Swagger    | http://localhost:3000/api/docs             |
| PostgreSQL | 127.0.0.1:57433 (`nomo-green-ai-postgres`) |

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

Postgres is published on `127.0.0.1` only. For production, use a managed or
separately hosted PostgreSQL 16+ with `vector` and `pg_trgm`, run the API/PWA
on the host behind a TLS reverse proxy sharing host/site (cookie + CSRF),
and set `COOKIE_SECURE=true` with production `CORS_ORIGIN` / `API_BASE_URL`.

## Production stack (Docker infra + host PM2 app)

Files:

- `compose.prod.yml` — PostgreSQL 16 + pgvector and VieNeu-TTS v3 Nano, both published on `127.0.0.1` only.
- `.env.prod.example` — production template; copy to `.env.prod` and replace every `change-me-*` value (`.env.prod` is gitignored).
- `ecosystem.config.cjs` — PM2 processes on the host: `nomogreen-backend` on port **8005** and `nomogreen-frontend` on port **3005**.

```bash
cp .env.prod.example .env.prod
# Edit .env.prod: secrets, POSTGRES_PASSWORD == DATABASE_URL password,
# VIENEU_LOCAL_API_KEY == VIENEU_API_KEY, API_BASE_URL, CORS_ORIGIN.

docker compose --env-file .env.prod -f compose.prod.yml up -d --build --wait
docker compose --env-file .env.prod -f compose.prod.yml ps

set -a; source .env.prod; set +a
pnpm --dir packages/server prisma:deploy
# First deploy only: seed master units/species/care templates.
pnpm --dir packages/server prisma:seed:master
mkdir -p packages/server/storage/media

pnpm --dir packages/server run build
pnpm --dir packages/pwa run build  # embeds API_BASE_URL at build time
npm install -g pm2
pm2 startOrReload ecosystem.config.cjs --update-env
pm2 save
```

Check:

```bash
curl -fsS http://127.0.0.1:8005/health/ready
curl -fsSI http://127.0.0.1:3005/
curl -fsS http://127.0.0.1:8130/health
```

Notes:

- The first `vieneu-tts` start downloads model weights into the `vieneu_models_prod` volume and can take several minutes; `docker compose logs -f vieneu-tts` shows progress.
- `API_BASE_URL` is baked into the static PWA at build time. Rebuild the PWA and reload `nomogreen-frontend` whenever the public API URL/port changes.
- If the frontend or API is exposed on a public domain, put TLS/reverse proxy in front, set `COOKIE_SECURE=true`, and set `CORS_ORIGIN` to the exact frontend origin. Keep PWA and API on the same site/domain when possible so auth cookies + CSRF work.
- `packages/server/storage/media` is on the host (not a Docker volume in `compose.prod.yml`); back it up with the database. Media storage can be moved to a dedicated volume if you later containerize the API.
- The backend uses `MEDIA_DIR=./storage/media` relative to `packages/server`; keep the PM2 `cwd` (`packages/server`) unchanged.
- To stop production infra: `docker compose --env-file .env.prod -f compose.prod.yml down` (volumes are kept).
