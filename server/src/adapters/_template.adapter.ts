/**
 * Boilerplate Adapter Template
 * ----------------------------
 * Copy this file to `<agent>.adapter.ts` when adding a first-class built-in adapter.
 *
 * Rules (see docs/agents/ADDING_AN_AGENT.md):
 * 1. Keep `normalize()` 100% pure — NO database, filesystem, or network calls.
 * 2. Preserve original error messages verbatim in `errorMessage`.
 * 3. Emit optional `taskKey` values for known tasks/events so the UI translates them.
 * 4. Add fixture-backed unit tests in `server/src/adapters/__tests__/<agent>.adapter.test.ts`.
 */

import type { CustomAdapterConfig, NormalizedEvent, NormalizedTask } from "@game-dashboard/shared";
import { asRecord, extractStringField, toIsoOrFallback, type RawWebhookInput, type WebhookAdapter } from "./types.js";

export const templateAdapter: WebhookAdapter = {
  // Replace "generic" with your new AdapterType registered in packages/shared/src/sources.ts
  id: "generic",

  normalize(input: RawWebhookInput, _config?: CustomAdapterConfig | null): NormalizedEvent {
    const body = asRecord(input.parsedBody);
    const title = extractStringField(body, ["title"]);
    const message = extractStringField(body, ["message", "content"]) ?? input.rawBody.trim();
    const occurredAt = toIsoOrFallback(body?.timestamp, input.receivedAt);

    const tasks: NormalizedTask[] = [];
    // Parse upstream payload into NormalizedTask[] here

    return {
      kind: "run_snapshot",
      occurredAt,
      status: "success",
      summary: title ?? (message.slice(0, 200) || undefined),
      tasks: tasks.length > 0 ? tasks : undefined
    };
  }
};
