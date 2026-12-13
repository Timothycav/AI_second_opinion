.PHONY: help install dev build start lint format typecheck test check clean db-generate db-migrate

# One-command bring-up: installs deps on first run, then boots next dev.
dev: node_modules
	npm run dev

install node_modules: package.json
	npm install
	@touch node_modules

build: node_modules
	npm run build

start: node_modules
	npm run start

lint: node_modules
	npm run lint

format: node_modules
	npm run format

typecheck: node_modules
	npm run typecheck

test: node_modules
	npm test

check: lint typecheck test build

db-generate: node_modules
	npm run db:generate

db-migrate: node_modules
	npm run db:migrate

clean:
	rm -rf .next dist node_modules/.cache

help:
	@echo "Targets:"
	@echo "  make dev         Boot the app at http://localhost:3000"
	@echo "  make install     Install dependencies"
	@echo "  make build       Production build"
	@echo "  make start       Serve the production build"
	@echo "  make lint        Lint with ESLint"
	@echo "  make format      Format with Prettier"
	@echo "  make typecheck   Typecheck with tsc"
	@echo "  make test        Run vitest"
	@echo "  make check       lint + typecheck + test + build"
	@echo "  make db-generate Generate Drizzle migration from schema"
	@echo "  make db-migrate  Apply pending Drizzle migrations"
	@echo "  make clean       Remove build artefacts and caches"
