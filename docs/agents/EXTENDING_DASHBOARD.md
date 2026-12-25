# Playbook: Extending the Dashboard

Use this guide when adding database fields, API endpoints, card widgets, languages, theme presets, or post-run hooks.

---

## 1. Adding a Database Column or Table

1. Edit `server/src/db/schema.ts` (TypeScript row interfaces & mappers) and mirror any new API fields in `packages/shared/src/`.
2. Update the idempotent DDL initializer (`INIT_SQL`) in `server/src/db/client.ts`.
3. Keep SQLite WAL constraints in mind: avoid long-running write transactions and always index foreign keys queried with `ORDER BY` / `WHERE`.
4. Add or update an integration test in `server/src/__tests__/` confirming schema creation and round-trip persistence.

---

## 2. Adding a REST API Endpoint

1. Define request/response Zod schemas in `packages/shared/src/` first.
2. Add or update a route plugin under `server/src/routes/`.
3. Register the route in `server/src/app.ts` under `/api/v1/...`.
4. Use Fastify's `request.log` (structured Pino logger with component tags) instead of `console.log`.
5. Add a Fastify `app.inject()` integration test under `server/src/__tests__/`.

---

## 3. Card Consistency Contract (4 Zones — Phase 2 UI)

Every game card renders the same 4-zone structure regardless of which agent sent the webhook:
1. **Header:** Icon + Game title + `adapter · accountLabel` subtitle + semantic status pill + timestamp/duration.
2. **Task Checklist:** Segmented progress bar + ratio + task rows with status icons and optional inline metrics.
3. **Conditional Error Callout:** Shown *only* when errors/warnings exist; monospace raw error text + optional **View Screenshot** button.
4. **History Strip Footer:** 7-day (configurable) color-coded status squares + **History & Logs →** drawer trigger.

When adding a new widget (e.g., resin/battery chip or server tag), place it inside the appropriate zone using `--ga-*` CSS variables so custom themes work automatically.

---

## 4. Theme Presets & Sandboxed HTML Background Animations

- **Theme schema:** Edit `packages/shared/src/theme.ts`, then run `npm run schema:generate` so `packages/shared/schemas/theme.schema.json` stays in sync (`npm run schema:check` enforces this).
- **Per-agent icons:** Default game icons live under `web/public/icons/games/*.svg` (`44px` default card size, `32–56px` configurable). Override by adapter (`agentIcons.byAdapter`) or by card slug (`agentIcons.bySlug`) via Settings → Appearance or `/data/theme.json`, or upload custom icons to `/data/themes/icons/`.
- **Adding a built-in preset:** Add a validated entry to `BUILTIN_THEME_PRESETS` in `packages/shared/src/theme.ts`.
- **Built-in HTML backgrounds:** Keep every preset as a standalone file under `web/src/theme/presets/*.html` (imported with Vite `?raw`, e.g. `aurora.html`, `cyber-grid.html`, `starfield.html`, `floating-orbs.html`, `helix-lab.html`). Declare palette defaults inside a `/*GA_CONFIG*/{...}/*END_GA_CONFIG*/` block; `buildPresetHtml()` / `injectThemeIntoHtml()` swaps in the active theme colors on load, and the file remains 100% standalone when exported or uploaded as a custom background into any compatible dashboard. Theme-specific agent icons go under `web/public/icons/themes/<preset>/` and must be original artwork.
- **Authoring a portable HTML animation background:**
  - Runs inside `<iframe sandbox="allow-scripts" referrerpolicy="no-referrer">` (**no `allow-same-origin`**).
  - Must be self-contained HTML/CSS/JS with no external CDNs, network calls, cookies, or storage APIs.
  - May optionally declare initial palette tokens via `/*GA_CONFIG*/{"bg":"#0B0F19","ink":"#F9FAFB","accent":"#10B981","accent2":"#06B6D4","warn":"#F59E0B","muted":"#6B7280","respectReducedMotion":true}/*END_GA_CONFIG*/`.
  - May listen for live theme token sync and throttled pointer messages (`~30fps`) from the parent dashboard:
    ```js
    window.addEventListener("message", (event) => {
      if (event.data?.type === "ga-theme-update") {
        const { colors, background } = event.data.theme;
        document.documentElement.style.setProperty("--bg", colors.pageBg);
        document.documentElement.style.setProperty("--accent", colors.accentPrimary);
        // background?.respectReducedMotion controls reduced-motion enforcement
      } else if (event.data?.type === "pointer") {
        const { x, y } = event.data; // viewport coordinates
      }
    });
    ```
  - Respect `@media (prefers-reduced-motion: reduce)` and `respectReducedMotion`.

---

## 5. Adding a New UI Language (Phase 2+)

1. Copy `web/src/locales/en/` to `web/src/locales/<locale>/`.
2. Translate all JSON values while preserving `{{interpolation}}` placeholders verbatim.
3. Register the locale in `web/src/locales/index.ts`.
4. Run `npm run i18n:check` (introduced in Phase 2) to verify 100% key and placeholder parity.

---

## 6. Post-Run Hooks (Future Outbound Alerts)

`server/src/services/event-bus.ts` emits typed lifecycle events outside the ingestion transaction:
- `run.finalized`: fired when a run transitions to `success`, `partial`, `failed`, or `canceled`.
- `run.missed`: reserved for daily reset missed-run notifications.

Attach future Discord/Bark/Telegram/SMTP notifiers by subscribing to `eventBus`—never put outbound HTTP calls inside adapters or `ingestion.service.ts`.
