ifeq ($(OS),Windows_NT)
SHELL := cmd.exe
.SHELLFLAGS := /C
endif

.PHONY: dev test lint format api-types seed seed-reset build

dev:
	python scripts/dev.py

test:
	cd backend && uv run pytest
	cd frontend && npm test

lint:
	cd backend && uv run ruff check .
	cd backend && uv run ruff format --check .
	cd backend && uv run mypy app scripts
	cd frontend && npm run lint
	cd frontend && npx tsc --noEmit

format:
	cd backend && uv run ruff format .
	cd backend && uv run ruff check --fix .

api-types:
	cd backend && uv run python scripts/export_openapi.py
	cd frontend && npx --yes openapi-typescript openapi.json -o src/api/schema.d.ts

seed:
	cd backend && uv run python scripts/seed_demo.py

seed-reset:
	cd backend && uv run python scripts/seed_demo.py --reset

build:
	cd frontend && npm run build
