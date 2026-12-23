##@ Quality — on the host, through the package managers (no stack needed)

.PHONY: help lint lint-fix format typecheck test test-pwa test-server test-eval test-injection test-e2e build verify
help: ## List every target by group (default)
	@awk 'BEGIN {FS = ":.*## "} \
	  /^##@ / {printf "\n%s\n", substr($$0, 5); next} \
	  /^[a-z][a-z0-9-]*:.*## / {printf "  \033[36m%-28s\033[0m %s\n", $$1, $$2}' \
	  $(filter %Makefile %.mk,$(MAKEFILE_LIST))

lint: ## Biome in every package + Prettier Markdown/YAML + structure checker
	pnpm run lint

lint-fix: ## Autofix lint/format across packages and root tools
	pnpm run lint:fix

format: ## Format the repo (Biome for code/JSON/CSS, Prettier for Markdown/YAML)
	pnpm run format

typecheck: ## svelte-check PWA + tsc server
	pnpm run typecheck

test: ## Every package's unit suite (PWA + server)
	pnpm run test

test-pwa: ## PWA unit tests only
	pnpm run test:pwa

test-server: ## Server unit tests only
	pnpm run test:server

test-eval: ## Golden evaluation AI-first (in-memory)
	pnpm run test:eval

test-injection: ## Prompt injection attacks on the live AI provider (needs its API key)
	pnpm --dir packages/server run test:injection

test-e2e: ## PWA E2E against the running host backend: make test-e2e FILES="tests/e2e/onboarding-login.spec.ts"
	@port=$$(grep -E '^PORT=' $(ENV_FILE) 2>/dev/null | tail -1 | cut -d= -f2-); \
	port=$${port:-3000}; \
	E2E_API_BASE_URL="$${E2E_API_BASE_URL:-http://127.0.0.1:$$port/api/v1}" \
		pnpm --dir packages/pwa exec playwright test $(FILES)

build: ## Production build of PWA and server on the host (not images)
	pnpm --dir packages/pwa run build && pnpm --dir packages/server run build

verify: format lint typecheck test ## Full gate before pushing
