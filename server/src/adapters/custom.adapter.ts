import {
  CustomAdapterConfigSchema,
  type CustomAdapterConfig,
  type NormalizedEvent,
  type NormalizedTask,
  type RunStatus,
  type TaskStatus
} from "@game-dashboard/shared";
import { asRecord, toIsoOrFallback, type RawWebhookInput, type WebhookAdapter } from "./types.js";

export interface StepTrace {
  step: string;
  path?: string;
  pattern?: string;
  matched: boolean;
  value?: unknown;
}

export interface DryRunResult {
  normalized: NormalizedEvent;
  trace: StepTrace[];
  warnings: string[];
}

const MAX_REGEX_INPUT = 64 * 1024;
const UNSAFE_REGEX_PATTERN = /\((?:[^()\\]|\\.)*[+*](?:[^()\\]|\\.)*\)[+*]/;

export function isRegexSafe(pattern: string): boolean {
  if (pattern.length > 500) return false;
  if (UNSAFE_REGEX_PATTERN.test(pattern)) return false;
  try {
    // Validate compilation
    new RegExp(pattern);
    return true;
  } catch {
    return false;
  }
}

/**
 * Safe non-eval JSONPath walker supporting:
 *   $.a.b.c
 *   $.items[0].name
 *   $.items[*].name
 */
export function resolveJsonPath(root: unknown, rawPath: string): unknown {
  const cleaned = rawPath.trim().replace(/^\$\.?/, "");
  if (!cleaned) return root;

  const segments: Array<string | number | "*"> = [];
  const tokenRe = /([^.[\]]+)|\[(\d+|\*)\]/g;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(cleaned)) !== null) {
    if (match[1] !== undefined) {
      segments.push(match[1]);
    } else if (match[2] === "*") {
      segments.push("*");
    } else if (match[2] !== undefined) {
      segments.push(Number.parseInt(match[2], 10));
    }
  }

  let current: unknown[] = [root];
  let wildcardUsed = false;

  for (const seg of segments) {
    const next: unknown[] = [];
    for (const node of current) {
      if (node === null || node === undefined) continue;
      if (seg === "*") {
        wildcardUsed = true;
        if (Array.isArray(node)) {
          next.push(...node);
        }
      } else if (typeof seg === "number") {
        if (Array.isArray(node) && seg < node.length) {
          next.push(node[seg]);
        }
      } else {
        const rec = asRecord(node);
        if (rec && seg in rec) {
          next.push(rec[seg]);
        }
      }
    }
    current = next;
  }

  if (wildcardUsed) return current;
  return current.length > 0 ? current[0] : undefined;
}

function mapCustomStatus(
  raw: unknown,
  statusMap: Record<string, RunStatus | TaskStatus>
): RunStatus {
  if (raw === undefined || raw === null) return "unknown";
  const key = String(raw).trim().toLowerCase();

  for (const [mapKey, mapVal] of Object.entries(statusMap)) {
    if (mapKey.trim().toLowerCase() === key) {
      if (mapVal === "warning") return "partial";
      if (mapVal === "skipped") return "unknown";
      return mapVal as RunStatus;
    }
  }

  if (["success", "ok", "passed", "done", "0", "true"].includes(key)) return "success";
  if (["partial", "warn", "warning"].includes(key)) return "partial";
  if (["fail", "failed", "error", "err", "false"].includes(key)) return "failed";
  if (["cancel", "canceled", "cancelled"].includes(key)) return "canceled";
  if (["running", "in_progress"].includes(key)) return "running";
  return "unknown";
}

function mapCustomTaskStatus(
  raw: unknown,
  statusMap: Record<string, RunStatus | TaskStatus>
): TaskStatus {
  if (raw === undefined || raw === null) return "success";
  const key = String(raw).trim().toLowerCase();
  for (const [mapKey, mapVal] of Object.entries(statusMap)) {
    if (mapKey.trim().toLowerCase() === key) {
      if (mapVal === "partial") return "warning";
      if (mapVal === "canceled" || mapVal === "pending" || mapVal === "unknown") return "skipped";
      return mapVal as TaskStatus;
    }
  }
  const runStatus = mapCustomStatus(raw, {});
  if (runStatus === "success" || runStatus === "failed" || runStatus === "running") return runStatus;
  if (runStatus === "partial") return "warning";
  if (key.includes("skip")) return "skipped";
  return "success";
}

export function dryRunCustomAdapter(
  input: RawWebhookInput,
  rawConfig?: CustomAdapterConfig | null
): DryRunResult {
  const config = CustomAdapterConfigSchema.parse(rawConfig ?? {});
  const trace: StepTrace[] = [];
  const warnings: string[] = [];
  const root = input.parsedBody ?? {};
  const fields = config.fields;

  const getField = (name: string, pathExpr?: string): unknown => {
    if (!pathExpr) return undefined;
    const value = resolveJsonPath(root, pathExpr);
    trace.push({ step: `field:${name}`, path: pathExpr, matched: value !== undefined, value });
    return value;
  };

  let statusRaw: unknown;
  let summary: string | undefined;
  let errorMessage: string | undefined;
  let occurredAt = input.receivedAt;
  let durationSec: number | undefined;
  let screenshot: { base64?: string; url?: string } | undefined;
  const tasks: NormalizedTask[] = [];
  const metrics: Record<string, string | number> = {};

  if (config.mode === "jsonpath" || config.mode === "hybrid") {
    statusRaw = getField("status", fields.status);
    const titleVal = getField("title", fields.title);
    const summaryVal = getField("summary", fields.summary);
    summary =
      typeof summaryVal === "string"
        ? summaryVal
        : typeof titleVal === "string"
          ? titleVal
          : undefined;

    const errVal = getField("errorMessage", fields.errorMessage);
    if (typeof errVal === "string" && errVal.trim().length > 0) {
      errorMessage = errVal.trim();
    }

    const tsVal = getField("timestamp", fields.timestamp);
    if (tsVal !== undefined) {
      occurredAt = toIsoOrFallback(tsVal, input.receivedAt);
    }

    const durVal = getField("durationSec", fields.durationSec);
    if (typeof durVal === "number" && Number.isFinite(durVal)) {
      durationSec = Math.max(0, Math.round(durVal));
    }

    const shotVal = getField("screenshot", fields.screenshot);
    if (typeof shotVal === "string" && shotVal.trim().length > 0) {
      screenshot = /^https?:\/\//i.test(shotVal)
        ? { url: shotVal.trim() }
        : { base64: shotVal.trim() };
    }

    if (fields.tasksArray) {
      const arrVal = getField("tasksArray", fields.tasksArray);
      if (Array.isArray(arrVal)) {
        for (const item of arrVal) {
          const rec = asRecord(item);
          if (!rec) continue;
          const tName = fields.taskName
            ? resolveJsonPath(rec, fields.taskName)
            : rec.name;
          if (typeof tName !== "string" || !tName.trim()) continue;
          const tStatus = fields.taskStatus
            ? resolveJsonPath(rec, fields.taskStatus)
            : rec.status;
          const tDetail = fields.taskDetail
            ? resolveJsonPath(rec, fields.taskDetail)
            : rec.detail;
          const tError = fields.taskError
            ? resolveJsonPath(rec, fields.taskError)
            : rec.errorMessage;
          tasks.push({
            name: tName.trim(),
            status: mapCustomTaskStatus(tStatus, config.statusMap),
            detail: typeof tDetail === "string" ? tDetail : undefined,
            errorMessage: typeof tError === "string" ? tError : undefined
          });
        }
      } else if (arrVal !== undefined) {
        warnings.push(`tasksArray path "${fields.tasksArray}" did not resolve to an array`);
      }
    }
  }

  if (config.mode === "regex" || config.mode === "hybrid") {
    const textCandidate = fields.textBody
      ? getField("textBody", fields.textBody)
      : input.rawBody;
    const textSource = (typeof textCandidate === "string" ? textCandidate : input.rawBody).slice(
      0,
      MAX_REGEX_INPUT
    );

    for (const rule of config.regexRules) {
      if (!isRegexSafe(rule.pattern)) {
        warnings.push(`Rejected unsafe or invalid regex pattern: ${rule.pattern}`);
        trace.push({ step: `regex:${rule.target}`, pattern: rule.pattern, matched: false });
        continue;
      }

      const safeFlags = rule.flags.replace(/[^gimsuy]/g, "");
      const re = new RegExp(rule.pattern, safeFlags.includes("g") ? safeFlags : `${safeFlags}g`);
      let matchCount = 0;
      let match: RegExpExecArray | null;
      while ((match = re.exec(textSource)) !== null) {
        matchCount += 1;
        if (matchCount > 200) break;
        const groups = match.groups ?? {};
        const value = groups.value ?? match[1] ?? match[0];

        if (rule.target === "tasks") {
          const name = (groups.name ?? match[1] ?? "").trim();
          const status = groups.status
            ? mapCustomTaskStatus(groups.status, config.statusMap)
            : rule.defaultTaskStatus;
          if (name) {
            tasks.push({
              name,
              status,
              errorMessage: groups.error?.trim() || undefined
            });
          }
        } else if (rule.target === "error" && value && !errorMessage) {
          errorMessage = value.trim();
        } else if (rule.target === "summary" && value && !summary) {
          summary = value.trim();
        } else if (rule.target === "metric" && rule.metricKey && value) {
          metrics[rule.metricKey] = value.trim();
        }
        if (match[0].length === 0) re.lastIndex += 1;
      }
      trace.push({
        step: `regex:${rule.target}`,
        pattern: rule.pattern,
        matched: matchCount > 0,
        value: matchCount
      });
    }
  }

  let status = mapCustomStatus(statusRaw, config.statusMap);
  if (status === "unknown") {
    const failedCount = tasks.filter((t) => t.status === "failed").length;
    const passedCount = tasks.filter((t) => t.status === "success").length;
    if (failedCount > 0 && passedCount > 0) status = "partial";
    else if (failedCount > 0 || errorMessage) status = "failed";
    else if (passedCount > 0) status = "success";
  }

  return {
    normalized: {
      kind: "run_snapshot",
      externalEventId:
        typeof getField("externalEventId", fields.externalEventId) === "string"
          ? (resolveJsonPath(root, fields.externalEventId!) as string)
          : undefined,
      externalRunId:
        typeof getField("externalRunId", fields.externalRunId) === "string"
          ? (resolveJsonPath(root, fields.externalRunId!) as string)
          : undefined,
      occurredAt,
      status,
      summary,
      errorMessage,
      durationSec,
      tasks: tasks.length > 0 ? tasks : undefined,
      metrics: Object.keys(metrics).length > 0 ? metrics : undefined,
      screenshot,
      warnings: warnings.length > 0 ? warnings : undefined
    },
    trace,
    warnings
  };
}

export const customAdapter: WebhookAdapter = {
  id: "custom",
  normalize(input: RawWebhookInput, config?: CustomAdapterConfig | null): NormalizedEvent {
    return dryRunCustomAdapter(input, config).normalized;
  }
};
