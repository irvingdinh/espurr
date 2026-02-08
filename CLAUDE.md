# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Product Vision

**Read [`specs/VISION.md`](specs/VISION.md) before working on any feature.** Every feature, design decision, line of code, and test case must align with the vision. If it does not, it is a no-go. When in doubt, apply the litmus test at the end of that document.

## Project Overview

Espurr is a web-based AI CLI orchestrator for software engineers who work across multiple projects simultaneously. It wraps locally-installed AI CLI tools into a single browser tab — good enough for AI supervision, so the IDE stays free for the work that matters. Distributed as a single npm package (`npx espurr@latest`), bundling both API and UI.

## Implementation Reference

- Supported CLIs currently include Claude Code, Codex CLI, and Gemini CLI.
- Runtime communication from API to browser is via WebSocket streaming.
- Typical deployment is on a private host, accessed remotely through a user-managed network layer.
- There is no built-in app-level authentication; access control is expected to be enforced externally (for example VPN, private LAN, reverse proxy auth, or network ACLs).

## Package Managers

- **`/api`**: Always use `pnpm` (e.g. `pnpm install`, `pnpm run build`)
- **`/ui`**: Always use `bun` and `bunx` (e.g. `bun install`, `bun run dev`, `bunx --bun shadcn@latest add accordion`)

## Commands

### Full Stack
- `make build` — Production build: UI → API → copy UI dist into `api/dist/public`
- `make dev` — Run both API and UI concurrently (API on :16770, UI on :5173)
- `make check` — Lint, format, and build both projects
- `make kill` — Kill processes on API/UI ports

### API (`/api`)
- `pnpm run build` — Build
- `pnpm run start:dev` — Dev server with watch mode
- `pnpm run lint` — ESLint with --fix
- `pnpm run format` — Prettier --write
- `pnpm run test` — Run unit tests (Jest, `src/`)
- `pnpm run test:e2e` — Run integration tests (Jest, `test/`). Always use this to verify changes.
- `pnpm run test -- --testPathPattern=<pattern>` — Run a single test file

### UI (`/ui`)
- `bun run dev` — Vite dev server with HMR
- `bun run build` — TypeScript check + Vite build
- `bun run lint` — ESLint + Prettier --check
- `bun run lint:fix` — ESLint --fix + Prettier --write

## Architecture

### General

- Vite dev server proxies `/api` requests to the API backend at localhost:16770.
- Single npm package that bundles built UI assets and serves them from the API.

### API (`/api`)

- NestJS 11 on Express, TypeScript (ES2023 target, nodenext modules).
- Decorator-based modules/controllers/services with dependency injection.
- Manages CLI child processes and communicates with the UI over WebSocket. Port 16770.
- **See [`api/CLAUDE.md`](api/CLAUDE.md) for implementation patterns and conventions.**

### UI (`/ui`)

- React 19 + Vite 7, TypeScript (strict mode). Chat-style interface.
- Component library uses shadcn/ui (new-york style) with Radix UI primitives, Tailwind CSS v4, and CVA for variants.
- Path alias `@` maps to `./src`.
- AI chat components use the [ai-elements](https://www.npmjs.com/package/ai-elements) registry — use the `.claude/skills/ai-elements/SKILL.md` skill. To add a new element: `bunx --bun shadcn@latest add @ai-elements/<component-name>`.

## Code Style

- Both projects use ESLint 9 flat config with `eslint-plugin-simple-import-sort` (import ordering enforced as errors).
- API: Prettier with singleQuote, trailingComma: all.
- UI: Prettier with `prettier-plugin-tailwindcss` for class sorting. ESLint ignores `src/components/ui/` (shadcn-generated).
- Commits follow Conventional Commits: `feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`.
