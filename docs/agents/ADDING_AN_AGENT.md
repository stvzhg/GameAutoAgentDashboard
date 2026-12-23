# Playbook: Configuring & Adding a New Game Agent

There are two paths to integrate a new game automation agent with **Game Auto Agent Dashboard**:

- **Path A (No-Code / Runtime):** Use `adapter_type: "custom"` with declarative JSONPath + Regex rules via the REST API or UI. Best for one-off scripts, personal bots, or quick onboarding without redeploying the container.
- **Path B (First-Class Built-in Adapter):** Write a pure TypeScript adapter in `server/src/adapters/`. Best for popular game agents with complex event streams, multi-line localized summaries, or reusable setup guides.

---

## Path A — Configure via Custom Mapping Rule (Zero Code)

1. **Create a source:**
   ```bash
   curl -fsS -X POST http://127.0.0.1:3000/api/v1/sources \
     -H "Content-Type: application/json" \
     -d '{
       "slug": "hsr-main",
       "name": "HSR Auto",
       "gameTitle": "Honkai: Star Rail",
       "accountLabel": "Main",
       "adapterType": "custom",
       "resetHourUtc": 20
     }'
   ```
   Save the returned `webhookUrl` and `webhookToken` (shown only once).

2. **Send one real sample payload** from the game agent to `webhookUrl`. Even before rules are configured, the raw request is archived verbatim in `raw_webhook_events`.

3. **Inspect the captured event ID:**
   ```bash
   curl -fsS http://127.0.0.1:3000/api/v1/sources/<sourceId>/raw-events
   ```

4. **Dry-run a `CustomAdapterConfig`** against the real event (does not mutate DB):
   ```bash
   curl -fsS -X POST http://127.0.0.1:3000/api/v1/raw-events/<eventId>/test-parse \
     -H "Content-Type: application/json" \
     -d '{
       "mode": "hybrid",
       "fields": {
         "status": "$.result.state",
         "summary": "$.result.message",
         "errorMessage": "$.result.error",
         "tasksArray": "$.result.tasks",
         "taskName": "name",
         "taskStatus": "status",
         "screenshot": "$.screenshot"
       },
       "statusMap": {
         "ok": "success",
         "done": "success",
         "err": "failed"
       }
     }'
   ```
   Verify `normalized`, `trace`, and `warnings`.

5. **Save rules on the source & reprocess history:**
   ```bash
   curl -fsS -X PATCH http://127.0.0.1:3000/api/v1/sources/<sourceId> \
     -H "Content-Type: application/json" \
     -d '{ "adapterConfig": { ... } }'

   curl -fsS -X POST http://127.0.0.1:3000/api/v1/raw-events/<eventId>/reprocess
   ```

### Supported `CustomAdapterConfig` Safety Rules
- Paths use a safe non-`eval` JSONPath walker (supports `$`, dot notation, numeric indices `[0]`, and `[*]` wildcards).
- Regex rules reject dangerous nested quantifiers (basic ReDoS guard) and truncate input to 64 KB before matching.

---

## Path B — Build a First-Class Built-in Adapter (6 Steps)

1. **Collect sanitized fixtures:**
   Add real anonymized payloads under `server/src/adapters/__fixtures__/<agent>/` (e.g., `success.json`, `partial-error.json`, `fatal-error.json`). Never commit real webhook tokens or private identifiers.

2. **Copy the template adapter:**
   ```bash
   cp server/src/adapters/_template.adapter.ts server/src/adapters/<agent>.adapter.ts
   ```
   Implement `normalize(input: RawWebhookInput, config?: AdapterConfig): NormalizedEvent`.
   - Keep it **100% pure** (no DB, no FS, no network).
   - Populate `taskKey` on well-known task/event codes so Phase 2 UI translates them between `en` and `zh-CN`.
   - Keep raw error messages **verbatim** in `errorMessage`.

3. **Register metadata & adapter:**
   - Add `<agent>` to `AdapterTypeSchema` in `packages/shared/src/sources.ts`.
   - Add default metadata (display name, supported methods, default reset hour, setup hints) in `packages/shared/src/adapters.ts`.
   - Register the adapter instance in `server/src/adapters/registry.ts`.

4. **Add bilingual UI metadata (Phase 2+):**
   Add matching entries in `web/src/locales/en/adapters.json` and `web/src/locales/zh-CN/adapters.json` (name, known `events.*` labels, copy-paste setup guide).

5. **Write unit tests backed by fixtures:**
   Create `server/src/adapters/__tests__/<agent>.adapter.test.ts` testing success, partial failure, fatal failure, edge cases, and screenshot extraction.

6. **Verify end-to-end:**
   - Run `npm run verify`.
   - Optionally add a sample scenario to `scripts/send-sample-webhook.ts` and test against a running server.
