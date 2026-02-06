.PHONY: check publish kill

check:
	cd api && npm run format && npm run lint && npm run build

kill:
	@lsof -ti :16770 | xargs kill -9 2>/dev/null || true
