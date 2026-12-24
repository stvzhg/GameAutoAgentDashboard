import type { NormalizedEvent, NormalizedTask, RunStatus } from "@game-dashboard/shared";
import {
  asRecord,
  extractStringField,
  toIsoOrFallback,
  type RawWebhookInput,
  type WebhookAdapter
} from "./types.js";

const SUCCESS_LIST_RE = /^(?:执行成功|成功任务|成功指令|已完成|Succeeded?|Passed?)\s*[:：]\s*(.+)$/i;
const FAILURE_LIST_RE = /^(?:执行失败|失败任务|失败指令|异常任务|Failed?)\s*[:：]\s*(.+)$/i;
const SKIPPED_LIST_RE = /^(?:跳过任务|跳过指令|未运行任务|未运行指令|已跳过|Skipped?)\s*[:：]\s*(.+)$/i;
const BATTERY_RE = /(?:当前)?(?:电量|体力|Battery)\s*[:：]\s*(\d+\s*\/\s*\d+)/i;
const TEST_RE = /(?:测试推送|测试通知|webhook\s*test|\bping\b)/i;
const FATAL_WORD_RE = /(?:全部失败|部分失败|执行失败|运行失败|启动失败|异常|错误|超时|失败❌|❌|\berror\b|\bfailed\b|\bexception\b)/i;
const PAREN_REASON_RE = /^(.+?)[（(]([^）)]+)[）)]$/;
const LEADING_DECORATION_RE = /^(?:[-*•]\s*)?(?:✅|✓|❌|✗|⚠️|⚠|⏭️|⏭|\[OK\]|\[SUCCESS\]|\[FAIL\]|\[FAILED\]|\[ERR\]|\[ERROR\]|\[WARN\]|\[WARNING\]|\[SKIP\]|\[SKIPPED\])\s*/i;

function splitTaskItems(raw: string): string[] {
  return raw
    .split(/[、,，;；]/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function upsertTask(tasks: NormalizedTask[], task: NormalizedTask): void {
  const idx = tasks.findIndex((t) => t.name === task.name);
  if (idx >= 0) {
    tasks[idx] = task;
  } else {
    tasks.push(task);
  }
}

export const oneDragonAdapter: WebhookAdapter = {
  id: "onedragon",

  normalize(input: RawWebhookInput): NormalizedEvent {
    const body = asRecord(input.parsedBody);
    const title = extractStringField(body, ["title", "header"]) ?? "";
    const content =
      extractStringField(body, ["content", "desp", "body", "text", "message"]) ??
      (body ? "" : input.rawBody.trim());
    const imageRaw = extractStringField(body, ["image", "screenshot"]);
    const occurredAt = toIsoOrFallback(body?.timestamp, input.receivedAt);

    const combined = `${title}\n${content}`.trim();
    if (TEST_RE.test(title) || (combined.length < 60 && TEST_RE.test(combined))) {
      return {
        kind: "ping",
        occurredAt,
        status: "success",
        summary: title || content || "OneDragon test push"
      };
    }

    const tasks: NormalizedTask[] = [];
    const errors: string[] = [];
    const metrics: Record<string, string | number> = {};

    const lines = content
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    for (const line of lines) {
      const batteryMatch = BATTERY_RE.exec(line);
      if (batteryMatch?.[1]) {
        metrics.battery = batteryMatch[1].replace(/\s+/g, "");
      }

      const unwrapped = line.replace(LEADING_DECORATION_RE, "").trim();

      const successMatch = SUCCESS_LIST_RE.exec(unwrapped);
      if (successMatch?.[1]) {
        for (const item of splitTaskItems(successMatch[1])) {
          upsertTask(tasks, { name: item, status: "success" });
        }
        continue;
      }

      const failureMatch = FAILURE_LIST_RE.exec(unwrapped);
      if (failureMatch?.[1]) {
        for (const item of splitTaskItems(failureMatch[1])) {
          const reasonMatch = PAREN_REASON_RE.exec(item);
          const taskName = reasonMatch?.[1]?.trim() ?? item;
          const reason = reasonMatch?.[2]?.trim();
          upsertTask(tasks, {
            name: taskName,
            status: "failed",
            errorMessage: reason
          });
          errors.push(reason ? `${taskName}: ${reason}` : taskName);
        }
        continue;
      }

      const skippedMatch = SKIPPED_LIST_RE.exec(unwrapped);
      if (skippedMatch?.[1]) {
        for (const item of splitTaskItems(skippedMatch[1])) {
          upsertTask(tasks, { name: item, status: "skipped" });
        }
        continue;
      }

      // Bullet / icon-prefixed task lines
      const stripped = line.replace(/^[-*•]\s*/, "");
      if (/^(?:✅|✓|\[OK\]|\[SUCCESS\])/i.test(stripped)) {
        const name = stripped.replace(/^(?:✅|✓|\[OK\]|\[SUCCESS\])\s*/i, "").trim();
        if (name) upsertTask(tasks, { name, status: "success" });
      } else if (/^(?:❌|✗|\[FAIL\]|\[FAILED\]|\[ERR\]|\[ERROR\])/i.test(stripped)) {
        const rawText = stripped.replace(/^(?:❌|✗|\[FAIL\]|\[FAILED\]|\[ERR\]|\[ERROR\])\s*/i, "").trim();
        const reasonMatch = PAREN_REASON_RE.exec(rawText);
        const name = reasonMatch?.[1]?.trim() ?? rawText;
        const reason = reasonMatch?.[2]?.trim();
        if (name) {
          upsertTask(tasks, { name, status: "failed", errorMessage: reason });
          errors.push(reason ? `${name}: ${reason}` : name);
        }
      } else if (/^(?:⚠|⚠️|\[WARN\]|\[WARNING\])/i.test(stripped)) {
        const name = stripped.replace(/^(?:⚠|⚠️|\[WARN\]|\[WARNING\])\s*/i, "").trim();
        if (name) upsertTask(tasks, { name, status: "warning" });
      }
    }

    const passedCount = tasks.filter((t) => t.status === "success").length;
    const failedCount = tasks.filter((t) => t.status === "failed").length;

    let status: RunStatus = "success";
    if (failedCount > 0 && passedCount > 0) {
      status = "partial";
    } else if (failedCount > 0 && passedCount === 0) {
      status = "failed";
    } else if (tasks.length === 0 && FATAL_WORD_RE.test(combined)) {
      status = "failed";
      if (content) errors.push(content);
    }

    const screenshot = imageRaw
      ? /^https?:\/\//i.test(imageRaw)
        ? { url: imageRaw }
        : { base64: imageRaw }
      : undefined;

    return {
      kind: "run_snapshot",
      occurredAt,
      status,
      summary: title || (lines[0]?.slice(0, 200) ?? undefined),
      errorMessage: errors.length > 0 ? errors.join(" | ") : undefined,
      tasks: tasks.length > 0 ? tasks : undefined,
      metrics: Object.keys(metrics).length > 0 ? metrics : undefined,
      screenshot
    };
  }
};
