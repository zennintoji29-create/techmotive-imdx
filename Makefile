.PHONY: run seed test down logs

run:
	docker compose up --build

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
