.PHONY: check dev kill

check:
	cd api && npm run format && npm run lint && npm run build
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
