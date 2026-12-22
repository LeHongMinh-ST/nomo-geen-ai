# NomoGreen AI — make interface: dev db-<action>, prod-<action> deployment, host quality checks.
# Run `make` with no target to list every target, grouped.
# Dev API/PWA run on the host (`pnpm --dir packages/server start:dev`, `pnpm --dir packages/pwa dev`).

SHELL := /bin/bash
.DEFAULT_GOAL := help

COMPOSE := docker compose --project-directory .

ENV_FILE := .env
ENV_EXAMPLE := .env.example

include make/env.mk make/db.mk make/prod.mk make/quality.mk make/compat.mk
