import { describe, expect, it } from "vitest";
import { customAdapter, dryRunCustomAdapter, isRegexSafe, resolveJsonPath } from "../custom.adapter.js";
import type { RawWebhookInput } from "../types.js";

describe("customAdapter & JSONPath/Regex engine", () => {
  it("resolves nested JSONPath expressions safely", () => {
    const doc = {
      result: {
        state: "ok",
        items: [{ name: "Task A" }, { name: "Task B" }]
      }
    };
    expect(resolveJsonPath(doc, "$.result.state")).toBe("ok");
    expect(resolveJsonPath(doc, "$.result.items[1].name")).toBe("Task B");
    expect(resolveJsonPath(doc, "$.result.items[*].name")).toEqual(["Task A", "Task B"]);
  });

  it("extracts nested tasks, status, error, and trace via JSONPath mode", () => {
    const payload = {
      result: {
        state: "WARN",
        msg: "Finished with issues",
        error: "Stage 3 timeout",
        tasks: [
          { title: "Check-in", code: "OK" },
          { title: "Stage 3", code: "ERR", reason: "Timeout" }
        ]
      }
    };
    const input: RawWebhookInput = {
      method: "POST",
      headers: {},
      query: {},
      rawBody: JSON.stringify(payload),
      parsedBody: payload,
      receivedAt: "2026-12-23T09:00:00.000Z"
    };

    const result = dryRunCustomAdapter(input, {
      mode: "jsonpath",
      fields: {
        status: "$.result.state",
        summary: "$.result.msg",
        errorMessage: "$.result.error",
        tasksArray: "$.result.tasks",
        taskName: "title",
        taskStatus: "code",
        taskError: "reason"
      },
      regexRules: [],
      statusMap: {
        ok: "success",
        err: "failed",
        warn: "partial"
      }
    });

    expect(result.normalized.status).toBe("partial");
    expect(result.normalized.tasks).toHaveLength(2);
    expect(result.normalized.tasks?.[1]?.status).toBe("failed");
    expect(result.normalized.errorMessage).toBe("Stage 3 timeout");
    expect(result.trace.some((t) => t.step === "field:status" && t.matched)).toBe(true);
  });

  it("extracts tasks and metrics via regex mode", () => {
    const raw = "TASK:Login:OK\nTASK:Arena:FAIL:Disconnected\nENERGY:145/200";
    const input: RawWebhookInput = {
      method: "POST",
      headers: {},
      query: {},
      rawBody: raw,
      parsedBody: null,
      receivedAt: "2026-12-23T09:00:00.000Z"
    };

    const result = dryRunCustomAdapter(input, {
      mode: "regex",
      fields: {},
      regexRules: [
        {
          pattern: "^TASK:(?<name>[^:]+):(?<status>OK|FAIL)(?::(?<error>.+))?$",
          flags: "gm",
          target: "tasks",
          defaultTaskStatus: "success"
        },
        {
          pattern: "^ENERGY:(?<value>\\d+/\\d+)$",
          flags: "gm",
          target: "metric",
          metricKey: "energy",
          defaultTaskStatus: "success"
        }
      ],
      statusMap: { ok: "success", fail: "failed" }
    });

    expect(result.normalized.status).toBe("partial");
    expect(result.normalized.tasks).toHaveLength(2);
    expect(result.normalized.tasks?.[1]?.errorMessage).toBe("Disconnected");
    expect(result.normalized.metrics?.energy).toBe("145/200");
  });

  it("rejects unsafe nested-quantifier regex patterns", () => {
    expect(isRegexSafe("(a+)+$")).toBe(false);
    expect(isRegexSafe("^TASK:(?<name>.+)$")).toBe(true);
    expect(isRegexSafe("[unclosed")).toBe(false);
  });

  it("supports hybrid mode, warnings for non-array tasksArray, and customAdapter.normalize", () => {
    const payload = {
      meta: { ts: "2026-12-23T10:00:00Z", dur: 42, shot: "https://example.com/s.png" },
      body: "ERR:Disk full\nSUM:Hybrid summary",
      notArray: "oops"
    };
    const input: RawWebhookInput = {
      method: "POST",
      headers: {},
      query: {},
      rawBody: JSON.stringify(payload),
      parsedBody: payload,
      receivedAt: "2026-12-23T09:00:00.000Z"
    };
    const result = dryRunCustomAdapter(input, {
      mode: "hybrid",
      fields: {
        timestamp: "$.meta.ts",
        durationSec: "$.meta.dur",
        screenshot: "$.meta.shot",
        tasksArray: "$.notArray",
        textBody: "$.body"
      },
      regexRules: [
        { pattern: "^ERR:(?<value>.+)$", flags: "gm", target: "error", defaultTaskStatus: "success" },
        { pattern: "^SUM:(?<value>.+)$", flags: "gm", target: "summary", defaultTaskStatus: "success" },
        { pattern: "(a+)+$", flags: "g", target: "error", defaultTaskStatus: "success" }
      ],
      statusMap: {}
    });

    expect(result.warnings).toHaveLength(2);
    expect(result.normalized.durationSec).toBe(42);
    expect(result.normalized.screenshot?.url).toBe("https://example.com/s.png");
    expect(result.normalized.errorMessage).toBe("Disk full");
    expect(result.normalized.summary).toBe("Hybrid summary");
    expect(result.normalized.status).toBe("failed");

    const viaAdapter = customAdapter.normalize(input, {
      mode: "hybrid",
      fields: { timestamp: "$.meta.ts" },
      regexRules: [],
      statusMap: {}
    });
    expect(viaAdapter.kind).toBe("run_snapshot");
  });
});
