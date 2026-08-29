# Self-hosted, zero-knowledge password manager.
# Everything runs on the loopback interface of this machine only.

SHELL := /bin/sh
COMPOSE := docker compose

.DEFAULT_GOAL := help
.PHONY: help init up down restart build rebuild logs ps test test-api test-web \
        backup restore reset shell-api shell-web

help: ## Show this help
	@grep -hE '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) \
		| awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[1m%-12s\033[0m %s\n", $$1, $$2}'

init: ## Generate .env with fresh random secrets (run once)
	@./scripts/init.sh

up: ## Build if needed and start the stack on http://127.0.0.1:8080
	@test -f .env || { echo "No .env found. Run 'make init' first."; exit 1; }
	$(COMPOSE) up -d --build
	@echo "Vault is at http://127.0.0.1:8080"

down: ## Stop the stack (data is kept)
	$(COMPOSE) down

restart: ## Restart both services
	$(COMPOSE) restart

build: ## Build the images without starting anything
	$(COMPOSE) build

rebuild: ## Rebuild both images from scratch
	$(COMPOSE) build --no-cache

logs: ## Follow logs from both services
	$(COMPOSE) logs -f --tail 100

ps: ## Show service status
	$(COMPOSE) ps

test: test-api test-web ## Run every test suite

test-api: ## Run the backend test suite in a container
	docker build --target test -t passwordmanager-api:test ./api
	docker run --rm passwordmanager-api:test

test-web: ## Run the frontend test suite in a container
	docker build --target test -t passwordmanager-web:test ./web
	docker run --rm passwordmanager-web:test

backup: ## Snapshot the encrypted database into ./backups
	@./scripts/backup.sh

restore: ## Restore a snapshot: make restore FILE=backups/vault-....tar.gz
	@test -n "$(FILE)" || { echo "usage: make restore FILE=backups/vault-....tar.gz"; exit 1; }
	@./scripts/restore.sh "$(FILE)"

reset: ## Delete ALL vault data and start over (irreversible)
	@echo "This deletes the database volume and every stored item."
	@printf "Type 'reset' to confirm: " && read answer && [ "$$answer" = "reset" ]
	$(COMPOSE) down -v
	@echo "Volume removed. Run 'make up' for a fresh vault."

shell-api: ## Open a shell in the running api container
	$(COMPOSE) exec api sh

shell-web: ## Open a shell in the running web container
	$(COMPOSE) exec web sh
