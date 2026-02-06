.PHONY: build check dev kill

build:
	cd ui && bun run build
	cd api && pnpm run build
	cp -r ui/dist api/dist/public

check:
	cd api && pnpm run format && pnpm run lint && pnpm run build
	cd ui && bun run lint && bun run build

dev:
	@$(MAKE) kill
	@trap 'kill 0 2>/dev/null; exit 0' INT TERM; \
	(cd api && pnpm start) & \
	(cd ui && bun run dev) & \
	wait

kill:
	@lsof -ti :16770 | xargs kill -9 2>/dev/null || true
	@lsof -ti :5173 | xargs kill -9 2>/dev/null || true
