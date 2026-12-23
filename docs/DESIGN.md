# Game Auto Agent Dashboard — System Design Document

> **Status:** Approved & Finalized · **Target Deployment:** Self-Hosted Docker Container (`linux/amd64` & `linux/arm64`) behind optional HTTPS Reverse Proxy (`https://dashboard.example.com`)
> **Initial Target Agents:** `ZenlessZoneZero-OneDragon` · `Better Genshin Impact (BetterGI)` · `MaaEnd (Arknights: Endfield)`
> **Low-Level Spec & Test/Verification Plan:** [IMPLEMENTATION.md](./IMPLEMENTATION.md)

---

## 1. Executive Summary & Design Goals

Daily gacha and live-service game automation tools (OneDragon, BetterGI, MaaEnd, MAA, etc.) each invent their own notification and webhook formats—ranging from customizable text templates to granular lifecycle JSON event streams to bare HTTP GET triggers. Checking daily runs across multiple games currently forces users to sift through noisy chat notifications (Discord, Bark, WeChat, Telegram) with no unified overview or historical tracking.

**Game Auto Agent Dashboard** is a self-hosted, containerized web dashboard that receives webhooks from any game automation agent, normalizes heterogeneous payloads into a unified execution model, and presents every game in a consistent, scannable **card-based Web UI**.

### Core Design Principles
1. **Consistent UX over Heterogeneous Payloads:** Whether an agent sends one monolithic Chinese summary text, ten streaming JSON lifecycle events, or a simple HTTP GET callback, every game card displays the exact same clean layout (status badge, multi-task checklist, prominent error box + screenshot, and 7-day history strip).
2. **Zero-Loss Ingestion & Reprocessability:** Every raw webhook request is archived verbatim *before* parsing. If a game agent changes its notification wording in an update, data is never lost—the user can adjust a parser rule and reprocess historical events with one click.
3. **Two-Tier Extensibility:** First-class built-in adapters handle OneDragon, BetterGI, and MaaEnd with zero code required, while a declarative **Custom Mapping Rule** engine (JSONPath + Regex) lets users onboard any future game agent directly from the UI.
4. **Lightweight Single-Container Self-Hosting:** One Docker container, embedded SQLite (WAL mode), ~60–90 MB idle RAM, zero external database dependencies, and clean bind-mounted persistence.

---

## 2. Webhook Research Findings (Initial Three Game Agents)

Researching the three reference repositories reveals **three fundamentally different webhook paradigms** that our ingestion pipeline must unify:

| Agent / Repo | Game | Delivery Style | HTTP Method & Content-Type | Multi-Task Representation | Error & Screenshot Handling |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **[ZenlessZoneZero-OneDragon](https://github.com/OneDragon-Anything/ZenlessZoneZero-OneDragon)** | Zenless Zone Zero | Single-shot daily summary (or per-app push) via `push_service` | `POST` `application/json` (user-defined JSON template) | Semi-structured text inside `$content` listing `执行成功` / `执行失败` tasks + stamina/battery notes | Error text inside `$content`; optional `$image` field (Base64 / URL) |
| **[Better Genshin Impact (BetterGI)](https://github.com/babalae/better-genshin-impact)** | Genshin Impact | **Granular event stream** via `WebhookNotifier` (`BaseNotificationData`) | `POST` `application/json` (fixed schema) | Separate webhooks per lifecycle event (`dragon.start`, `domain.end`, `group.end`, `dragon.end`) | Dedicated `task.error` / `task.cancel` events + `result` enum + Base64 `screenshot` |
| **[MaaEnd](https://github.com/MaaEnd/MaaEnd)** *(MXU / Retransmitter / MFAAvalonia)* | Arknights: Endfield | **Dual-mode:** (A) Native `MXU_WEBHOOK` queue node, or (B) `MaaEnd-Webhook-Retransmitter` / `MFAAvalonia` | (A) `GET` (query params) or `POST`; (B) `POST` `application/json` + `Idempotency-Key` header | (A) Per-node triggers in queue; (B) Structured nested `run.tasks[]` object or `{message}` text | (B) `level` (`Error`/`Warn`/`Info`), `content`, and task-level status/log arrays |

### 2.1 Reference Payload Shapes

#### A. ZenlessZoneZero-OneDragon (Template-Driven JSON)
Configured via OneDragon's `Webhook` notification channel (`src/one_dragon/base/push/`), substituting `$title`, `$content`, and `$image`:
```json
{
  "title": "绝区零一条龙 - 运行完成",
  "content": "执行成功：每日咖啡、刮刮卡、录像店营业、体力清理\n执行失败：零号空洞（识别超时）\n当前电量：180/240",
  "image": "data:image/png;base64,iVBORw0KGgo..."
}
```

#### B. Better Genshin Impact (Fixed Event-Stream JSON)
Emitted by BetterGI's `WebhookNotifier` (`BaseNotificationData`) based on subscribed events (`NotificationEventSubscribe`):
```json
{
  "send_to": "",
  "event": "task.error",
  "result": 2,
  "timestamp": "2026-12-23T08:04:12.0398671+08:00",
  "screenshot": "<base64-encoded-png-or-null>",
  "message": "自动秘境异常：奖励界面模板匹配超时",
  "data": null
}
```
Supported lifecycle events include `notify.test`, `dragon.start`, `dragon.end`, `group.start`, `group.end`, `domain.start`, `domain.reward`, `domain.retry`, `domain.end`, `tcg.start`, `tcg.end`, `album.start`, `album.end`, `album.error`, `task.cancel`, and `task.error`.

#### C. MaaEnd (MXU Native + Retransmitter + MFAAvalonia)
1. **Native `MXU_WEBHOOK` Node:** Fires a lightweight HTTP `GET` (or `POST`) when a task node finishes in the MXU queue—e.g.:
   `GET /api/v1/webhooks/maaend-main?token=xxx&task=daily_routine&status=success`
2. **`MaaEnd-Webhook-Retransmitter` (v2.0+):** Sends structured events with an `Idempotency-Key` header and optional nested `run` summary:
   ```json
   {
     "id": "evt_01JFK9X2...",
     "type": "RUN_SUMMARY",
     "timestamp": "2026-12-23T06:50:00Z",
     "instanceId": "inst_01",
     "instanceName": "Endfield-Main",
     "level": "Info",
     "content": "Daily routine completed (5/5 tasks)",
     "run": {
       "outcome": "success",
       "durationSec": 255,
       "tasks": [
         { "name": "Login & Check-In", "status": "success" },
         { "name": "Sanity Clearing Stage", "status": "success" }
       ]
     }
   }
   ```
3. **`MFAAvalonia` External Notification:** Configurable JSON template using `{message}`, e.g. `{"text": "{message}"}`.

### 2.2 Key Architectural Takeaways from Research
1. **Must accept `POST` (JSON, form, plain text) AND `GET` (query params):** Required for native `MXU_WEBHOOK` nodes.
2. **Must support URL query-token auth (`?token=...`) in addition to headers:** Many desktop game agents only expose a single "Webhook URL" text field with no custom header editor.
3. **Must correlate multi-webhook streams into a single Run:** BetterGI fires 5–15 events during one daily run; we need a **Session Aggregator** rather than treating every HTTP hit as a separate run.
4. **Must support Idempotency deduplication:** Retransmitters retry on transient network blips using `Idempotency-Key` / event `id`.
5. **Must externalize Base64 screenshots:** BetterGI and OneDragon can embed multi-MB Base64 PNGs inside JSON; decoding and storing compressed WebP files on disk keeps SQLite fast and small.

---

## 3. Proposed Framework & Technology Stack

### 3.1 Recommended Stack (Single-Container TypeScript Monorepo)

| Layer | Technology Choice | Rationale |
| :--- | :--- | :--- |
| **Runtime** | **Node.js 22 LTS (Alpine)** | Lean Docker image (~130 MB), native `fetch`, stable LTS, ~60–90 MB idle RAM. |
| **Backend API** | **Fastify 5** + **Zod** + **Pino** (`pino-roll`) | High-throughput webhook ingestion, built-in custom content-type parsers (JSON, text, form), configurable body size caps (for Base64 screenshots), structured Pino logging with customizable daily/size log rotation (default 30-day retention), and `@fastify/static` to serve the SPA from the same container. |
| **Real-Time Push** | **Server-Sent Events (SSE)** | Unidirectional server-to-browser updates over plain HTTP—simpler than WebSockets, auto-reconnects natively via `EventSource`, zero reverse-proxy headaches behind Caddy/Nginx. |
| **Database** | **SQLite (built-in `node:sqlite` `DatabaseSync`, WAL mode)** | Zero separate DB container, zero native addon compilation, instant startup, trivial single-file backup in `./data/dashboard.db`. More than sufficient for thousands of daily runs per year. |
| **Image Processing** | **`sharp`** (or lightweight PNG/JPEG validator fallback) | Decodes Base64 screenshots from BetterGI/OneDragon, validates image integrity, converts to compact WebP, and enforces retention limits. |
| **Frontend UI** | **React 19 + TypeScript + Vite 6** | Crisp, responsive SPA with zero SSR overhead; shares Zod/TS types directly with backend in an `npm` workspace monorepo. |
| **Styling & Components** | **Tailwind CSS v4 + shadcn/ui (Radix) + Lucide Icons** | Accessible drawers, tooltips, modals, lightboxes, and dark-first dashboard styling out of the box. |
| **Client State** | **TanStack Query v5** | Clean caching, optimistic updates, and seamless invalidation/patching from the live SSE stream. |
| **Localization (i18n)** | **`i18next` + `react-i18next`** | Instant runtime switching between **English (`en`)** and **Simplified Chinese (`zh-CN`)**, extensible locale JSON namespaces, `Intl` relative time/date formatting, and automated key-parity tests. |
| **Packaging** | **Multi-stage `Dockerfile` + Docker Compose v2** | Single container serving both `/api/v1/*` and the compiled Vite SPA on port `3000`. |

### 3.2 Alternatives Considered

| Option | Pros | Cons | Verdict |
| :--- | :--- | :--- | :--- |
| **Fastify + React/Vite + SQLite** *(Selected)* | Shared TS types; single lightweight container (~80 MB RAM); full control over raw HTTP body/GET webhooks & SSE; effortless homelab backup. | Two packages (`server` + `web`) in one monorepo. | **Best fit** for a self-hosted webhook collector + interactive dashboard. |
| **Next.js (App Router) + SQLite** | Single framework, built-in routing. | Higher RAM (~250+ MB), SSR overhead unneeded for a private LAN dashboard, awkward long-lived SSE & raw webhook parsing. | Rejected (unnecessarily heavy). |
| **Python (FastAPI) + React** | Great regex/text ecosystem; matches OneDragon's language. | Dual-language toolchain (Python + TS); no shared compile-time types; slightly larger multi-runtime Docker image. | Viable alternative, but TS monorepo is cleaner to maintain. |

---

## 4. System Architecture & Components

### 4.1 High-Level Component Architecture

```mermaid
flowchart LR
    subgraph Agents["Game Auto Agents (Windows / Local PCs)"]
        ZZZ["ZenlessZoneZero-OneDragon\n(Template JSON POST)"]
        BGI["BetterGI\n(Event Stream JSON + Base64)"]
        MAA["MaaEnd / MXU / Retransmitter\n(GET Trigger or Structured JSON)"]
        FUT["Future Agents\n(HSR / WuWa / Custom Scripts)"]
    end

    subgraph Container["Docker Container: game-agent-dashboard (Port 3000)"]
        subgraph Ingestion["Webhook Ingestion Pipeline"]
            GW["Webhook Gateway\n/api/v1/webhooks/:slug\n(Auth + Idempotency)"]
            RAW["Raw Event Archiver\n(Immutable Log)"]
            IMG["Screenshot Extractor\n(Base64 -> WebP)"]
            ADP["Adapter Registry\n(Built-in + Custom JSONPath/Regex)"]
            AGG["Session Aggregator &\nDaily Reset Watchdog"]
        end

        subgraph Storage["Persistent Volume (/data)"]
            DB[("SQLite DB\n(WAL Mode)")]
            FS["/data/screenshots/\n(Retention Managed)"]
            THEME["/data/theme.json &\n/data/themes/{backgrounds,fonts}"]
            LOGS["/data/logs/\n(Rotating Logs, 30d Default)"]
        end

        subgraph Serving["API & Real-Time Layer"]
            API["REST API\n(Dashboard, CRUD, Replay)"]
            SSE["SSE Event Hub\n(/api/v1/events/stream)"]
            STATIC["Static SPA Server\n(React + Vite Bundle)"]
        end
    end

    UI["Web Browser\n(Card-Based Dashboard UI)"]

    ZZZ --> GW
    BGI --> GW
    MAA --> GW
    FUT --> GW

    GW --> RAW
    RAW --> DB
    GW --> IMG
    IMG --> FS
    GW --> ADP
    ADP --> AGG
    AGG --> DB
    AGG --> SSE

    UI <--> API
    API <--> DB
    API --> FS
    API <--> THEME
    API --> LOGS
    SSE --> UI
    STATIC --> UI
```

### 4.2 Core Component Details

#### 1. Webhook Ingestion Gateway (`/api/v1/webhooks/:sourceSlug`)
- Accepts `POST` (`application/json`, `application/x-www-form-urlencoded`, `text/plain`) and `GET` (query parameters).
- **Authentication:** Validates a per-source secret token accepted via `Authorization: Bearer <token>`, `X-Webhook-Token: <token>`, or `?token=<token>`. Tokens are stored hashed (SHA-256) in SQLite.
- **Idempotency:** Inspects `Idempotency-Key` header (used by `MaaEnd-Webhook-Retransmitter`) or adapter-extracted `externalEventId`. Duplicate deliveries return `200 OK { "deduplicated": true }` without mutating state.
- **Body Limits:** Configurable up to 10 MB to safely ingest Base64 screenshots while protecting host RAM.

#### 2. Raw Event Archiver & Replay Engine
- Persists headers (with auth tokens redacted), query params, HTTP method, and raw body into `raw_webhook_events` **before** adapter execution.
- If an adapter throws or produces a partial parse warning, the webhook still responds `202 Accepted`, records `parse_status = "warning" | "failed"`, and surfaces an inspectable badge in the UI.
- Users can edit adapter rules and trigger `POST /api/v1/events/:id/reprocess` (or bulk reprocess by source) to retroactively fix parsed runs.

#### 3. Two-Tier Pluggable Adapter Engine
Every adapter implements a single TypeScript interface:
```ts
export interface WebhookAdapter {
  readonly id: string; // "onedragon" | "bettergi" | "maaend" | "generic" | "custom"
  normalize(input: RawWebhookInput, config?: AdapterConfig): NormalizedEvent;
}
```
- **Tier 1 — Built-in Native Adapters:**
  - `onedragon`: Reads `title`/`content`/`image` (plus Bark/ServerChan aliases `body`/`desp`). Parses multi-line task outcomes (`执行成功：A、B、C`, `执行失败：D（reason）`, bullet lists, and resource metrics like `电量：180/240`).
  - `bettergi`: Parses `BaseNotificationData`. Maps `dragon.start` / `group.start` to `run_start`; `domain.*` / `tcg.*` / `album.*` to `task_update`; `task.error` / `task.cancel` to `task_error`; `dragon.end` / `group.end` to `run_end`; decodes `result` status codes and `screenshot`.
  - `maaend`: Auto-detects (1) `MaaEnd-Webhook-Retransmitter` payloads with nested `run.tasks[]`, (2) `MFAAvalonia` `{message}`/`{text}` payloads, and (3) native `MXU_WEBHOOK` HTTP `GET` query triggers (`?task=...&status=...&error=...`).
  - `generic`: Direct canonical JSON ingestion for custom scripts (`{ status, summary, error, tasks: [{ name, status, detail }], metrics }`) with smart fallback for arbitrary `{ title, message }` payloads.
- **Tier 2 — Declarative Custom Mapping Rules (No-Code):**
  - Stored in `game_sources.adapter_config_json` for onboarding any future agent without writing TypeScript:
    - **Field Mappings (JSONPath):** Map `status`, `title`, `summary`, `errorMessage`, `screenshot`, `timestamp`, `tasksArray`, `taskName`, `taskStatus`.
    - **Text Extraction Rules (Regex):** Named capture groups to extract task lists, error reasons, and numeric metrics from plain-text bodies.
    - **Status Value Dictionary:** Maps arbitrary codes/words (e.g., `0 -> success`, `"WARN" -> warning`, `"ERR" -> failed`).

#### 4. Run Session Aggregator & Daily Reset Watchdog
- **Single-Shot Mode** *(OneDragon summary, MaaEnd Retransmitter `RUN_SUMMARY`, Generic)*: Creates a complete `execution_run` and bulk-inserts its `execution_tasks[]` in one SQLite transaction.
- **Streaming Session Mode** *(BetterGI lifecycle events, sequential `MXU_WEBHOOK` nodes)*:
  - `run_start` opens a new `execution_runs` row with `status = "running"`.
  - Subsequent `task_update` / `task_error` events within the active session window (default: 90 minutes, configurable per game) upsert rows in `execution_tasks` and attach any error message or screenshot to the run.
  - `run_end` finalizes the run status (`success` if all tasks succeeded, `partial` if some failed, `failed` if fatal error) and calculates `duration_sec`.
  - If a `run_start` was never sent (e.g., user only subscribed to `domain.end` and `task.error`), events are automatically grouped by `source_id` + `game_day` (computed using each game's configured daily server reset hour, e.g., `04:00 UTC+8`).
- **Watchdog Timer (In-Process Cron):** Runs every 5 minutes to:
  1. Auto-close stale `running` sessions that never received an end event (marking `warning` / timeout note after configurable timeout).
  2. Flag cards as **"Pending Today"** when a new `game_day` begins (after server reset) so yesterday's green card doesn't mask a missed run today.
  3. Enforce screenshot & raw-payload retention policies (e.g., prune screenshots > 30 days, raw payloads > 60 days).

#### 5. Screenshot Pipeline
- Extracts Base64 strings (`data:image/...;base64,...` or raw Base64) from normalized events.
- Validates magic bytes (PNG/JPEG/WebP), caps max size (5 MB), converts to WebP (quality 82) via `sharp`, and saves to `/data/screenshots/<sourceId>/<runId>_<eventId>.webp`.
- Served cleanly via `GET /api/v1/screenshots/:filename` (with strict path-traversal guards).

---

## 5. Data Flow & State Machine

### 5.1 End-to-End Webhook Ingestion Sequence

```mermaid
sequenceDiagram
    autonumber
    participant Agent as Game Agent (BetterGI / OneDragon / MaaEnd)
    participant GW as Webhook Gateway
    participant DB as SQLite (WAL)
    participant ADP as Adapter & Screenshot Pipe
    participant AGG as Session Aggregator
    participant SSE as SSE Event Hub
    participant UI as Browser Dashboard

    Agent->>GW: HTTP POST/GET /api/v1/webhooks/:slug?token=...
    GW->>DB: Validate source slug & hashed token
    GW->>DB: Check Idempotency-Key (skip if duplicate)
    GW->>DB: Insert immutable row into raw_webhook_events
    GW->>ADP: Pass raw payload + source adapter config
    opt Base64 screenshot present
        ADP->>ADP: Decode, validate & save WebP to /data/screenshots
    end
    ADP-->>AGG: Return NormalizedEvent (kind, status, tasks, error, metrics)
    AGG->>DB: Upsert execution_runs & execution_tasks (Transaction)
    AGG->>SSE: Emit "run.updated" event payload
    GW-->>Agent: 200 OK (runId, status)
    SSE-->>UI: Push live update via EventSource
    UI->>UI: Smoothly update Game Card, Error Callout & 7-Day Strip
```

### 5.2 Canonical Normalized Data Contract

All built-in and custom adapters translate into one strongly-typed `NormalizedEvent`:

```ts
export type EventKind = "run_snapshot" | "run_start" | "task_update" | "run_end" | "ping";
export type RunStatus = "running" | "success" | "partial" | "failed" | "canceled" | "unknown";
export type TaskStatus = "success" | "failed" | "warning" | "skipped" | "running";

export interface NormalizedTask {
  name: string;
  status: TaskStatus;
  detail?: string;
  errorMessage?: string;
  durationSec?: number;
}

export interface NormalizedEvent {
  kind: EventKind;
  externalEventId?: string;
  externalRunId?: string;
  occurredAt: string; // ISO-8601 UTC
  status?: RunStatus;
  summary?: string;
  errorMessage?: string;
  tasks?: NormalizedTask[];
  metrics?: Record<string, string | number>; // e.g. { battery: "180/240", resin: "12/200" }
  screenshot?: { base64?: string; url?: string };
}
```

### 5.3 Execution Run State Machine

```mermaid
stateDiagram-v2
    [*] --> PendingToday : Game Day Reset (e.g. 04:00)
    PendingToday --> Running : run_start / first streaming task_update
    PendingToday --> Success : Single-shot run_snapshot (all tasks passed)
    PendingToday --> PartialFailed : Single-shot run_snapshot (mixed task results)
    PendingToday --> Failed : Single-shot run_snapshot (fatal error)

    Running --> Running : task_update (subtask completed)
    Running --> Success : run_end (0 failed tasks)
    Running --> PartialFailed : run_end (>=1 failed task, >=1 passed)
    Running --> Failed : run_end (fatal error / all failed) or task.cancel
    Running --> PartialFailed : Watchdog timeout (stale session auto-closed)
```

---

## 6. Data Model & API Design

### 6.1 Database Schema (SQLite via `node:sqlite`)

```mermaid
erDiagram
    GAME_SOURCES ||--o{ EXECUTION_RUNS : "tracks"
    GAME_SOURCES ||--o{ RAW_WEBHOOK_EVENTS : "receives"
    EXECUTION_RUNS ||--o{ EXECUTION_TASKS : "contains"
    EXECUTION_RUNS ||--o{ RAW_WEBHOOK_EVENTS : "linked to"

    GAME_SOURCES {
        text id PK
        text slug UK
        text name
        text game_title
        text account_label
        text adapter_type
        text adapter_config_json
        text webhook_token_hash
        text icon_url
        text accent_color
        integer reset_hour_utc
        integer session_timeout_min
        integer sort_order
        boolean enabled
        text created_at
    }

    EXECUTION_RUNS {
        text id PK
        text source_id FK
        text external_run_id
        text game_day
        text status
        text summary
        text error_message
        text metrics_json
        text screenshot_path
        text started_at
        text finished_at
        integer duration_sec
        text created_at
    }

    EXECUTION_TASKS {
        text id PK
        text run_id FK
        text task_name
        text status
        text detail
        text error_message
        integer duration_sec
        integer order_index
        text updated_at
    }

    RAW_WEBHOOK_EVENTS {
        text id PK
        text source_id FK
        text run_id FK
        text idempotency_key
        text http_method
        text headers_json
        text query_json
        text raw_body
        text parse_status
        text parse_error
        text received_at
    }

    APP_SETTINGS {
        text key PK
        text value_json
        text updated_at
    }
```

> **Note:** `APP_SETTINGS` persists global dashboard preferences such as default UI `locale` (`"en"` | `"zh-CN"`), theme, timezone, history strip window (`7` | `14` days), and retention windows.

### 6.2 REST & SSE API Endpoints

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `POST / GET` | `/api/v1/webhooks/:sourceSlug` | Primary webhook receiver for all game agents (auth via Bearer, header, or `?token=`). |
| `GET` | `/api/v1/dashboard` | Returns all enabled `game_sources` hydrated with latest `execution_run`, its `execution_tasks[]`, error callout, and 7-day daily status summary. |
| `GET` | `/api/v1/events/stream` | Server-Sent Events (SSE) stream pushing `run.updated`, `source.updated`, and heartbeat pings. |
| `GET / POST` | `/api/v1/sources` | List configured game agents / create a new game agent card (returns generated webhook URL + token once). |
| `PATCH / DELETE` | `/api/v1/sources/:id` | Update card metadata, adapter type, custom mapping rules, reset hour, or delete source. |
| `POST` | `/api/v1/sources/:id/rotate-token` | Rotate a game source's webhook secret token. |
| `GET` | `/api/v1/sources/:id/runs` | Paginated execution run history for a game (`?limit=30&offset=0&status=failed`). |
| `GET` | `/api/v1/runs/:runId` | Detailed single run view with full task timeline, metrics, screenshot URL, and linked raw events. |
| `GET` | `/api/v1/sources/:id/raw-events` | Inspect recent raw webhook payloads and parse warnings for debugging. |
| `POST` | `/api/v1/raw-events/:eventId/test-parse` | Dry-run a modified Custom Mapping Rule against a real captured payload before saving. |
| `POST` | `/api/v1/raw-events/:eventId/reprocess` | Re-run the adapter & aggregator on a historical raw webhook event. |
| `GET` | `/api/v1/screenshots/:filename` | Serves saved WebP error/completion screenshots. |
| `GET / PATCH` | `/api/v1/settings` | Read or update global dashboard settings (default UI `locale`, history window, retention). |
| `GET / PUT` | `/api/v1/settings/theme` | Read active resolved theme (merged with `/data/theme.json`) or save/sync theme customization from Settings Page. |
| `POST` | `/api/v1/theme/assets/upload` | Upload custom background image (`.png`/`.jpg`/`.webp`), custom HTML animation (`.html`), font (`.woff2`/`.ttf`), or agent icon (`.png`/`.webp`/`.svg`/`.ico`) into `/data/themes/`. |
| `GET` | `/api/v1/theme/assets/:type/:filename` | Serves uploaded/volume-mounted theme assets (`backgrounds`, `fonts`, `icons`) with safe MIME headers (`Content-Security-Policy: sandbox` for `.svg`). |
| `GET / PATCH` | `/api/v1/settings/logging` | Read or update runtime logging settings (`level`, `retentionDays`, `maxFileSizeMb`, `rotationFrequency`, `compressRotated`). |
| `GET` | `/api/v1/logs/files` | Lists active and rotated log files in `/data/logs/` with timestamps and sizes. |
| `GET` | `/api/v1/logs/tail` | Filterable structured log viewer (`?file=...&level=...&component=...&q=...&limit=200`), supporting `.log` and `.log.gz`. |
| `GET` | `/api/v1/logs/download/:filename` | Downloads a specific log file for offline troubleshooting. |
| `GET` | `/api/v1/health` | Docker container healthcheck endpoint (`200 OK` + SQLite connectivity check). |

---

## 7. Web UI Design & Visual Mockups

### 7.1 Main Card-Based Dashboard View
![Main Card-Based Dashboard View](./assets/dashboard_ui_mockup.jpg)

### 7.2 Slide-Over Game Detail, History & Webhook Setup Drawer
![Slide-Over Game Detail Drawer](./assets/dashboard_drawer_mockup.jpg)

### 7.3 Consistent Game Card Anatomy

Every game card renders the exact same 4-zone structure regardless of the upstream agent:

1. **Card Header (Identity & Status):**
   - Game icon + Game Title (`Zenless Zone Zero`, `Genshin Impact`, `Arknights: Endfield`)
   - Subtle metadata subtitle showing Adapter + Account label (`OneDragon · Main`, `BetterGI · Asia`, `MaaEnd · MXU`)
   - High-contrast status pill (`SUCCESS`, `PARTIAL FAILED`, `FAILED`, `RUNNING`, `PENDING TODAY`)
   - Last execution timestamp + total duration (`Today, 08:05 AM · 11m 18s`)
2. **Most Recent Execution — Multi-Task Checklist:**
   - Segmented progress bar + ratio (`6/6 Tasks`, `4/5 Tasks`)
   - Compact task rows with status icons (`✓` passed, `✗` failed, `⚠` warning, `◌` running/skipped) and optional inline resource metrics (`Battery Charge (180/240)`).
3. **Conditional Error Callout Box (Only shown on errors/warnings):**
   - Rose-red tinted callout container directly on the card displaying the exact error code/message in monospace font.
   - If the webhook included a screenshot, displays a **"View Screenshot"** button that opens a full-resolution zoomable Lightbox modal.
4. **Past Execution History Strip (Footer):**
   - A 7-day (expandable to 14-day in settings) color-coded status strip (`Mon`–`Sun`) showing daily outcomes at a glance. Hovering any day shows a tooltip with the date, task ratio, and duration.
   - **"History & Logs →"** action opens the Slide-Over Detail Drawer.

### 7.4 Slide-Over Detail Drawer & Agent Setup Experience
Clicking any card or its **History & Logs →** link opens a 3-tab drawer without leaving the dashboard:
- **Tab 1 — Execution History:** Inspect the selected run's timestamped task timeline + side-by-side captured screenshot, plus a scrollable table of all past runs.
- **Tab 2 — Webhook Setup:** Displays the source's unique Webhook URL (with one-click Copy) AND pre-filled, agent-specific setup snippets for OneDragon, BetterGI, and MaaEnd, plus a **"Send Test Webhook"** button.
- **Tab 3 — Raw Payloads & Parser Lab:** Shows recent raw HTTP requests received by this card, parse status badges, an interactive JSONPath/Regex rule editor (for custom adapters), and one-click **"Test Rule"** and **"Reprocess"** buttons.

---

## 8. Internationalization (i18n) — English & Chinese

Because game automation communities span both Chinese-first tools (OneDragon, BetterGI, MaaEnd) and global users, the dashboard supports **English (`en`)** and **Simplified Chinese (`zh-CN`)** from Day 1, architected so additional languages (e.g., `ja`, `zh-TW`, `ko`) can be added with zero code changes.

### 8.1 Language Switching & Persistence
- **Top Bar Switcher:** A compact `EN / 中文` toggle sits in the top navigation bar next to `+ Add Agent` for instant, zero-reload switching.
- **Resolution Priority:** `localStorage("dashboard.locale")` (per-browser override) → `app_settings.locale` (persisted default in SQLite) → `navigator.language` auto-detection (`zh*` → `zh-CN`, otherwise `en`).
- **Locale-Aware Formatting:** Timestamps, relative times (`4m ago` / `4分钟前`), and 7-day weekday labels (`Mon–Sun` / `周一–周日`) use native `Intl.DateTimeFormat` and `Intl.RelativeTimeFormat` driven by the active locale.

### 8.2 Translation Boundaries (UI Chrome vs. Upstream Game Agent Text)

| Content Category | Localization Strategy | Example (`en` / `zh-CN`) |
| :--- | :--- | :--- |
| **UI Chrome & Status Pills** | Translated via `i18next` JSON namespaces (`common`, `dashboard`, `setup`, `errors`). | `PARTIAL FAILED` / `部分失败` · `PENDING TODAY` / `今日待执行` |
| **Agent Setup Guides** | Full bilingual setup instructions & config tips in `adapters.json`, keeping upstream UI menu terms accurate in both languages. | BetterGI `"Webhook Endpoint"` / `"Webhook 推送地址"` |
| **Known Event/Task Codes** | Built-in adapters emit optional `taskKey` i18n keys for standard codes (e.g., BetterGI `domain.end`, `tcg.end`) so known tasks render in the user's selected language. | `adapters.bettergi.events.domain_end` → `"Auto Domain"` / `"自动秘境"` |
| **Raw Upstream Messages & Errors** | Preserved **verbatim** as received from the game agent so exact error codes/logs are never altered or lost in translation. | `[task.error] 奖励界面模板匹配超时` |

### 8.3 Locale File Layout & Parity Guard
```text
web/src/locales/
├── index.ts              # SUPPORTED_LOCALES registry & i18next initialization
├── en/
│   ├── common.json       # Navigation, actions, statuses, date/time units
│   ├── dashboard.json    # KPIs, cards, filters, history drawer
│   ├── adapters.json     # Adapter names, known event labels, setup guides
│   └── settings.json     # Modal forms, custom rule lab, validation errors
└── zh-CN/
    ├── common.json
    ├── dashboard.json
    ├── adapters.json
    └── settings.json
```
An automated check script (`npm run i18n:check`) validates that every key in `en/*.json` exists in `zh-CN/*.json` (and vice versa) with matching interpolation placeholders, preventing missing translations during future development.

---

## 9. Theme & Appearance Customization (Colors, Fonts & Backgrounds)

Users can fully customize element/component colors, typography, and dashboard backgrounds either visually via the **in-app Settings Page** or declaratively via a **Theme Config File (`/data/theme.json`)**.

### 9.1 Dual Configuration & Resolution Flow

```mermaid
flowchart LR
    DEF["Built-in Preset Defaults\n(midnight-slate)"] --> MERGE["Theme Resolver\n(Zod Validated)"]
    FILE["/data/theme.json\n(Volume Config File + fs.watch)"] --> MERGE
    UI["Settings Page Editor\n(Live Preview + Save)"] <--> API["PUT /api/v1/settings/theme"]
    API --> FILE
    API --> DB[("SQLite app_settings\n(Mirror & Presets)")]
    MERGE --> CSS["Runtime CSS Variables\n& Font/Background Renderer"]
    API --> SSE["SSE theme.updated"] --> CSS
```

- **Settings Page (`Settings -> Appearance`):** Live-preview controls for presets, every color token, font selectors/uploads, and background mode (Color / Image / HTML Animation), plus **Import JSON**, **Export JSON**, and **Reset to Default**.
- **Declarative Config File (`/data/theme.json`, overridable via `THEME_CONFIG_PATH`):**
  - Loaded on container startup and watched via `fs.watch` so edits made by hand (or by an LLM agent) hot-reload live via SSE (`theme.updated`).
  - Saving in the Settings Page automatically writes clean, formatted JSON back to `/data/theme.json` (and mirrors to SQLite). If the user bind-mounts `/data/theme.json` read-only (`:ro`), the Settings Page gracefully displays a *"Managed by read-only config file"* notice while still allowing live preview and JSON export.

### 9.2 Customizable Theme Capabilities

#### A. Granular Element & Component Colors (CSS Custom Properties)
Tailwind CSS v4 tokens bind directly to runtime CSS variables updated on `:root`, giving instant zero-flicker recoloring across every element:
- **Surfaces & Glassmorphism:** `pageBg`, `headerBg`, `cardBg`, `cardBorder`, `drawerBg`, `inputBg`, `cardOpacity` (`0.4`–`1.0`), `cardBlurPx` (`0`–`24px` backdrop glass blur over images/animations), `cardRadiusPx`.
- **Typography Colors:** `textPrimary`, `textSecondary`, `textMuted`.
- **Brand & Interactive Controls:** `accentPrimary`, `accentHover`, `buttonText`, `focusRing`.
- **Semantic Status Tokens:** `statusSuccess`, `statusPartial`, `statusFailed`, `statusRunning`, `statusPending`, `errorBoxBg`, `errorBoxBorder`, `errorBoxText`.
- **Built-in Presets:** `Midnight Slate` (default dark), `Cyber Neon`, `Tactical Glass`, and `Warm Paper Light`.

#### B. Fonts & Typography
- **Three Independent Font Slots:** `display` (navbar & game titles), `body` (UI text & task lists), and `mono` (error callouts, timestamps, raw JSON), plus `baseFontSizePx` (`13`–`18`).
- **Three Font Sources:**
  1. **Offline-Safe Built-in Stacks:** System UI + `Inter` + `Noto Sans SC` (clean Chinese CJK rendering) + `JetBrains Mono`.
  2. **Optional Remote Stylesheet URL:** e.g., Google Fonts CSS URL when desired.
  3. **Self-Hosted Font Files (`/data/themes/fonts/`):** Upload `.woff2` / `.ttf` via Settings Page or mount directly into the volume; registered dynamically via `@font-face`.

#### C. Background Modes (`color` | `image` | `html`)

| Mode | Configuration Options | Rendering & Safety Architecture |
| :--- | :--- | :--- |
| **`color`** | Solid hex color or CSS linear/radial gradient string (e.g., `linear-gradient(135deg, #0b0f19, #172038)`). | Applied directly to the root viewport layer (`z-index: 0`). |
| **`image`** | Uploaded image (`/data/themes/backgrounds/*.webp/png/jpg`) or URL, `fit` (`cover`/`contain`/`tile`), `position`, `blurPx`, and `overlayOpacity` + `overlayColor` scrim. | Rendered as a fixed background layer with configurable dim/tint scrim so foreground cards and text remain high-contrast and legible. |
| **`html`** | **Built-in animated presets** (`aurora`, `starfield`, `cyber-grid`, `floating-orbs`, `helix-lab`) OR **custom HTML/CSS/JS** (inline snippet in Settings Page or file under `/data/themes/backgrounds/*.html`), plus `overlayOpacity` and `respectReducedMotion` toggle. | Rendered in a full-viewport fixed **`<iframe sandbox="allow-scripts">`** (`z-index: 0`, `pointer-events: none`) **without `allow-same-origin`**. Completely isolates custom animations/Canvas/WebGL from dashboard DOM, cookies, and API tokens. Active theme colors are optionally forwarded to the iframe via `postMessage`. |

#### D. Agent & Game Icons (`agentIcons`)
- **Balanced Default Sizing:** Card icons default to **`44px × 44px`** (`sizePx`, configurable `32–56px`) with **`12px`** corner radius (`radiusPx`, configurable `0–28px`) so they align cleanly with the 3-line card header stack without crowding the status pill. The slide-over detail drawer renders a compact `32px` companion icon.
- **Bundled Default Game Emblems (Offline-Safe SVGs):**
  - `onedragon` → `/icons/games/zzz.svg` (*Zenless Zone Zero*)
  - `bettergi` → `/icons/games/genshin.svg` (*Genshin Impact*)
  - `maaend` → `/icons/games/endfield.svg` (*Arknights: Endfield*)
  - `generic` → `/icons/games/generic.svg`, `custom` → `/icons/games/custom.svg`
- **Customization & Resolution Priority:** Configurable per adapter (`byAdapter`) or per individual card (`bySlug`) in **Settings → Appearance** or `/data/theme.json`, with custom icon uploads (`.png`/`.jpg`/`.webp`/`.svg`/`.ico`, max 2 MB) stored in `/data/themes/icons/`. Priority: `source.iconUrl` → `theme.agentIcons.bySlug[slug]` → `theme.agentIcons.byAdapter[adapterType]` → Lucide `Gamepad2` fallback.

### 9.3 Example `/data/theme.json` Schema

```json
{
  "$schema": "./theme.schema.json",
  "version": 1,
  "preset": "midnight-slate",
  "colors": {
    "pageBg": "#0B0F19",
    "headerBg": "#111827",
    "cardBg": "#111827",
    "cardBorder": "#1F2937",
    "drawerBg": "#0F172A",
    "textPrimary": "#F9FAFB",
    "textSecondary": "#9CA3AF",
    "textMuted": "#6B7280",
    "accentPrimary": "#10B981",
    "statusSuccess": "#10B981",
    "statusPartial": "#F59E0B",
    "statusFailed": "#EF4444",
    "statusRunning": "#06B6D4",
    "statusPending": "#64748B",
    "errorBoxBg": "#450A0A",
    "errorBoxBorder": "#991B1B",
    "errorBoxText": "#FCA5A5"
  },
  "surface": {
    "cardOpacity": 0.92,
    "cardBlurPx": 10,
    "cardRadiusPx": 14
  },
  "fonts": {
    "display": "Inter, 'Noto Sans SC', sans-serif",
    "body": "Inter, 'Noto Sans SC', sans-serif",
    "mono": "'JetBrains Mono', ui-monospace, monospace",
    "baseFontSizePx": 14,
    "customFontUrls": [],
    "uploadedFonts": []
  },
  "background": {
    "type": "html",
    "color": { "value": "linear-gradient(135deg, #0B0F19 0%, #111827 100%)" },
    "image": { "src": "", "fit": "cover", "position": "center", "blurPx": 0 },
    "html": { "preset": "aurora", "file": "", "inlineHtml": "" },
    "overlayColor": "#0B0F19",
    "overlayOpacity": 0.45,
    "respectReducedMotion": true
  },
  "agentIcons": {
    "sizePx": 44,
    "radiusPx": 12,
    "byAdapter": {
      "onedragon": "/icons/games/zzz.svg",
      "bettergi": "/icons/games/genshin.svg",
      "maaend": "/icons/games/endfield.svg",
      "generic": "/icons/games/generic.svg",
      "custom": "/icons/games/custom.svg"
    },
    "bySlug": {}
  }
}
```

---

## 10. Logging, Rotation & Troubleshooting

To make debugging webhook mismatches, adapter parse failures, and container health effortless, the server ships with structured logging, persistent file rotation (**default 30 days**), and an in-app troubleshooting log viewer.

### 10.1 Dual-Sink Structured Logging
- **Container `stdout`:** Always streams structured JSON logs via Fastify's built-in **Pino** logger so `docker compose logs` works natively with Docker's daemon log driver.
- **Persistent Rotating Files (`/data/logs/`):** Simultaneously writes structured NDJSON logs into `/data/logs/app.YYYY-MM-DD.log` via **`pino-roll`** (living inside the bind-mounted `/data` volume so logs survive container restarts/rebuilds while keeping the container root filesystem `read_only: true`).
- **Structured Context Fields:** Every log entry tags `timestamp`, `level`, `component` (`webhook` | `adapter` | `aggregator` | `screenshot` | `theme` | `sse` | `watchdog` | `http`), `reqId`, and—when applicable—`sourceSlug`, `runId`, `eventId`, and `durationMs`.
- **Automatic Secret Redaction:** Pino `redact` rules scrub `Authorization` headers, `X-Webhook-Token`, `?token=...` query parameters, and `DASHBOARD_PASSWORD` before writing to stdout or disk, so logs can be safely exported or shared for debugging.

### 10.2 Customizable Rotation & Retention Settings

Configurable both via **environment variables** (initial defaults) and live in the **Settings Page (`Settings -> Logs & Troubleshooting`)** without restarting the container:

| Setting | Env Variable | Default | Options / Range | Behavior |
| :--- | :--- | :--- | :--- | :--- |
| **Log Level** | `LOG_LEVEL` | `info` | `debug` \| `info` \| `warn` \| `error` | Can be switched to `debug` live in the UI when diagnosing a new game agent webhook. |
| **Retention Period** | `LOG_RETENTION_DAYS` | **`30`** | `1`–`365` days | Automatically deletes rotated log files older than `N` days on each rollover and via the daily watchdog. |
| **Rotation Schedule** | `LOG_ROTATION_FREQUENCY` | `daily` | `daily` \| `hourly` | Controls time-based rollover boundary (`app.YYYY-MM-DD.log`). |
| **Max File Size** | `LOG_MAX_FILE_SIZE_MB` | `20` | `5`–`200` MB | Rolls over early if a single file exceeds the size cap (protects homelab disk headroom). |
| **Gzip Compression** | `LOG_COMPRESS_ROTATED` | `true` | `true` \| `false` | Compresses closed historical logs to `.log.gz` to keep 30 days of logs to just a few MB. |

### 10.3 In-App Troubleshooting Log Viewer (`Settings -> Logs`)
- **Live Filterable Table:** Filter entries by date/file (including transparent `.log.gz` decompression), severity (`ERROR`, `WARN`, `INFO`, `DEBUG`), component (`webhook`, `adapter`, etc.), game source slug, or keyword search.
- **One-Click Export:** Download any daily log file (`GET /api/v1/logs/download/:filename`, protected by strict filename allowlist/path-traversal checks) for offline debugging or sharing with an LLM coding agent.
- **Cross-Linking:** Error entries containing a `sourceSlug` or `eventId` link directly to the corresponding game card's **Raw Payloads** tab for instant root-cause inspection.

---

## 11. LLM-Agent-Friendly Repository Design & Guidelines

The repository is intentionally structured as an **AI-agent-ready codebase** so coding agents (Antigravity, Claude Code, Codex, Cursor, Gemini CLI) can safely configure new game agents, extend dashboard features, and verify changes without guesswork.

### 11.1 Planned Agent Documentation & Scaffolding Layout

```text
GameAutoAgentDashboard/
├── AGENTS.md                           # Root entry point for all LLM agents (architecture invariants, commands, routing map)
├── docs/
│   ├── DESIGN.md                       # This system design document
│   └── agents/
│       ├── ADDING_AN_AGENT.md          # Step-by-step playbook: Path A (no-code custom rule) & Path B (built-in TS adapter)
│       ├── EXTENDING_DASHBOARD.md      # How to add DB migrations, API routes, card widgets, drawer tabs, or new locales
│       └── DEV_GUIDELINES.md           # Coding conventions, security invariants, testing rules, Docker checklist
├── packages/
│   └── shared/                         # Single source of truth: Zod schemas (events, theme.schema.json), adapter metadata
├── server/
│   └── src/
│       └── adapters/
│           ├── _template.adapter.ts    # Annotated boilerplate adapter for agents to copy & customize
│           ├── registry.ts             # Single registration point for built-in adapters
│           └── __fixtures__/           # Real sanitized webhook JSON/GET fixtures per game agent
│               ├── onedragon/
│               ├── bettergi/
│               └── maaend/
├── web/
│   ├── src/locales/{en,zh-CN}/         # Structured bilingual resource files
│   └── scripts/check-i18n.ts           # Key-parity validator
└── scripts/
    └── send-sample-webhook.ts          # Deterministic CLI tool to replay fixture webhooks against local/Docker server
```

### 11.2 What Each Agent Guide Will Cover

1. **`AGENTS.md` (Root Agent Orientation — Keep Concise & High-Signal):**
   - **Architecture Invariants (Do Not Violate):**
     - Raw webhook requests must always be persisted to `raw_webhook_events` *before* parsing (never drop unknown payloads).
     - Adapters must remain **pure, stateless functions** (`RawWebhookInput -> NormalizedEvent`) with zero direct DB or filesystem side effects.
     - All API request/response contracts live in `packages/shared` as Zod schemas—never duplicate types between `server/` and `web/`.
     - Never hardcode user-visible strings in React components—every label must use `t('namespace:key')` and pass `npm run i18n:check`.
     - Secrets/tokens must be SHA-256 hashed in SQLite and redacted from `raw_webhook_events` headers/queries.
   - **Standard Verification Commands:** Exact one-liners for `npm run typecheck`, `npm run test`, `npm run i18n:check`, `npm run build`, and `npm run webhook:sample -- --all`.
   - **Task Routing Table:** Directs an LLM agent straight to the right playbook based on user intent (*"Add a new game agent"* → `ADDING_AN_AGENT.md`, *"Add a UI feature / DB field / locale"* → `EXTENDING_DASHBOARD.md`, *"Modify backend/Docker"* → `DEV_GUIDELINES.md`).

2. **`docs/agents/ADDING_AN_AGENT.md` (Playbook for Configuring & Adding Game Agents):**
   - **Path A — Configure a New Agent via No-Code Custom Rules (Fastest, Zero Code):**
     - Explains how an agent can create a `custom` source via `POST /api/v1/sources`, capture a live payload, author a `CustomAdapterConfig` (JSONPath + Regex + status dictionary), dry-run it with `POST /api/v1/raw-events/:id/test-parse`, and save/reprocess.
   - **Path B — Build a First-Class Built-in Adapter (For Complex Multi-Event or Text Agents):**
     - Exact 6-step checklist:
       1. Save anonymized sample payloads (success, partial error, fatal error, screenshot) in `server/src/adapters/__fixtures__/<agent>/`.
       2. Copy `server/src/adapters/_template.adapter.ts` → `<agent>.adapter.ts` and implement `normalize()`.
       3. Register the adapter ID, metadata, and default reset hour in `packages/shared/src/adapters.ts` and `server/src/adapters/registry.ts`.
       4. Add bilingual adapter display strings, known event translations, and copy-paste setup guide snippets to `web/src/locales/en/adapters.json` and `web/src/locales/zh-CN/adapters.json`.
       5. Write fixture-backed unit tests in `server/src/adapters/__tests__/<agent>.adapter.test.ts`.
       6. Run `npm run test && npm run i18n:check` and fire a live end-to-end test via `npm run webhook:sample -- --agent <agent>`.

3. **`docs/agents/EXTENDING_DASHBOARD.md` (Dashboard Extension Playbook):**
   - **Database Changes:** Edit `server/src/db/schema.ts` row mappers and update the idempotent DDL in `server/src/db/client.ts`; always verify SQLite WAL compatibility and round-trip tests.
   - **UI Card & Drawer Extensions:** Explains the 4-zone card contract so new widgets (e.g., stamina/resin badges, custom metrics, new drawer tabs) remain visually consistent across all game agents.
   - **Adding a New Language:** Copy `web/src/locales/en/` → `web/src/locales/<locale>/`, register in `web/src/locales/index.ts`, run `npm run i18n:check`.
   - **Customizing Themes & HTML Background Animations:** Documents `theme.schema.json`, CSS variable token names, how to add a new built-in theme preset, and how to author safe sandboxed HTML/Canvas/CSS animation backgrounds that listen to `window.addEventListener("message", ...)` for live palette syncing.
   - **Post-Run Hooks (Future Outbound Alerts):** Documents the clean internal `EventBus` hook (`run.finalized`, `run.missed`) where future Discord/Bark/Telegram notifiers plug in without touching ingestion code.

4. **`docs/agents/DEV_GUIDELINES.md` (Repo-Specific Engineering Guidelines):**
   - Monorepo dependency boundaries (`web` and `server` depend on `shared`; never cross-import `server` ↔ `web`).
   - Error handling standards (Fastify error codes, structured Pino logs without leaking tokens).
   - Testing pyramid (pure adapter unit tests + Fastify `inject()` API integration tests + i18n parity check + fixture smoke test script).
   - Docker security rules (non-root `1000:1000`, `read_only: true`, `cap_drop: [ALL]`, pinned Alpine tags, multi-stage slim runner).

---

## 12. Docker Packaging, Security & Deployment

### 12.1 Multi-Stage Container Architecture
- **Stage 1 (`builder`):** `node:22-alpine` builds the `web/` Vite SPA and compiles the `server/` TypeScript bundle.
- **Stage 2 (`runner`):** Minimal `node:22-alpine` containing only compiled server JS, production dependencies (`fastify`, `sharp`, built-in `node:sqlite`), and the static `web/dist` assets. Runs as a non-root user (`node`, UID 1000).

### 12.2 Hardened Docker Compose Blueprint (`compose.yaml`)

```yaml
services:
  game-agent-dashboard:
    build:
      context: .
      dockerfile: Dockerfile
    container_name: game-agent-dashboard
    restart: unless-stopped
    user: "1000:1000"
    security_opt:
      - no-new-privileges:true
    cap_drop:
      - ALL
    read_only: true
    tmpfs:
      - /tmp:size=64m
    ports:
      - "${HOST_PORT:-3080}:3000"
    environment:
      NODE_ENV: production
      PORT: "3000"
      DATA_DIR: /data
      THEME_CONFIG_PATH: /data/theme.json
      TZ: "${TZ:-America/Los_Angeles}"
      BASE_URL: "${BASE_URL:-http://localhost:3080}"
      RETENTION_SCREENSHOT_DAYS: "30"
      RETENTION_RAW_EVENT_DAYS: "60"
      LOG_LEVEL: "${LOG_LEVEL:-info}"
      LOG_RETENTION_DAYS: "${LOG_RETENTION_DAYS:-30}"
      LOG_ROTATION_FREQUENCY: "${LOG_ROTATION_FREQUENCY:-daily}"
      LOG_MAX_FILE_SIZE_MB: "${LOG_MAX_FILE_SIZE_MB:-20}"
      LOG_COMPRESS_ROTATED: "${LOG_COMPRESS_ROTATED:-true}"
    volumes:
      - ./data:/data
    mem_limit: 512m
    cpus: 1.0
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://127.0.0.1:3000/api/v1/health"]
      interval: 30s
      timeout: 5s
      retries: 3
      start_period: 15s
    labels:
      com.agent.managed: "true"
      com.agent.project: "game-agent-dashboard"
      com.agent.description: "Game Auto Agent Webhook Dashboard"
```

### 12.3 Security Considerations
- **Per-Source Isolated Tokens:** Compromising or rotating one game agent's webhook URL never affects other games.
- **Secret Redaction:** Authorization headers and `?token=` query params are stripped before storing payloads in `raw_webhook_events`.
- **LAN-First Exposure:** Runs on your private network behind an optional HTTPS reverse proxy (e.g., `https://dashboard.example.com`). The Web UI is open on the LAN without a login gate, while every webhook ingestion endpoint strictly requires its per-source secret token.
- **Upload & HTML Animation Safety:** Strict MIME/magic-byte validation on Base64 screenshots, uploaded background images, and custom fonts; 10 MB HTTP body cap; randomized UUID filenames; and custom HTML backgrounds strictly isolated inside `<iframe sandbox="allow-scripts">` (no `allow-same-origin`) so untrusted/custom scripts cannot access dashboard state or API tokens.

---

## 13. Phased Implementation Plan

| Phase | Scope | Deliverables |
| :--- | :--- | :--- |
| **Phase 1 — Repo Foundation, Agent Docs & Core Backend** | Monorepo scaffold (`server` + `web` + `shared` incl. `theme.schema.json`), **`AGENTS.md` + `docs/agents/*` playbooks + `_template.adapter.ts`**, SQLite (`node:sqlite` WAL), **Pino rotating file logger (`/data/logs/`, 30-day default retention, secret redaction)**, Webhook Gateway, Raw Event Archiver, Screenshot Pipeline, Theme Config/Asset API (`/data/theme.json` + watcher), Built-in Adapters (`onedragon`, `bettergi`, `maaend`, `generic`, `custom`) with fixture unit tests, and `scripts/send-sample-webhook.ts`. | Working ingestion, logging & theme APIs, automated parser test suite, and complete LLM-agent onboarding docs. |
| **Phase 2 — Bilingual Card-Based Web UI (`en` / `zh-CN`)** | React + Tailwind v4 + **`i18next` (`en` & `zh-CN` namespaces + `EN / 中文` switcher + `npm run i18n:check`)**, runtime CSS-variable Theme Provider & sandboxed `BackgroundLayer`, 3-column Game Card Grid, KPI summary bar, live SSE updates, conditional Error Callout + Screenshot Lightbox, 7-day History Strip, Slide-Over Detail Drawer, and bilingual Add Agent + Setup Guide wizard. | Interactive bilingual Web UI matching the design mockups. |
| **Phase 3 — Settings Page (Appearance & Logs), Custom Rule Lab & Polish** | **Settings Page** (Appearance: color pickers, presets, font selectors/uploads, Color/Image/HTML Animation background editor with sandboxed iframe & Import/Export `theme.json`; **Logs & Troubleshooting**: runtime log level/rotation/retention controls + filterable log viewer & download), No-code Custom Mapping Rule editor (JSONPath/Regex), Raw Payload Inspector with live Dry-Run Test & Reprocess button, and Daily Reset Watchdog ("Pending Today" detection). | Fully customizable, observable, extensible multi-agent platform ready for any future game. |
| **Phase 4 — Docker Packaging & Deployment** | Multi-stage `Dockerfile`, hardened `compose.yaml`, end-to-end smoke tests via `send-sample-webhook.ts` for all 3 games, and self-hosted Docker deployment (optionally behind a reverse proxy). | Running production container accessible over LAN/HTTPS with verified live webhooks. |

---

## 14. Confirmed Design Decisions

All pre-implementation decisions have been finalized:

| Decision | Choice |
| :--- | :--- |
| **1. Multi-Account Support** | **Enabled** — supports multiple cards/accounts per game via `account_label` (e.g., `Main`, `Alt`). |
| **2. Dashboard Access Control** | **Open LAN Web UI** — no login gate on the local network; per-source secret tokens protect all webhook ingestion endpoints. |
| **3. Outbound Alerts** | **Visual status hub only for v1** — retains clean internal `EventBus` lifecycle hooks (`run.finalized`, `run.missed`) for optional future outbound alerts. |
| **4. Deployment Target** | **Self-hosted Docker Compose container** behind an optional local HTTPS reverse proxy. |
