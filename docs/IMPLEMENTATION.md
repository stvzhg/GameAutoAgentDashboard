# Game Auto Agent Dashboard — Low-Level Implementation & Verification Spec

> **Companion Document to:** [DESIGN.md](./DESIGN.md)
> **Purpose:** Engineering blueprint detailing exact module structure, database DDL, parser/aggregator algorithms, runtime internals, test tooling stack, and automated verification gates for both human developers and LLM coding agents.

---

## 1. Monorepo Layout & Workspace Configuration

Managed with **`npm` workspaces** (Node.js `>=22 LTS`), enforcing strict one-way dependencies (`server` → `shared`, `web` → `shared`; zero cross-imports between `server` and `web`).

```text
GameAutoAgentDashboard/
├── AGENTS.md                              # Root LLM-agent instructions & verification commands
├── package.json                           # Root workspace scripts (dev, build, test, verify)
├── tsconfig.base.json                     # Shared strict TypeScript compiler options
├── vitest.config.ts                       # Unified Vitest runner across shared, server (and web in Phase 2)
├── playwright.config.ts                   # E2E browser test configuration
├── Dockerfile                             # Multi-stage production build (node:22-alpine)
├── compose.yaml                           # Hardened Docker Compose v2 definition
├── docs/
│   ├── DESIGN.md                          # High-level architecture & UI mockups
│   ├── IMPLEMENTATION.md                  # This low-level implementation & test spec
│   └── agents/
│       ├── ADDING_AN_AGENT.md
│       ├── EXTENDING_DASHBOARD.md
│       └── DEV_GUIDELINES.md
├── packages/
│   └── shared/                            # @game-dashboard/shared (pure TS + Zod, zero Node/DOM deps)
│       ├── package.json
│       ├── schemas/
│       │   └── theme.schema.json          # Generated JSON Schema for /data/theme.json autocomplete
│       └── src/
│           ├── index.ts
│           ├── events.ts                  # NormalizedEvent, RunStatus, TaskStatus Zod schemas
│           ├── sources.ts                 # GameSource, AdapterType, CustomAdapterConfig schemas
│           ├── dashboard.ts               # DashboardCardDto, RunDetailDto, SseEvent schemas
│           ├── theme.ts                   # ThemeConfigSchema + 4 built-in presets + JSON Schema export
│           ├── logging.ts                 # LoggingConfigSchema + LogEntryDto
│           └── adapters.ts                # ADAPTER_METADATA (id, display names, default reset hours)
├── server/                                # @game-dashboard/server (Fastify 5 + node:sqlite + Pino)
│   ├── package.json
│   └── src/
│       ├── index.ts                       # Process entry point (graceful shutdown, server.listen)
│       ├── app.ts                         # Fastify factory buildApp(options) for prod & test inject()
│       ├── config.ts                      # Env var parsing & validation (Zod)
│       ├── db/
│       │   ├── client.ts                  # node:sqlite DatabaseSync init (WAL, foreign_keys, busy_timeout) + DDL
│       │   └── schema.ts                  # TypeScript row interfaces & snake_case -> camelCase mappers
│       ├── logging/
│       │   ├── logger.ts                  # Dual-sink Pino (stdout + pino-roll /data/logs/) + redaction
│       │   └── log-reader.ts              # Safe /data/logs/ lister, tail/filter reader (.log & .log.gz)
│       ├── adapters/
│       │   ├── types.ts                   # WebhookAdapter & RawWebhookInput interfaces
│       │   ├── registry.ts                # Adapter lookup map & dispatch helper
│       │   ├── _template.adapter.ts       # Annotated boilerplate for adding new agents
│       │   ├── onedragon.adapter.ts       # ZenlessZoneZero-OneDragon parser
│       │   ├── bettergi.adapter.ts        # Better Genshin Impact BaseNotificationData parser
│       │   ├── maaend.adapter.ts          # MaaEnd (Retransmitter / MFAAvalonia / MXU_WEBHOOK GET)
│       │   ├── generic.adapter.ts         # Canonical JSON + smart fallback
│       │   ├── custom.adapter.ts          # No-code JSONPath + Regex + status dictionary engine
│       │   ├── __fixtures__/              # Sanitized real-world payloads per agent
│       │   └── __tests__/                 # Pure unit tests per adapter
│       ├── services/
│       │   ├── ingestion.service.ts       # Auth -> Idempotency -> Raw Archive -> Screenshot -> Aggregate
│       │   ├── aggregator.service.ts      # Session correlation, game_day calc, task upsert, rollup
│       │   ├── screenshot.service.ts      # Base64 validation, sharp WebP encode, retention cleanup
│       │   ├── theme.service.ts           # /data/theme.json loader, fs.watch, read-only detect, uploads
│       │   ├── sse.service.ts             # Connected EventSource registry + broadcast + heartbeat
│       │   ├── event-bus.ts               # Internal lifecycle hooks (run.finalized, run.missed)
│       │   └── watchdog.service.ts        # 5-min timer: stale runs, retention prune, day-reset notify
│       └── routes/
│           ├── webhooks.route.ts          # POST/GET /api/v1/webhooks/:sourceSlug
│           ├── dashboard.route.ts         # GET /api/v1/dashboard, /runs/:id, /screenshots/:file
│           ├── sources.route.ts           # CRUD /api/v1/sources + rotate-token + runs + raw-events
│           ├── raw-events.route.ts        # POST test-parse & reprocess
│           ├── settings.route.ts          # GET/PATCH settings, GET/PUT theme, theme asset upload/serve
│           ├── logs.route.ts              # GET/PATCH logging settings, /logs/files, /tail, /download
│           ├── sse.route.ts               # GET /api/v1/events/stream
│           └── health.route.ts            # GET /api/v1/health
├── web/                                   # @game-dashboard/web (React 19 + Vite 6 + Tailwind v4)
│   ├── package.json
│   ├── scripts/check-i18n.ts              # Key & placeholder parity checker across all locales
│   └── src/
│       ├── main.tsx
│       ├── App.tsx
│       ├── api/client.ts                  # Typed fetch wrapper + SSE EventSource hook
│       ├── theme/
│       │   ├── ThemeProvider.tsx          # Applies --ga-* CSS vars, @font-face loader, preset sync
│       │   └── BackgroundLayer.tsx        # Renders color / image / sandboxed HTML iframe + scrim
│       ├── locales/
│       │   ├── index.ts                   # i18next init & SUPPORTED_LOCALES
│       │   ├── en/{common,dashboard,adapters,settings}.json
│       │   └── zh-CN/{common,dashboard,adapters,settings}.json
│       ├── components/
│       │   ├── layout/{TopNavBar,KpiStrip,LanguageToggle}.tsx
│       │   ├── cards/{GameCardGrid,GameCard,TaskChecklist,ErrorCallout,HistoryStrip}.tsx
│       │   ├── drawer/{GameDetailDrawer,RunTimelineTab,WebhookSetupTab,RawPayloadsTab}.tsx
│       │   ├── modals/{AddAgentModal,ScreenshotLightbox}.tsx
│       │   └── settings/{SettingsPage,AppearanceTab,BackgroundEditor,LogsTab}.tsx
│       └── __tests__/                     # RTL component tests
├── scripts/
│   ├── send-sample-webhook.ts             # CLI fixture replayer for local & Docker verification
│   └── generate-theme-schema.ts           # Emits packages/shared/schemas/theme.schema.json from Zod
└── e2e/
    └── dashboard.spec.ts                  # Playwright end-to-end tests
```

---

## 2. Low-Level Backend Module Specifications

### 2.1 Database Initialization & Schema (`server/src/db/`)

On boot, `initDatabase(dbPath)` opens SQLite via built-in `node:sqlite` (`DatabaseSync`) and executes:
```sql
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;
```
Then executes the idempotent `CREATE TABLE IF NOT EXISTS` and `CREATE INDEX IF NOT EXISTS` DDL before accepting HTTP traffic.

#### Table Definitions & Critical Indexes
| Table | Key Columns & Constraints | Required Indexes |
| :--- | :--- | :--- |
| `game_sources` | `id TEXT PK`, `slug TEXT UNIQUE NOT NULL`, `name TEXT NOT NULL`, `game_title TEXT NOT NULL`, `account_label TEXT DEFAULT ''`, `adapter_type TEXT NOT NULL`, `adapter_config_json TEXT DEFAULT '{}'`, `webhook_token_hash TEXT NOT NULL`, `icon_url TEXT`, `accent_color TEXT DEFAULT '#10B981'`, `reset_hour_utc INTEGER DEFAULT 20` *(04:00 UTC+8)*, `session_timeout_min INTEGER DEFAULT 90`, `sort_order INTEGER DEFAULT 0`, `enabled INTEGER DEFAULT 1`, `created_at TEXT NOT NULL` | `UNIQUE(slug)` |
| `execution_runs` | `id TEXT PK`, `source_id TEXT NOT NULL REFERENCES game_sources(id) ON DELETE CASCADE`, `external_run_id TEXT`, `game_day TEXT NOT NULL` (`YYYY-MM-DD`), `status TEXT NOT NULL`, `summary TEXT`, `error_message TEXT`, `metrics_json TEXT DEFAULT '{}'`, `screenshot_path TEXT`, `started_at TEXT NOT NULL`, `finished_at TEXT`, `duration_sec INTEGER`, `created_at TEXT NOT NULL` | `idx_runs_source_created (source_id, created_at DESC)`, `idx_runs_source_gameday (source_id, game_day DESC)`, `idx_runs_source_status (source_id, status)` |
| `execution_tasks` | `id TEXT PK`, `run_id TEXT NOT NULL REFERENCES execution_runs(id) ON DELETE CASCADE`, `task_name TEXT NOT NULL`, `task_key TEXT`, `status TEXT NOT NULL`, `detail TEXT`, `error_message TEXT`, `duration_sec INTEGER`, `order_index INTEGER NOT NULL`, `updated_at TEXT NOT NULL` | `UNIQUE(run_id, task_name)`, `idx_tasks_run_order (run_id, order_index ASC)` |
| `raw_webhook_events` | `id TEXT PK`, `source_id TEXT NOT NULL REFERENCES game_sources(id) ON DELETE CASCADE`, `run_id TEXT REFERENCES execution_runs(id) ON DELETE SET NULL`, `idempotency_key TEXT`, `http_method TEXT NOT NULL`, `headers_json TEXT NOT NULL`, `query_json TEXT NOT NULL`, `raw_body TEXT NOT NULL`, `parse_status TEXT NOT NULL`, `parse_error TEXT`, `received_at TEXT NOT NULL` | `UNIQUE(source_id, idempotency_key) WHERE idempotency_key IS NOT NULL`, `idx_raw_source_received (source_id, received_at DESC)` |
| `app_settings` | `key TEXT PK`, `value_json TEXT NOT NULL`, `updated_at TEXT NOT NULL` | `PK(key)` |

### 2.2 Adapter Parsing Specifications (`server/src/adapters/`)

All adapters are **pure functions** with signature `(input: RawWebhookInput, config?: AdapterConfig) => NormalizedEvent` (no DB/FS I/O).

#### 1. `onedragon.adapter.ts` (ZenlessZoneZero-OneDragon)
- **Field extraction:** Reads `title` (or fallback `header`), `content` (or aliases `desp`, `body`, `text`, `message`), `image` (or `screenshot`).
- **Task extraction heuristics (line-by-line regex):**
  - Success list line: `/^(?:执行成功|成功任务|Succeeded?)\s*[:：]\s*(.+)$/i` → splits by `[、,，;；]` into `NormalizedTask` (`status: "success"`).
  - Failure list line: `/^(?:执行失败|失败任务|Failed?)\s*[:：]\s*(.+)$/i` → splits items, extracting optional parenthetical error reason `任务名（错误原因）` → `status: "failed"`, `errorMessage`.
  - Bullet / status-icon lines: `✓` / `✅` / `[OK]` → `success`; `✗` / `❌` / `[FAIL]` / `[ERR]` → `failed`; `⚠` / `[WARN]` → `warning`.
  - Resource metrics extraction: e.g., `/(?:当前)?(?:电量|体力|Battery)\s*[:：]\s*(\d+\s*\/\s*\d+)/i` → `metrics.battery = "180/240"`.
- **Status rollup:**
  - If failure tasks > 0 and success tasks > 0 → `status = "partial"`
  - If failure tasks > 0 and success tasks == 0 (or title/content contains `失败|异常|错误|Error|Failed` with no tasks) → `status = "failed"`
  - Otherwise → `status = "success"`
- **Event kind:** `"run_snapshot"` (or `"ping"` if title/content indicates test push like `测试推送` / `test`).

#### 2. `bettergi.adapter.ts` (Better Genshin Impact)
- **Input:** JSON `BaseNotificationData` (`event`, `result`, `timestamp`, `screenshot`, `message`, `data`).
- **Event Mapping Table:**

| BetterGI `event` | Normalized `kind` | `taskKey` (i18n) | Default Task / Run Effect |
| :--- | :--- | :--- | :--- |
| `notify.test` | `ping` | `adapters.bettergi.events.notify_test` | Verifies connectivity without polluting daily run stats |
| `dragon.start`, `group.start` | `run_start` | — | Opens new `running` session |
| `dragon.end`, `group.end` | `run_end` | — | Closes active session; sets `status` based on `result` & subtasks |
| `domain.start` / `domain.end` / `domain.reward` / `domain.retry` | `task_update` | `adapters.bettergi.events.domain` | Upserts "Auto Domain" task (`retry` → `warning`, `end`/`reward` → `success` when `result === 0`) |
| `tcg.start` / `tcg.end` | `task_update` | `adapters.bettergi.events.tcg` | Upserts "Genius Invokation TCG" task |
| `album.start` / `album.end` / `album.error` | `task_update` | `adapters.bettergi.events.album` | Upserts "Auto Rhythm" task (`album.error` → `failed`) |
| `task.error` | `task_update` | `adapters.bettergi.events.task_error` | Marks task `failed`, sets `errorMessage = message`, attaches `screenshot` |
| `task.cancel` | `run_end` | `adapters.bettergi.events.task_cancel` | Closes run with `status: "canceled"` |
| *(Any unrecognized event)* | `task_update` | — | Preserves `event` as `task_name` and `message` as `detail` (forward-compatible!) |

- **Result code mapping:** `result === 0` or `result === undefined` (for non-error events) → `success`; non-zero `result` → `failed` with `errorMessage = "[${event}] ${message} (code ${result})"`.

#### 3. `maaend.adapter.ts` (MaaEnd / MXU / Retransmitter / MFAAvalonia)
Auto-detects sub-format in strict priority order:
1. **MaaEnd-Webhook-Retransmitter JSON:** Detected when body has `type` + (`run` object OR `instanceId` OR `level`):
   - `externalEventId = body.id` (combined with `Idempotency-Key` header).
   - If `body.run` present → `kind = "run_snapshot"`, maps `body.run.tasks[]` directly to `NormalizedTask[]`, `durationSec = body.run.durationSec`, `status` mapped from `body.run.outcome`.
   - If `type === "RUNTIME_MSG"` → maps `level === "Error"` to `task_update` (`failed`, `errorMessage = body.content`) or `Info`/`Warn` to `task_update`.
2. **MFAAvalonia JSON:** Detected when `POST` JSON has `{ text }` or `{ message }` (without Retransmitter envelope):
   - Parses multi-line status/error text similar to OneDragon (`成功`/`完成`/`失败`/`Error`).
3. **Native `MXU_WEBHOOK` HTTP `GET` (or empty `POST`):**
   - Reads query params (`task`, `status`, `error`, `msg`, `run_end`).
   - Example: `GET /api/v1/webhooks/maaend-main?token=...&task=daily&status=success` → emits `task_update` (or `run_snapshot` if `run_end=true` or bare ping with no `task` param).

#### 4. `custom.adapter.ts` (No-Code JSONPath + Regex Engine)
- Evaluates declarative `CustomAdapterConfig`:
  - `mode`: `"jsonpath"` | `"regex"` | `"hybrid"`
  - `fields`: safe dot/bracket path lookup (`$.data.status`, `$.tasks[*].name`) implemented with a **safe non-eval path walker** (no `new Function()` or `eval()`).
  - `regexRules`: bounded against ReDoS (rejects nested quantifiers on config save + truncates input > 64 KB before regex matching).
  - `statusMap`: case-insensitive lookup dictionary mapping raw values to canonical `RunStatus` / `TaskStatus`.
- Exposes `dryRunCustomAdapter(rawInput, config)` returning `{ normalized, trace: StepTrace[], warnings: string[] }` for the UI **Raw Payloads & Parser Lab**.

### 2.3 Session Aggregator Algorithm (`server/src/services/aggregator.service.ts`)

1. **`computeGameDay(occurredAtIso: string, resetHourUtc: number): string`**
   - Subtracts `resetHourUtc` hours from `occurredAt` in UTC, then formats the resulting UTC date as `YYYY-MM-DD`.
   - *Example:* Game resets at `04:00 UTC+8` (`resetHourUtc = 20` UTC of the previous day). A run at `2026-12-23T03:30+08:00` (`2026-12-22T19:30Z`) shifts back 20h → `2026-12-21` game day; a run at `2026-12-23T04:05+08:00` (`2026-12-22T20:05Z`) shifts back 20h → `2026-12-22` (new game day).
2. **Transaction Steps (Single SQLite Transaction):**
   - `kind === "ping"` → records `raw_webhook_events` with `parse_status = "parsed"`, emits SSE `source.ping`, does NOT create an `execution_runs` row.
   - `kind === "run_snapshot"` → inserts new `execution_runs` row + bulk inserts `execution_tasks[]`.
   - `kind === "run_start"` → auto-closes any lingering `running` run for this `source_id`, inserts new `execution_runs` (`status = "running"`).
   - `kind === "task_update"` → finds latest `running` run within `session_timeout_min` (or latest run matching `external_run_id`, or creates a new `running` run if none exists); upserts each task in `execution_tasks` (`ON CONFLICT(run_id, task_name) DO UPDATE`); appends/updates `error_message` and `screenshot_path` if present.
   - `kind === "run_end"` → locates active run (or creates one if no `run_start` arrived); computes final status from `event.status` + child `execution_tasks` (`failed` if fatal error or all failed; `partial` if mixed pass/fail; `canceled` if canceled; else `success`); sets `finished_at` and `duration_sec = max(0, finished_at - started_at)`.
3. **Post-Commit Side Effects:**
   - Broadcasts SSE event `{ type: "run.updated", sourceId, runId, status }`.
   - Emits internal `eventBus.emit("run.finalized", run)` when transitioning to a terminal state.

### 2.4 Security, Theme & Logging Internals

- **Webhook Token Auth & Redaction:**
  - Generate tokens with `crypto.randomBytes(24).toString("base64url")`; store only `sha256(token)` in `game_sources.webhook_token_hash`; compare with `crypto.timingSafeEqual`.
  - Before writing `raw_webhook_events` or logging, strip `authorization`, `x-webhook-token`, `cookie` headers and replace `query.token` with `"[REDACTED]"`.
- **Theme File Sync (`theme.service.ts`):**
  - Default path: `${DATA_DIR}/theme.json` (overridable via `THEME_CONFIG_PATH`).
  - `fs.watch` debounced at `300ms`; validates parsed JSON with `ThemeConfigSchema.safeParse()`. Invalid edits log a structured `warn` and keep the last known good theme active.
  - Detect read-only mounts via `fs.promises.access(dirOrFile, fs.constants.W_OK)` and return `readOnly: true` in `GET /api/v1/settings/theme`.
  - HTML background files & inline HTML are rendered exclusively inside `<iframe sandbox="allow-scripts" referrerpolicy="no-referrer" />` (**never** `allow-same-origin`, `allow-top-navigation`, or `allow-forms`).
- **Rotating Logger (`server/src/logging/logger.ts`):**
  - Uses `pino` with `pino.multistream`: Stream 1 = `process.stdout`; Stream 2 = `pino-roll` targeting `${DATA_DIR}/logs/app` with `frequency` (`daily`|`hourly`), `size` (`${maxFileSizeMb}m`), `extension: ".log"`, `dateFormat: "yyyy-MM-dd"`, and `limit: { count: retentionDays }` (default **30**).
  - Closed rotated logs are gzip-compressed (`app.2026-12-22.log.gz`) when `compressRotated: true`; `watchdog.service.ts` enforces age-based cleanup (`mtime < now - retentionDays * 86400s`) daily.
  - `PATCH /api/v1/settings/logging` updates `app_settings["logging"]` and hot-swaps the Pino level & rolling stream without restarting Fastify.

---

## 3. Test Tooling Stack

| Layer | Tooling | Purpose & Scope | Execution Speed |
| :--- | :--- | :--- | :--- |
| **Static Typecheck** | `tsc --noEmit` (Project References) | Compile-time contract verification across `shared`, `server`, `web`. | ~2s |
| **Lint & Format** | `Biome` | Consistent TS/React code style and dead-code detection. | ~1s |
| **i18n & Schema Guards** | `web/scripts/check-i18n.ts` & `scripts/generate-theme-schema.ts --check` | Guarantees 100% key + placeholder parity across `en` & `zh-CN`, and verifies `theme.schema.json` matches Zod. | <1s |
| **Unit Tests** | **Vitest 3** (`@vitest/coverage-v8`) | Pure tests for all 5 adapters, `computeGameDay`, ReDoS guard, secret redaction, theme deep-merge. | ~1–2s |
| **Backend Integration Tests** | **Vitest 3** + Fastify `app.inject()` + ephemeral SQLite | Full HTTP webhook ingestion, auth, idempotency, session aggregation, WebP screenshot upload, theme file hot-reload, and log rotation/tailing. | ~3–5s |
| **Frontend Component Tests** | **Vitest 3** + **React Testing Library** + `jsdom` | Card rendering states, error callout + lightbox, `EN / 中文` switch, CSS variable injection, iframe sandbox attribute enforcement. | ~3–5s |
| **End-to-End Browser Tests** | **Playwright** (Chromium headless) | Real browser verification of live SSE card updates, drawer tabs, Settings Page (theme + logs), and custom rule replay. | ~15–25s |
| **Live Replay Smoke Tool** | `scripts/send-sample-webhook.ts` (`tsx`) | Fires real OneDragon, BetterGI, and MaaEnd webhook flows against local dev server or running Docker container. | ~2s |

---

## 4. Verification Matrix & Test Cases

### 4.1 Layer 1 — Adapter & Parser Unit Test Matrix (`server/src/adapters/__tests__/`)
Target coverage: **>= 90% lines/branches** on `adapters/` and `aggregator.service.ts`.

| Suite | Mandatory Test Cases |
| :--- | :--- |
| `onedragon.adapter.test.ts` | (1) All-success Chinese multi-task summary + battery metric extraction; (2) Mixed `执行成功` + `执行失败` with parenthetical error reason → `partial`; (3) Fatal error without task list → `failed`; (4) Bark/ServerChan field aliases (`desp`/`body`); (5) Base64 `image` extraction; (6) Test push → `ping`. |
| `bettergi.adapter.test.ts` | (1) `dragon.start` → `run_start`; (2) `domain.end` (`result: 0`) → `task_update` (`success`, `taskKey: "adapters.bettergi.events.domain"`); (3) `task.error` (`result: 2`) + Base64 `screenshot` → `failed` with formatted error message; (4) `task.cancel` → `canceled`; (5) `dragon.end` → `run_end`; (6) Unknown future event code preserves raw name gracefully. |
| `maaend.adapter.test.ts` | (1) Retransmitter `RUN_SUMMARY` with nested `run.tasks[]` & `durationSec`; (2) Retransmitter `RUNTIME_MSG` (`level: "Error"` vs `"Info"`); (3) `MFAAvalonia` `{ text: "..." }` payload; (4) Native `MXU_WEBHOOK` HTTP `GET` with query params (`?task=daily&status=success`); (5) Bare `MXU_WEBHOOK` HTTP `GET` ping. |
| `custom.adapter.test.ts` | (1) JSONPath extraction of nested status, tasks array, error message; (2) Regex named-group task extraction from plain text; (3) Case-insensitive status dictionary mapping; (4) Safe rejection of unsafe/malformed regex; (5) Dry-run trace output matches execution. |
| `aggregator.service.test.ts` | (1) Full BetterGI 5-event sequence (`dragon.start` → 3 tasks → `dragon.end`) produces 1 run with 3 tasks & accurate duration; (2) Streaming events without `dragon.start` group into same `game_day`; (3) Game-day boundary calculation across `reset_hour_utc` (before vs after 04:00 UTC+8); (4) Watchdog auto-closes stale `running` session after timeout. |

### 4.2 Layer 2 — Backend API, Security, Theme & Logging Integration Matrix (`server/src/__tests__/`)

| Suite | Mandatory Assertions |
| :--- | :--- |
| `webhooks.integration.test.ts` | Rejects missing/invalid token (`401`); accepts valid token via `Authorization: Bearer`, `X-Webhook-Token`, AND `?token=`; redacts token from `raw_webhook_events` and logs; deduplicates repeated `Idempotency-Key` (`200 { deduplicated: true }`); saves invalid/unparseable payload verbatim (`parse_status = "failed"`) without crashing; `POST /reprocess` recovers after adapter config update. |
| `screenshots.integration.test.ts` | Decodes valid Base64 PNG/JPEG → stores `.webp` under temp `DATA_DIR/screenshots/`; rejects spoofed/non-image Base64 magic bytes; enforces size cap; rejects path traversal (`GET /api/v1/screenshots/..%2Fdashboard.db` → `400/404`). |
| `theme.integration.test.ts` | Returns default preset when no file exists; `PUT /api/v1/settings/theme` writes valid formatted `/data/theme.json` & emits SSE `theme.updated`; external edit to `theme.json` triggers hot-reload; invalid JSON in `theme.json` falls back cleanly without crashing; read-only file reports `readOnly: true`; asset upload rejects disallowed extensions. |
| `logging.integration.test.ts` | Writes structured NDJSON to `/data/logs/app.*.log`; verifies auth tokens/secrets never appear in log files; `PATCH /api/v1/settings/logging` updates level & `retentionDays` live; `GET /api/v1/logs/tail` filters by `level`, `component`, and reads gzipped `.log.gz` files; retention pruner deletes files older than `retentionDays` while keeping newer ones; path traversal on download blocked. |

### 4.3 Layer 3 — Frontend & i18n Verification (`web/src/__tests__/`)
- **`npm run i18n:check`:** Verifies identical key sets and `{{variable}}` interpolation placeholders across `en/*.json` and `zh-CN/*.json`.
- **`GameCard.test.tsx`:** Verifies consistent rendering across `success`, `partial`, `failed`, `running`, and `pending` states; verifies `ErrorCallout` appears ONLY when errors exist; verifies `HistoryStrip` renders 7 day slots.
- **`LanguageToggle.test.tsx`:** Clicking `EN / 中文` updates visible status badges, headers, and dates immediately without page reload and persists choice.
- **`BackgroundLayer.test.tsx`:** Verifies `color`, `image` (with overlay scrim), and `html` modes; **security assertion:** verifies the `<iframe>` always has `sandbox="allow-scripts"` and NEVER includes `allow-same-origin`.

### 4.4 Layer 4 — End-to-End Playwright Flows (`e2e/dashboard.spec.ts`)
1. **Live Multi-Agent Webhook Flow:** Start server on ephemeral port → create 3 sources (`ZZZ OneDragon`, `Genshin BetterGI`, `Endfield MaaEnd`) via UI → run `send-sample-webhook.ts` → assert all 3 cards appear & update live via SSE without refreshing the page, including Genshin's error callout and zoomable screenshot lightbox.
2. **History Drawer & Raw Payload Replay:** Open Genshin drawer → verify task timeline & past runs → switch to **Raw Payloads** tab → test custom parse rule & verify dry-run preview.
3. **Bilingual Switching (`en` ↔ `zh-CN`):** Toggle language in navbar → verify all cards, KPIs, drawer tabs, and setup guides switch to Simplified Chinese cleanly, then reload page and confirm preference persists.
4. **Theme & Background Customization:** Open **Settings → Appearance** → switch preset, change `accentPrimary`, switch background to `html` (`aurora`) → save → reload page → assert CSS variable `--ga-accent-primary` and sandboxed background iframe persist and `/data/theme.json` on disk updated.
5. **Logs & Rotation Troubleshooting:** Open **Settings → Logs** → change retention from `30` to `14` days and level to `debug` → trigger a webhook → filter logs by `component=webhook` → verify entry appears and download endpoint returns `200 OK`.

### 4.5 Layer 5 — Docker Container & LAN Deployment Verification

```bash
# 1. Build production image
docker compose build

# 2. Start container with hardened flags (read_only, cap_drop: ALL, non-root 1000:1000)
docker compose up -d

# 3. Verify health & non-root execution
docker compose ps                                         # Expect: Up (healthy)
docker exec game-agent-dashboard id                       # Expect: uid=1000(node) gid=1000(node)
curl -fsS http://127.0.0.1:3080/api/v1/health             # Expect: {"status":"ok","db":"ok"}

# 4. Verify read-only rootfs works while /data persists DB, theme.json, screenshots & logs
npx tsx scripts/send-sample-webhook.ts --url http://127.0.0.1:3080 --all
ls -la ./data ./data/logs ./data/screenshots              # Expect: dashboard.db, theme.json, app.*.log, *.webp

# 5. Restart container and confirm full state persistence
docker compose restart
curl -fsS http://127.0.0.1:3080/api/v1/dashboard | jq '.sources | length'
```

*(When deploying behind a reverse proxy, additionally verify `curl -fsS https://dashboard.example.com/api/v1/health` and live SSE streaming through the proxy.)*

---

## 5. Standard Verification Gate Commands

Defined in root `package.json` so both developers and LLM coding agents run the exact same deterministic checks before completing any change:

```json
{
  "scripts": {
    "dev": "npm run dev --workspace=@game-dashboard/server",
    "build": "npm run build --workspace=@game-dashboard/shared && npm run build --workspace=@game-dashboard/server && npm run build --workspace=@game-dashboard/web",
    "typecheck": "npm run typecheck --workspace=@game-dashboard/shared && npm run typecheck --workspace=@game-dashboard/server && npm run typecheck --workspace=@game-dashboard/web",
    "schema:generate": "tsx scripts/generate-theme-schema.ts",
    "schema:check": "tsx scripts/generate-theme-schema.ts --check",
    "test": "vitest run",
    "test:coverage": "vitest run --coverage",
    "webhook:sample": "tsx scripts/send-sample-webhook.ts",
    "verify": "npm run typecheck && npm run schema:check && npm run test && npm run build"
  }
}
```

### Mandatory Completion Gate (Enforced in `AGENTS.md`)
- **Code / Adapter / UI Change:** Must pass `npm run verify` (zero TS errors, schema sync, all Vitest unit + integration tests green, clean production build). In Phase 2+, `npm run i18n:check` and `npm run test:e2e` join this gate.
- **Feature / UI Flow / Release Change:** Must additionally pass Docker smoke verification (`docker compose build` + `npm run webhook:sample -- --all`).
