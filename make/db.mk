##@ Database — Postgres 16 + pgvector in Docker (API/PWA run on the host)

DB_COMPOSE = $(COMPOSE) -f infra/compose.yml

.PHONY: db-build db-up db-down db-down-v db-restart db-ps db-logs db-setup db-deploy db-migrate db-generate db-seed-master db-seed db-rag-ingest db-psql db-studio db-reset

db-build: env ## Build the Postgres 16 + pgvector image
	$(DB_COMPOSE) build postgres

db-up: env ## Build if needed, start Postgres and wait until healthy
	$(DB_COMPOSE) up -d --wait postgres
	@echo ""
	@db=$$(grep -E '^POSTGRES_PORT=' $(ENV_FILE) 2>/dev/null | tail -1 | cut -d= -f2-); \
	echo "Postgres -> 127.0.0.1:$${db:-57433} (database: $$(grep -E '^POSTGRES_DB=' $(ENV_FILE) | tail -1 | cut -d= -f2-))"
	@echo "API      -> pnpm --dir packages/server start:dev (http://localhost:3000)"
	@echo "PWA      -> pnpm --dir packages/pwa dev            (http://localhost:5173)"

db-down: ## Stop Postgres (data volume kept)
	$(DB_COMPOSE) down

db-down-v: ## Stop Postgres and delete its data volume (all data is lost)
	$(DB_COMPOSE) down -v

db-restart: env ## Restart the Postgres container
	$(DB_COMPOSE) restart postgres

db-ps: ## Status of the Postgres container
	$(DB_COMPOSE) ps postgres

db-logs: ## Follow Postgres logs
	$(DB_COMPOSE) logs -f --tail=100 postgres

db-setup: db-up ## Start Postgres and apply pending Prisma migrations
	@$(MAKE) --no-print-directory db-deploy

db-deploy: env ## Apply pending Prisma migrations (prisma migrate deploy) from the host
	set -a; source $(CURDIR)/$(ENV_FILE); set +a; cd packages/server && pnpm prisma:deploy

# NAME reaches the recipe through the environment, never spliced into its text.
db-migrate: export MIGRATION_NAME := $(value NAME)
db-migrate: env ## Create and apply a migration: make db-migrate NAME=<snake_name>
	@case "$$MIGRATION_NAME" in ''|*[!a-z0-9_]*) echo "Usage: make db-migrate NAME=<snake_name>"; exit 1;; esac
	set -a; source $(CURDIR)/$(ENV_FILE); set +a; cd packages/server && pnpm exec prisma migrate dev --name "$$MIGRATION_NAME"

db-generate: ## Regenerate the Prisma client after a schema change
	pnpm --dir packages/server run prisma:generate

db-seed-master: env ## Seed initial master data: admin units/locations, species, care templates (idempotent)
	set -a; source $(CURDIR)/$(ENV_FILE); set +a; cd packages/server && pnpm prisma:seed:master

db-seed: env ## Seed sample catalog, knowledge and editor/admin dev accounts (idempotent)
	set -a; source $(CURDIR)/$(ENV_FILE); set +a; cd packages/server && pnpm prisma:seed

db-rag-ingest: env ## Ingest rag-data/md on host and embed (default ARGS="--approve --embed"; ARGS="--dry-run" to validate)
	set -a; source $(CURDIR)/$(ENV_FILE); set +a; cd packages/server && \
	args="$(ARGS)"; [ -n "$$args" ] || args="--approve --embed"; pnpm rag:ingest-data -- $$args

db-psql: env ## Open psql in the Postgres container
	$(DB_COMPOSE) exec postgres sh -c 'psql -U "$$POSTGRES_USER" -d "$$POSTGRES_DB"'

db-studio: env ## Open Prisma Studio on the host against the dev database
	set -a; source $(CURDIR)/$(ENV_FILE); set +a; cd packages/server && pnpm exec prisma studio

db-reset: env ## Drop and recreate the dev database, then migrate (CONFIRM=yes; all data is lost)
	@if [ "$(CONFIRM)" != "yes" ]; then \
		echo "[make] REFUSING: this DROPS the dev database and loses its data."; \
		echo "        Re-run with CONFIRM=yes."; \
		exit 1; \
	fi
	$(DB_COMPOSE) exec -T postgres sh -c 'psql -v ON_ERROR_STOP=1 -U "$$POSTGRES_USER" -d postgres -c "DROP DATABASE IF EXISTS \"$$POSTGRES_DB\" WITH (FORCE)" -c "CREATE DATABASE \"$$POSTGRES_DB\""'
	@$(MAKE) --no-print-directory db-deploy
	@echo "[make] Dev database reset and migrated (empty; seed master with: make seed, or demo data with: make db-seed)"
