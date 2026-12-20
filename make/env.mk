##@ Environment — root .env shared by Docker Postgres, host API and host PWA

.PHONY: env
env: ## Create .env from .env.example when missing
	@if [ ! -f $(ENV_FILE) ]; then \
		cp $(ENV_EXAMPLE) $(ENV_FILE); \
		echo "[make] Created $(ENV_FILE)"; \
	fi
	@echo "[make] $(ENV_FILE) ready"
