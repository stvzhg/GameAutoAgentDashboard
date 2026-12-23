# Repository Development Guidelines

## 1. Dependency Boundaries

```text
packages/shared  <──  server
packages/shared  <──  web
```

- `@game-dashboard/shared` must remain pure TypeScript + Zod (zero Node built-ins, zero browser globals).
- `server/` and `web/` must never import from each other.
- Use explicit `.js` extensions on relative ESM imports inside `packages/shared` and `server` (required by `moduleResolution: "NodeNext"`).

## 2. TypeScript & Error Handling Standards

- Keep `strict: true` and `noUncheckedIndexedAccess: true` green—never silence errors with `any` or blind `!` assertions.
- Validate all external boundaries (env vars, HTTP bodies, query params, `/data/theme.json`) with Zod.
- Return structured JSON error bodies from Fastify routes: `{ error: { code: string, message: string, details?: unknown } }`.
- Adapters should catch unexpected sub-field quirks gracefully and return the best `NormalizedEvent` possible rather than throwing, reserving thrown errors for truly unusable inputs (which `ingestion.service.ts` catches and records as `parse_status: "failed"`).

## 3. Security Invariants

- **Public Repository Privacy Policy (All Contributors & Agents):** Never commit personal information (real names, emails, usernames, game UIDs), private/LAN/homelab infrastructure details (RFC 1918/internal IPs, internal hostnames, personal domains, reverse-proxy/DNS host configs), local absolute user paths (`/Users/...`, `/home/...`, `C:\Users\...`), real secrets/tokens, `.env` files, or unredacted logs/screenshots anywhere in the repo (code, docs, fixtures, configs, comments, or commit messages). Use generic placeholders (`localhost`, `127.0.0.1`, `example.com`, `/data/...`) and audit `git diff --cached` before committing.
- **Webhook Auth:** Always hash tokens with SHA-256 and compare via `crypto.timingSafeEqual`. Accept tokens via `Authorization: Bearer`, `X-Webhook-Token`, or `?token=`.
- **Redaction:** Never persist raw tokens/passwords/cookies in `raw_webhook_events` or log files.
- **No dynamic code execution:** Never use `eval()`, `new Function()`, or unvalidated regexes on user-supplied strings.
- **File safety:** Validate all uploaded/served filenames against strict allowlist regexes + `path.resolve` prefix checks to prevent path traversal. Validate image magic bytes before decoding.
- **Iframe sandboxing:** Custom HTML backgrounds must use `sandbox="allow-scripts"` only (never `allow-same-origin`).

## 4. Logging Standards

- Use `getLogger(component)` or `request.log.child({ component })` with structured context fields:
  - Components: `webhook`, `adapter`, `aggregator`, `screenshot`, `theme`, `sse`, `watchdog`, `http`, `db`, `logs`.
  - Include `sourceSlug`, `runId`, `eventId`, and `durationMs` when relevant.
- Never log Base64 screenshot payloads or full webhook bodies at `info` level.
- Default rotation: daily rollover, 20 MB early rollover, gzip compression of closed logs, **30-day retention**.

## 5. Testing Pyramid

1. **Unit tests (`server/src/adapters/__tests__/`, `aggregator.service.test.ts`):** Pure, fast, fixture-backed. Aim for >= 90% coverage on adapters and aggregator.
2. **Integration tests (`server/src/__tests__/`):** Use `buildApp({ dataDir: tmpDir, ... })` + Fastify `app.inject()` with isolated temporary directories and SQLite DBs. Always call `await app.close()` in `afterEach`.
3. **Schema & contract guards:** `npm run schema:check` ensures `theme.schema.json` never drifts from Zod.
4. **Live smoke test:** `npm run webhook:sample -- --url http://127.0.0.1:3000 --all`.

## 6. Docker Hardening Checklist

- Multi-stage build using pinned `node:22-alpine`.
- Runs as non-root `node` user (`1000:1000`).
- `read_only: true` root filesystem with `tmpfs: ["/tmp:size=64m"]` and bind-mounted `/data` for SQLite, `theme.json`, screenshots, and rotating logs.
- `security_opt: ["no-new-privileges:true"]`, `cap_drop: ["ALL"]`, `restart: unless-stopped`, memory/CPU limits, and `/api/v1/health` healthcheck.
