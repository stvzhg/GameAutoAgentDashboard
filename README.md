# Game Auto Agent Dashboard

Self-hosted, containerized webhook dashboard for daily game automation agents. It receives heterogeneous webhook formats (`POST` JSON/text/form and `GET` query triggers), normalizes them into a unified run/task model, persists data in SQLite (`node:sqlite` WAL mode), and renders a bilingual (`en` / `zh-CN`), customizable card-based Web UI.

## Features

- **Unified Card-Based Dashboard:** Consistent 4-zone cards per game/account (status badge, multi-task checklist, conditional error callout + WebP screenshot lightbox, and multi-day history strip) with live SSE updates.
- **Built-in Game Agent Adapters:**
  - **[ZenlessZoneZero-OneDragon](https://github.com/OneDragon-Anything/ZenlessZoneZero-OneDragon)** — template JSON (`title`/`content`/`image`), multi-line success/failure parsing, battery metrics, Bark/ServerChan aliases.
  - **[Better Genshin Impact (BetterGI)](https://github.com/babalae/better-genshin-impact)** — streaming `BaseNotificationData` lifecycle aggregation (`dragon.start`/`end`, `domain.*`, `task.error`, `task.cancel`, Base64 screenshot).
  - **[MaaEnd](https://github.com/MaaEnd/MaaEnd)** — auto-detects `MaaEnd-Webhook-Retransmitter` JSON (with `Idempotency-Key`), `MFAAvalonia` `{text}` payloads, and native `MXU_WEBHOOK` HTTP `GET` triggers.
  - **Generic & Custom Rules** — canonical JSON ingestion plus a no-code **Parser Lab** (safe JSONPath + ReDoS-bounded Regex + status dictionary) with dry-run trace and raw-event reprocessing.
- **Zero-Loss Webhook Ingestion:** Raw requests are redacted (Bearer, `X-Webhook-Token`, cookies, `?token=`) and archived before parsing so malformed or updated formats can always be inspected and reprocessed.
- **Bilingual UI (`en` / `zh-CN`):** Instant top-bar switcher, locale-aware date/relative-time formatting, bilingual setup guides, and automated `npm run i18n:check` parity guard.
- **Theme & Appearance Customization:** Edit colors, glassmorphism surface sliders, fonts (system/URL/uploaded `.woff2`), **per-agent/per-card game icons** (bundled offline SVG game emblems at a balanced `44px` default, configurable `32–56px` + custom uploads), and backgrounds (**color/gradient**, **image**, or **built-in/custom HTML animations** strictly isolated inside `<iframe sandbox="allow-scripts">`) via the **Settings** page or `/data/theme.json` (with hot-reload).
- **Rotating Logs & Troubleshooting:** Structured Pino NDJSON logs to both `stdout` and `/data/logs/app.YYYY-MM-DD.log` with customizable rotation/compression (default **30-day retention**), live log-level switching, and an in-app filterable log viewer.

## Quick Start (Docker Compose)

1. Copy the example environment file and adjust `BASE_URL` / `TZ`:
   ```bash
   cp .env.example .env
   ```
2. Build and start the container:
   ```bash
   docker compose up -d --build
   ```
3. Open `http://localhost:3080` and add your first game agent card.

Optionally verify end-to-end ingestion with the bundled replay CLI:
```bash
npm run webhook:sample -- --url http://127.0.0.1:3080 --all
```

## Persistent Data (`/data`)

| Path | Contents |
| :--- | :--- |
| `/data/dashboard.db` | SQLite database (WAL mode) storing sources, runs, tasks, raw events, and settings |
| `/data/theme.json` | Declarative theme configuration (auto-synced with Settings page & hot-reloaded) |
| `/data/themes/{backgrounds,fonts,icons}` | Uploaded or mounted background images, HTML animations, font files, and custom agent icons |
| `/data/screenshots/` | Converted WebP error/completion screenshots (retention managed) |
| `/data/logs/` | Rotating structured NDJSON logs (`app.YYYY-MM-DD.log`, `.log.gz`) |

## Local Development

Requires Node.js `>= 22.13` (for built-in `node:sqlite`).

```bash
npm install
npm run verify           # Typecheck + i18n parity + schema check + Vitest + build
npm run test:coverage    # Vitest V8 coverage report
```

## Documentation & LLM-Agent Guides

- [AGENTS.md](AGENTS.md) — Architecture invariants, commands, and task router for coding agents
- [docs/DESIGN.md](docs/DESIGN.md) — System architecture, data flow, and UI mockups
- [docs/IMPLEMENTATION.md](docs/IMPLEMENTATION.md) — Low-level module specs, DDL, and test matrix
- [docs/agents/ADDING_AN_AGENT.md](docs/agents/ADDING_AN_AGENT.md) — Adding new game agents (no-code or TypeScript adapter)
- [docs/agents/EXTENDING_DASHBOARD.md](docs/agents/EXTENDING_DASHBOARD.md) — Extending DB, API, UI cards, themes, and locales
- [docs/agents/DEV_GUIDELINES.md](docs/agents/DEV_GUIDELINES.md) — Security, logging, testing, and Docker conventions
