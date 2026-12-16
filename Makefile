.PHONY: run seed test down logs

run:
	docker compose up --build -d
	@echo "Waiting for API and seeding database..."
	docker compose exec -T api node dist/db/migrate.js
	docker compose exec -T api node dist/db/seed.js
	@echo "Console ready: http://localhost:5173 | API: http://localhost:3001"

seed:
	docker compose exec -T api node dist/db/migrate.js
	docker compose exec -T api node dist/db/seed.js

test:
	cd backend && npm test
	cd e2e && npx playwright test

down:
	docker compose down -v

logs:
	docker compose logs -f
