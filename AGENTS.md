# AGENTS.md — Game Auto Agent Dashboard

> Entry point for LLM coding agents working in this repository. Read this file first before making edits.

## What This Project Is

Self-hosted, containerized webhook dashboard for daily game automation agents (`ZenlessZoneZero-OneDragon`, `Better Genshin Impact`, `MaaEnd`, and any future agent). It accepts heterogeneous webhook payloads (`POST` JSON/text/form and `GET` query params), normalizes them into a unified run/task model, persists them in SQLite (WAL), and renders a bilingual (`en` / `zh-CN`), customizable card-based dashboard.

## Monorepo Layout (npm workspaces)

- `packages/shared` (`@game-dashboard/shared`): Pure TypeScript + Zod contracts (`events`, `sources`, `dashboard`, `theme`, `logging`, `adapters`). Single source of truth for both `server` and `web`. Zero Node/DOM imports.
- `server` (`@game-dashboard/server`): Fastify 5 API, SQLite (built-in `node:sqlite` `DatabaseSync` in WAL mode), Pino rotating file logger, pluggable webhook adapters, session aggregator, screenshot pipeline, theme file watcher, SSE hub, and watchdog.
- `web` (`@game-dashboard/web`): React 19 + Vite 6 + Tailwind v4 SPA (bilingual `en` / `zh-CN`, live SSE, runtime themes & sandboxed HTML backgrounds, Settings page).
- `scripts/`: Utility CLIs (`generate-theme-schema.ts`, `send-sample-webhook.ts`).
- `docs/`: `DESIGN.md` (architecture & UI mockups), `IMPLEMENTATION.md` (low-level spec & test matrix), `docs/agents/*` (playbooks).

## Architecture Invariants (Do Not Violate)

1. **Archive raw webhooks before parsing:** Always insert incoming HTTP requests into `raw_webhook_events` *before* running any adapter. Never drop unknown or malformed payloads.
2. **Adapters are pure & stateless:** Every adapter under `server/src/adapters/` implements `(input: RawWebhookInput, config?: AdapterConfig) => NormalizedEvent` with **zero** DB, network, or filesystem I/O.
3. **Single source of truth for schemas:** All API/event/theme/logging contracts live in `packages/shared/src/` as Zod schemas. Never duplicate DTO types across `server/` and `web/`.
4. **Secret handling & redaction:** Store webhook tokens only as SHA-256 hashes (`crypto.timingSafeEqual` on verify). Always redact `authorization`, `x-webhook-token`, `cookie`, and `?token=` before writing `raw_webhook_events` or logs.
5. **No cross-imports between `server/` and `web/`:** Both may depend on `@game-dashboard/shared` only.
6. **i18n discipline (Phase 2+):** Never hardcode user-visible strings in React components—use `t('namespace:key')` across `en` and `zh-CN`.
7. **Theme HTML isolation:** Custom HTML animation backgrounds must only ever render inside `<iframe sandbox="allow-scripts">` (never `allow-same-origin`).
8. **Resource cleanup:** Close timers, `fs.watch` handles, DB handles, and log streams inside Fastify `onClose` hooks so tests exit cleanly.

## Standard Verification Commands

```bash
npm run typecheck        # Build shared & typecheck server, web
npm run i18n:check       # Verify en / zh-CN key & placeholder parity
npm run schema:check     # Verify packages/shared/schemas/theme.schema.json matches Zod
npm run schema:generate  # Regenerate theme.schema.json after editing packages/shared/src/theme.ts
npm run test             # Run Vitest unit + integration + RTL tests
npm run test:coverage    # Run Vitest with V8 coverage report
npm run build            # Build all workspaces
npm run verify           # Mandatory gate: typecheck + i18n:check + schema:check + test + build
npm run webhook:sample -- --url http://127.0.0.1:3000 --all   # Live replay smoke test
```

## Task Routing Table

| If the user asks to... | Read this guide first |
| :--- | :--- |
| Add or configure a new game automation agent | [docs/agents/ADDING_AN_AGENT.md](docs/agents/ADDING_AN_AGENT.md) |
| Add a DB column, API endpoint, card widget, locale, or theme preset | [docs/agents/EXTENDING_DASHBOARD.md](docs/agents/EXTENDING_DASHBOARD.md) |
| Understand coding, security, testing, or Docker conventions | [docs/agents/DEV_GUIDELINES.md](docs/agents/DEV_GUIDELINES.md) |
| Inspect overall architecture or UI mockup | [docs/DESIGN.md](docs/DESIGN.md) |
| Check exact DDL, adapter rules, or test matrix | [docs/IMPLEMENTATION.md](docs/IMPLEMENTATION.md) |
