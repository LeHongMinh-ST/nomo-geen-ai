##@ Production — Docker backend (Postgres, VieNeu-TTS, API) + PM2 PWA frontend

PROD_ENV_FILE ?= .env.prod
PROD_ENV_EXAMPLE := .env.prod.example
PROD_COMPOSE := $(COMPOSE) --env-file $(PROD_ENV_FILE) -f compose.prod.yml

.PHONY: prod-env prod-check prod-build prod-up prod-setup prod-migrate prod-seed-master prod-seed prod-admin-create prod-rag-sample prod-rag-ingest prod-rag-reindex prod-pwa-build prod-pwa-up prod-pwa-logs prod-pwa-stop prod-psql prod-ps prod-logs prod-restart prod-api-recreate prod-down prod-down-v

prod-env: ## Create .env.prod from .env.prod.example when missing
	@if [ ! -f $(PROD_ENV_FILE) ]; then \
		cp $(PROD_ENV_EXAMPLE) $(PROD_ENV_FILE); \
		chmod 600 $(PROD_ENV_FILE); \
		echo "[make] Created $(PROD_ENV_FILE) from $(PROD_ENV_EXAMPLE); edit secrets/domains first."; \
	fi
	@echo "[make] $(PROD_ENV_FILE) ready"

prod-check: prod-env ## Validate .env.prod has no placeholder secrets, API_BASE_URL and compose config
	@if grep -qE '^[[:space:]]*[A-Za-z_][A-Za-z0-9_]*=.*change-me-' $(PROD_ENV_FILE); then \
		echo "[make] $(PROD_ENV_FILE) still contains change-me-* placeholders; edit it first."; \
		exit 1; \
	fi
	@if ! grep -qE '^API_BASE_URL=.+' $(PROD_ENV_FILE); then \
		echo "[make] $(PROD_ENV_FILE) is missing API_BASE_URL."; \
		exit 1; \
	fi
	@$(PROD_COMPOSE) config -q

prod-build: prod-check ## Build production Docker images (Postgres, VieNeu-TTS, API)
	$(PROD_COMPOSE) build

prod-up: prod-check ## Build if needed, start the Docker backend stack and wait for health
	$(PROD_COMPOSE) up -d --build --wait

prod-setup: prod-check ## First deploy: build Docker stack, migrate DB, seed master data, start API stack
	$(PROD_COMPOSE) build
	$(PROD_COMPOSE) up -d --wait postgres
	$(PROD_COMPOSE) run --rm --no-deps api pnpm exec prisma migrate deploy
	$(PROD_COMPOSE) run --rm --no-deps api pnpm run prisma:seed:master
	$(PROD_COMPOSE) up -d --wait

prod-migrate: prod-check ## Apply pending Prisma migrations in the api container
	@$(PROD_COMPOSE) up -d --wait postgres
	$(PROD_COMPOSE) run --rm --no-deps api pnpm exec prisma migrate deploy

prod-seed-master: prod-check ## Seed initial master data: admin units/locations, species, care templates (idempotent)
	@$(PROD_COMPOSE) up -d --wait postgres
	$(PROD_COMPOSE) run --rm --no-deps api pnpm run prisma:seed:master

prod-seed: prod-check ## Seed sample catalog, knowledge and demo accounts (optional, idempotent)
	@$(PROD_COMPOSE) up -d --wait postgres
	$(PROD_COMPOSE) run --rm --no-deps api pnpm run prisma:seed

prod-admin-create: prod-check ## Create/reset an admin: make prod-admin-create EMAIL=... ROLE=ADMIN|EDITOR
	@test -n "$(EMAIL)" -a -n "$(ROLE)" || { echo "[make] Cần EMAIL=... ROLE=ADMIN|EDITOR"; exit 1; }
	@$(PROD_COMPOSE) up -d --wait postgres
	$(PROD_COMPOSE) run --rm api pnpm admin:create --email "$(EMAIL)" --role "$(ROLE)"

prod-rag-sample: prod-check ## Seed sample RAG knowledge items; pass ARGS="--approve" to approve and queue embedding
	@$(PROD_COMPOSE) up -d --wait postgres
	$(PROD_COMPOSE) run --rm --no-deps api pnpm run rag:sample -- $(ARGS)

prod-rag-ingest: prod-check ## Ingest rag-data/md, approve and embed (default ARGS="--approve --embed"; use ARGS="--dry-run" to validate)
	@$(PROD_COMPOSE) up -d --wait postgres
	@args="$(ARGS)"; [ -n "$$args" ] || args="--approve --embed"; \
	$(PROD_COMPOSE) run --rm --no-deps api pnpm run rag:ingest-data -- $$args

prod-rag-reindex: prod-check ## Reindex RAG embeddings; e.g. make prod-rag-reindex ARGS="--dry-run --limit 100 --json"
	@$(PROD_COMPOSE) up -d --wait postgres
	$(PROD_COMPOSE) run --rm --no-deps api pnpm run rag:reindex -- $(ARGS)

prod-pwa-build: prod-check ## Build the static PWA on the host using API_BASE_URL from .env.prod
	@test -d packages/pwa/node_modules || pnpm --dir packages/pwa install --frozen-lockfile
	set -a; source $(CURDIR)/$(PROD_ENV_FILE); set +a; pnpm --dir packages/pwa run build

prod-pwa-up: prod-pwa-build ## Build PWA and start/reload the PM2 frontend (nomogreen-frontend)
	@command -v pm2 >/dev/null 2>&1 || { echo "[make] pm2 not found: npm install -g pm2"; exit 1; }
	pm2 startOrReload ecosystem.config.cjs --only nomogreen-frontend --update-env
	pm2 save

prod-pwa-logs: prod-check ## Follow logs of the PM2 PWA frontend
	pm2 logs nomogreen-frontend --lines 100

prod-pwa-stop: prod-check ## Stop the PM2 PWA frontend
	pm2 stop nomogreen-frontend

prod-psql: prod-check ## Open psql inside the production Postgres container
	$(PROD_COMPOSE) exec postgres sh -c 'psql -U "$$POSTGRES_USER" -d "$$POSTGRES_DB"'

prod-ps: prod-check ## Show production service status
	$(PROD_COMPOSE) ps

prod-logs: prod-check ## Follow production logs; pass SERVICE=api to focus one service
	$(PROD_COMPOSE) logs -f --tail=100 $(SERVICE)

prod-restart: prod-check ## Restart production services; pass SERVICE=api to restart one
	$(PROD_COMPOSE) restart $(SERVICE)

prod-api-recreate: prod-check ## Recreate the API container to load .env.prod again (e.g. QUOTA_ENFORCED)
	$(PROD_COMPOSE) up -d --no-build --force-recreate --wait api

prod-down: prod-check ## Stop production stack (volumes and media kept)
	$(PROD_COMPOSE) down

prod-down-v: prod-check ## Stop production stack and delete Postgres/TTS/media volumes (CONFIRM=yes)
	@if [ "$(CONFIRM)" != "yes" ]; then \
		echo "[make] REFUSING: this deletes postgres_data_prod, vieneu_models_prod, phowhisper_models_prod and media_data_prod."; \
		echo "        Re-run with CONFIRM=yes."; \
		exit 1; \
	fi
	$(PROD_COMPOSE) down -v
