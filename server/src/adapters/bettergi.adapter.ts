import type { NormalizedEvent, TaskStatus } from "@game-dashboard/shared";
import {
  asRecord,
  extractStringField,
  toIsoOrFallback,
  type RawWebhookInput,
  type WebhookAdapter
} from "./types.js";

interface EventRule {
  taskName: string;
  taskKey: string;
  defaultStatus: TaskStatus;
}

const KNOWN_TASK_EVENTS: Record<string, EventRule> = {
  "domain.start": { taskName: "Auto Domain", taskKey: "adapters.bettergi.events.domain", defaultStatus: "running" },
  "domain.end": { taskName: "Auto Domain", taskKey: "adapters.bettergi.events.domain", defaultStatus: "success" },
  "domain.reward": { taskName: "Auto Domain", taskKey: "adapters.bettergi.events.domain", defaultStatus: "success" },
  "domain.retry": { taskName: "Auto Domain", taskKey: "adapters.bettergi.events.domain", defaultStatus: "warning" },
  "tcg.start": { taskName: "Genius Invokation TCG", taskKey: "adapters.bettergi.events.tcg", defaultStatus: "running" },
  "tcg.end": { taskName: "Genius Invokation TCG", taskKey: "adapters.bettergi.events.tcg", defaultStatus: "success" },
  "album.start": { taskName: "Auto Rhythm", taskKey: "adapters.bettergi.events.album", defaultStatus: "running" },
  "album.end": { taskName: "Auto Rhythm", taskKey: "adapters.bettergi.events.album", defaultStatus: "success" },
  "album.error": { taskName: "Auto Rhythm", taskKey: "adapters.bettergi.events.album", defaultStatus: "failed" },
  "task.error": { taskName: "Task Error", taskKey: "adapters.bettergi.events.task_error", defaultStatus: "failed" }
};

export const betterGiAdapter: WebhookAdapter = {
  id: "bettergi",

  normalize(input: RawWebhookInput): NormalizedEvent {
    const body = asRecord(input.parsedBody);
    if (!body) {
      throw new Error("BetterGI webhook requires a JSON object payload");
    }

    const eventCode = (extractStringField(body, ["event"]) ?? "unknown").toLowerCase();
    const message = extractStringField(body, ["message"]) ?? "";
    const resultCode = typeof body.result === "number" ? body.result : undefined;
    const occurredAt = toIsoOrFallback(body.timestamp, input.receivedAt);
    const screenshotRaw = extractStringField(body, ["screenshot"]);
    const screenshot = screenshotRaw
      ? /^https?:\/\//i.test(screenshotRaw)
        ? { url: screenshotRaw }
        : { base64: screenshotRaw }
      : undefined;

    if (eventCode === "notify.test") {
      return {
        kind: "ping",
        occurredAt,
        status: "success",
        summary: message || "BetterGI test notification"
      };
    }

    if (eventCode === "dragon.start" || eventCode === "group.start") {
      return {
        kind: "run_start",
        occurredAt,
        status: "running",
        summary: message || eventCode,
        screenshot
      };
    }

    if (eventCode === "task.cancel") {
      return {
        kind: "run_end",
        occurredAt,
        status: "canceled",
        summary: message || "Task canceled",
        errorMessage: message ? `[${eventCode}] ${message}` : `[${eventCode}]`,
        screenshot
      };
    }

    if (eventCode === "dragon.end" || eventCode === "group.end") {
      const hasErrorResult = resultCode !== undefined && resultCode !== 0;
      return {
        kind: "run_end",
        occurredAt,
        status: hasErrorResult ? "failed" : "success",
        summary: message || eventCode,
        errorMessage: hasErrorResult
          ? `[${eventCode}] ${message || "Execution ended with error"} (code ${resultCode})`
          : undefined,
        screenshot
      };
    }

    const hasErrorResult = resultCode !== undefined && resultCode !== 0;
    const rule = KNOWN_TASK_EVENTS[eventCode];

    if (rule) {
      const taskStatus: TaskStatus = hasErrorResult ? "failed" : rule.defaultStatus;
      const isFailure = taskStatus === "failed";
      const formattedError = isFailure
        ? `[${eventCode}] ${message || "Task failed"}${resultCode !== undefined ? ` (code ${resultCode})` : ""}`
        : undefined;

      return {
        kind: "task_update",
        occurredAt,
        summary: message || undefined,
        errorMessage: formattedError,
        tasks: [
          {
            name: rule.taskName,
            taskKey: rule.taskKey,
            status: taskStatus,
            detail: message || undefined,
            errorMessage: formattedError
          }
        ],
        screenshot
      };
    }

    // Forward-compatible handling for unrecognized BetterGI event codes
    const taskStatus: TaskStatus = hasErrorResult ? "failed" : "success";
    const formattedError = hasErrorResult
      ? `[${eventCode}] ${message || "Error"} (code ${resultCode})`
      : undefined;

    return {
      kind: "task_update",
      occurredAt,
      summary: message || eventCode,
      errorMessage: formattedError,
      tasks: [
        {
          name: eventCode,
          status: taskStatus,
          detail: message || undefined,
          errorMessage: formattedError
        }
      ],
      screenshot
    };
  }
};
