import type {
  NormalizedEvent,
  NormalizedTask,
  RunStatus,
  TaskStatus
} from "@game-dashboard/shared";
import {
  asRecord,
  extractStringField,
  getHeaderValue,
  getQueryValue,
  toIsoOrFallback,
  type RawWebhookInput,
  type WebhookAdapter
} from "./types.js";

function toRunStatus(raw: unknown): RunStatus {
  if (typeof raw !== "string") return "success";
  const lower = raw.trim().toLowerCase();
  if (["success", "ok", "passed", "completed", "done"].includes(lower)) return "success";
  if (["partial", "warning", "warn"].includes(lower)) return "partial";
  if (["failed", "fail", "error"].includes(lower)) return "failed";
  if (["canceled", "cancelled"].includes(lower)) return "canceled";
  if (["running", "started"].includes(lower)) return "running";
  return "unknown";
}

function toTaskStatus(raw: unknown): TaskStatus {
  const s = toRunStatus(raw);
  if (s === "success" || s === "failed" || s === "running") return s;
  if (s === "partial") return "warning";
  if (typeof raw === "string" && raw.toLowerCase().includes("skip")) return "skipped";
  return "success";
}

export const genericAdapter: WebhookAdapter = {
  id: "generic",

  normalize(input: RawWebhookInput): NormalizedEvent {
    const body = asRecord(input.parsedBody);
    const idempotencyKey = getHeaderValue(input.headers, "idempotency-key");

    if (!body) {
      const task = getQueryValue(input.query, "task");
      const status = getQueryValue(input.query, "status");
      const error = getQueryValue(input.query, "error");
      const text = input.rawBody.trim();
      if (task || status || error) {
        const mapped = error ? "failed" : toRunStatus(status ?? "success");
        return {
          kind: "run_snapshot",
          externalEventId: idempotencyKey,
          occurredAt: input.receivedAt,
          status: mapped,
          summary: task ?? text.slice(0, 200),
          errorMessage: error,
          tasks: task ? [{ name: task, status: error ? "failed" : toTaskStatus(status) }] : undefined
        };
      }
      return {
        kind: "run_snapshot",
        externalEventId: idempotencyKey,
        occurredAt: input.receivedAt,
        status: /fail|error/i.test(text) ? "failed" : "success",
        summary: text.slice(0, 200) || "Generic webhook received",
        errorMessage: /fail|error/i.test(text) ? text.slice(0, 500) : undefined
      };
    }

    const rawTasks = Array.isArray(body.tasks) ? body.tasks : [];
    const tasks: NormalizedTask[] = [];
    for (const item of rawTasks) {
      const rec = asRecord(item);
      if (!rec) continue;
      const name = extractStringField(rec, ["name", "title"]);
      if (!name) continue;
      tasks.push({
        name,
        status: toTaskStatus(rec.status),
        detail: extractStringField(rec, ["detail", "message"]),
        errorMessage: extractStringField(rec, ["error", "errorMessage"]),
        durationSec: typeof rec.durationSec === "number" ? rec.durationSec : undefined
      });
    }

    const errorMessage = extractStringField(body, ["error", "errorMessage"]);
    const status =
      typeof body.status === "string"
        ? toRunStatus(body.status)
        : errorMessage
          ? "failed"
          : tasks.some((t) => t.status === "failed")
            ? tasks.some((t) => t.status === "success")
              ? "partial"
              : "failed"
            : "success";

    const rawMetrics = asRecord(body.metrics);
    const metrics: Record<string, string | number> = {};
    if (rawMetrics) {
      for (const [k, v] of Object.entries(rawMetrics)) {
        if (typeof v === "string" || typeof v === "number") {
          metrics[k] = v;
        }
      }
    }

    const screenshotRaw = extractStringField(body, ["screenshot", "image"]);
    const screenshot = screenshotRaw
      ? /^https?:\/\//i.test(screenshotRaw)
        ? { url: screenshotRaw }
        : { base64: screenshotRaw }
      : undefined;

    return {
      kind: "run_snapshot",
      externalEventId: extractStringField(body, ["eventId", "id"]) ?? idempotencyKey,
      externalRunId: extractStringField(body, ["runId"]),
      occurredAt: toIsoOrFallback(body.timestamp, input.receivedAt),
      status,
      summary: extractStringField(body, ["summary", "title", "message", "content"]),
      errorMessage,
      durationSec: typeof body.durationSec === "number" ? body.durationSec : undefined,
      tasks: tasks.length > 0 ? tasks : undefined,
      metrics: Object.keys(metrics).length > 0 ? metrics : undefined,
      screenshot
    };
  }
};
