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

function stripHtmlToPlainText(raw: string): string {
  if (!raw.includes("<")) return raw.trim();
  return raw
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:div|p|li|tr)>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

function summarizeCleanText(raw: string, maxLines = 2, maxLen = 240): string {
  const cleaned = stripHtmlToPlainText(raw);
  if (!cleaned) return "";
  const lines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const joined = lines.slice(0, maxLines).join(" · ");
  return joined.length > maxLen ? `${joined.slice(0, maxLen - 1)}…` : joined;
}

function mapStatusString(raw: string | undefined): RunStatus {
  if (!raw) return "unknown";
  const lower = raw.trim().toLowerCase();
  if (["success", "succeeded", "ok", "passed", "done", "completed", "0"].includes(lower)) {
    return "success";
  }
  if (["partial", "warning", "warn", "partial_failed", "interrupted", "incomplete", "stopped"].includes(lower)) {
    return "partial";
  }
  if (["fail", "failed", "error", "err", "exception", "timeout"].includes(lower)) {
    return "failed";
  }
  if (["cancel", "canceled", "cancelled", "aborted"].includes(lower)) {
    return "canceled";
  }
  if (["running", "started", "in_progress"].includes(lower)) {
    return "running";
  }
  return "unknown";
}

function mapTaskStatusString(raw: string | undefined): TaskStatus {
  const mapped = mapStatusString(raw);
  if (mapped === "success" || mapped === "failed" || mapped === "running") return mapped;
  if (mapped === "partial") return "warning";
  if (raw && ["skip", "skipped"].includes(raw.trim().toLowerCase())) return "skipped";
  return "success";
}

function parseRetransmitter(
  body: Record<string, unknown>,
  input: RawWebhookInput
): NormalizedEvent {
  const externalEventId =
    extractStringField(body, ["id"]) ?? getHeaderValue(input.headers, "idempotency-key");
  const occurredAt = toIsoOrFallback(body.timestamp, input.receivedAt);
  const level = (extractStringField(body, ["level"]) ?? "Info").toLowerCase();
  const rawContent = extractStringField(body, ["content", "message"]) ?? "";
  const cleanContent = stripHtmlToPlainText(rawContent);
  const type = (extractStringField(body, ["type"]) ?? "").toUpperCase();
  const runObj = asRecord(body.run);
  const topRunId = extractStringField(body, ["runId", "run_id"]);

  if (runObj) {
    const rawTasks = Array.isArray(runObj.tasks) ? runObj.tasks : [];
    const rawOutcome = extractStringField(runObj, ["outcome", "status"]);
    const explicitStatus = mapStatusString(rawOutcome);
    const isInterrupted =
      rawOutcome?.toLowerCase() === "interrupted" || runObj.partial === true;

    let status: RunStatus = explicitStatus !== "unknown" ? explicitStatus : "success";
    if (status === "success" && runObj.partial === true) {
      status = "partial";
    }

    const tasks: NormalizedTask[] = [];
    const errors: string[] = [];

    for (const item of rawTasks) {
      const rec = asRecord(item);
      if (!rec) continue;
      const name = extractStringField(rec, ["name", "taskName", "title"]) ?? "Task";
      let taskStatus = mapTaskStatusString(extractStringField(rec, ["status", "outcome", "state"]));
      // A run.summary represents an ended run, so no task inside it should remain stuck in "running"
      if (taskStatus === "running") {
        taskStatus =
          status === "success" ? "success" : status === "failed" ? "failed" : "warning";
      }
      const errorMsg = extractStringField(rec, ["error", "errorMessage", "reason"]);
      const rawDetail = extractStringField(rec, ["detail", "message"]);
      const detail = rawDetail ? stripHtmlToPlainText(rawDetail) : undefined;
      const durationSec =
        typeof rec.durationSeconds === "number"
          ? rec.durationSeconds
          : typeof rec.durationSec === "number"
            ? rec.durationSec
            : undefined;
      tasks.push({ name, status: taskStatus, detail, errorMessage: errorMsg, durationSec });
      if (taskStatus === "failed") {
        errors.push(errorMsg ? `${name}: ${errorMsg}` : name);
      }
    }

    if (status === "success" && tasks.some((t) => t.status === "failed")) {
      status = tasks.some((t) => t.status === "success") ? "partial" : "failed";
    }

    // For interrupted/partial summaries without durationSeconds (often flushed hours later on reconnect),
    // anchor occurredAt to the last log or startedAt so it lands on the actual execution day.
    let effectiveOccurredAt = occurredAt;
    let durationSec: number | undefined;
    const rawLogs = Array.isArray(runObj.logs) ? runObj.logs : [];
    let lastLogIso: string | undefined;
    for (const logItem of rawLogs) {
      const logRec = asRecord(logItem);
      const ts = extractStringField(logRec, ["timestamp"]);
      if (ts && !Number.isNaN(Date.parse(ts))) {
        if (!lastLogIso || Date.parse(ts) > Date.parse(lastLogIso)) {
          lastLogIso = new Date(Date.parse(ts)).toISOString();
        }
      }
    }

    if (typeof runObj.durationSeconds === "number" && Number.isFinite(runObj.durationSeconds)) {
      durationSec = Math.max(0, Math.round(runObj.durationSeconds));
    } else if (typeof runObj.durationSec === "number" && Number.isFinite(runObj.durationSec)) {
      durationSec = Math.max(0, Math.round(runObj.durationSec));
    } else if (isInterrupted) {
      const startIso =
        typeof runObj.startedAt === "string" && !Number.isNaN(Date.parse(runObj.startedAt))
          ? new Date(Date.parse(runObj.startedAt)).toISOString()
          : undefined;
      if (lastLogIso) {
        effectiveOccurredAt = lastLogIso;
      } else if (startIso) {
        effectiveOccurredAt = startIso;
      }
      if (startIso && lastLogIso) {
        durationSec = Math.max(0, Math.round((Date.parse(lastLogIso) - Date.parse(startIso)) / 1000));
      } else {
        durationSec = 0;
      }
    } else if (typeof runObj.startedAt === "string" && typeof runObj.finishedAt === "string") {
      const startMs = Date.parse(runObj.startedAt);
      const endMs = Date.parse(runObj.finishedAt);
      if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs >= startMs) {
        durationSec = Math.round((endMs - startMs) / 1000);
      }
    }

    const summaryText =
      summarizeCleanText(rawContent, 2, 240) || `${type || "RUN_SUMMARY"} (${tasks.length} tasks)`;

    let errorMessage: string | undefined;
    if (errors.length > 0) {
      errorMessage = errors.join(" | ");
    } else if (status === "failed") {
      errorMessage = summarizeCleanText(rawContent, 1, 200) || "MaaEnd run failed";
    } else if (status === "partial" && isInterrupted) {
      errorMessage = summarizeCleanText(rawContent, 1, 200) || "MaaEnd run interrupted";
    }

    return {
      kind: "run_snapshot",
      externalEventId,
      externalRunId: extractStringField(runObj, ["id", "runId"]) ?? topRunId,
      occurredAt: effectiveOccurredAt,
      status,
      summary: summaryText,
      errorMessage,
      durationSec,
      tasks: tasks.length > 0 ? tasks : undefined
    };
  }

  // RUNTIME_MSG or single event notification from Retransmitter
  const isError = level === "error" || level === "fatal" || level === "critical";
  const isWarn = level === "warn" || level === "warning";
  const taskName =
    extractStringField(body, ["task", "taskName", "instanceName"]) ??
    (type || "MXU Runtime");
  const conciseDetail = summarizeCleanText(rawContent, 2, 240);

  return {
    kind: "task_update",
    externalEventId,
    externalRunId: topRunId,
    occurredAt,
    summary: conciseDetail || type || "MaaEnd event",
    errorMessage: isError ? cleanContent || "Runtime error" : undefined,
    tasks: [
      {
        name: taskName,
        status: isError ? "failed" : isWarn ? "warning" : "success",
        detail: conciseDetail || undefined,
        errorMessage: isError ? cleanContent || undefined : undefined
      }
    ]
  };
}

function parseMfaAvalonia(text: string, occurredAt: string): NormalizedEvent {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const tasks: NormalizedTask[] = [];
  const errors: string[] = [];

  for (const line of lines) {
    if (/(?:失败|异常|错误|\bfailed\b|\berror\b)/i.test(line)) {
      tasks.push({ name: line.slice(0, 80), status: "failed", errorMessage: line });
      errors.push(line);
    } else if (/(?:成功|完成|\bsucceeded\b|\bsuccess\b|\bcompleted\b|\bdone\b)/i.test(line)) {
      tasks.push({ name: line.slice(0, 80), status: "success" });
    }
  }

  const failedCount = tasks.filter((t) => t.status === "failed").length;
  const passedCount = tasks.filter((t) => t.status === "success").length;
  let status: RunStatus = "success";
  if (failedCount > 0 && passedCount > 0) status = "partial";
  else if (failedCount > 0) status = "failed";

  return {
    kind: "run_snapshot",
    occurredAt,
    status,
    summary: lines[0]?.slice(0, 200) ?? text.slice(0, 200),
    errorMessage: errors.length > 0 ? errors.join(" | ") : undefined,
    tasks: tasks.length > 0 ? tasks : undefined
  };
}

export const maaEndAdapter: WebhookAdapter = {
  id: "maaend",

  normalize(input: RawWebhookInput): NormalizedEvent {
    const body = asRecord(input.parsedBody);
    const idempotencyKey = getHeaderValue(input.headers, "idempotency-key");

    // 1. MaaEnd-Webhook-Retransmitter structured JSON
    if (
      body &&
      typeof body.type === "string" &&
      (asRecord(body.run) !== null ||
        typeof body.instanceId === "string" ||
        typeof body.level === "string")
    ) {
      return parseRetransmitter(body, input);
    }

    // 2. MFAAvalonia custom webhook JSON ({ text } or { message })
    if (body) {
      const mfaText = extractStringField(body, ["text", "message", "content"]);
      if (mfaText) {
        return {
          ...parseMfaAvalonia(mfaText, toIsoOrFallback(body.timestamp, input.receivedAt)),
          externalEventId: idempotencyKey
        };
      }
    }

    // 3. Native MXU_WEBHOOK HTTP GET (or empty POST) via query params
    const task = getQueryValue(input.query, "task");
    const statusParam = getQueryValue(input.query, "status");
    const errorParam = getQueryValue(input.query, "error");
    const msgParam = getQueryValue(input.query, "msg") ?? getQueryValue(input.query, "message");
    const runEndParam = getQueryValue(input.query, "run_end");

    if (!task && !statusParam && !errorParam && !msgParam) {
      return {
        kind: "ping",
        externalEventId: idempotencyKey,
        occurredAt: input.receivedAt,
        status: "success",
        summary: "MXU_WEBHOOK trigger received"
      };
    }

    const mappedRunStatus = errorParam ? "failed" : mapStatusString(statusParam ?? "success");
    const taskStatus: TaskStatus =
      mappedRunStatus === "failed"
        ? "failed"
        : mappedRunStatus === "partial"
          ? "warning"
          : "success";

    const isFinal =
      runEndParam === "true" || runEndParam === "1" || (!task && statusParam !== undefined);

    return {
      kind: isFinal ? "run_snapshot" : "task_update",
      externalEventId: idempotencyKey,
      occurredAt: input.receivedAt,
      status: mappedRunStatus === "unknown" ? "success" : mappedRunStatus,
      summary: msgParam ?? task ?? `MXU_WEBHOOK (${mappedRunStatus})`,
      errorMessage: errorParam ?? (mappedRunStatus === "failed" ? msgParam : undefined),
      tasks: task
        ? [
            {
              name: task,
              status: taskStatus,
              detail: msgParam,
              errorMessage: errorParam
            }
          ]
        : undefined
    };
  }
};
