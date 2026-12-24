import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { maaEndAdapter } from "../maaend.adapter.js";
import type { RawWebhookInput } from "../types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixDir = path.resolve(__dirname, "../__fixtures__/maaend");

function makePost(parsedBody: unknown, headers: Record<string, string> = {}): RawWebhookInput {
  return {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    query: {},
    rawBody: JSON.stringify(parsedBody),
    parsedBody,
    receivedAt: "2026-12-23T06:50:00.000Z"
  };
}

describe("maaEndAdapter", () => {
  it("parses Retransmitter RUN_SUMMARY with nested tasks and durationSec", () => {
    const payload = JSON.parse(
      fs.readFileSync(path.join(fixDir, "retransmitter-summary.json"), "utf8")
    );
    const res = maaEndAdapter.normalize(makePost(payload, { "idempotency-key": "evt_01JFK9X20001" }));
    expect(res.kind).toBe("run_snapshot");
    expect(res.status).toBe("success");
    expect(res.externalEventId).toBe("evt_01JFK9X20001");
    expect(res.durationSec).toBe(255);
    expect(res.tasks).toHaveLength(5);
  });

  it("parses Retransmitter RUNTIME_MSG Error level", () => {
    const payload = JSON.parse(
      fs.readFileSync(path.join(fixDir, "retransmitter-error.json"), "utf8")
    );
    const res = maaEndAdapter.normalize(makePost(payload));
    expect(res.kind).toBe("task_update");
    expect(res.tasks?.[0]?.status).toBe("failed");
    expect(res.errorMessage).toContain("timed out");
  });

  it("parses MFAAvalonia { text } payloads", () => {
    const payload = JSON.parse(fs.readFileSync(path.join(fixDir, "mfa-avalonia.json"), "utf8"));
    const res = maaEndAdapter.normalize(makePost(payload));
    expect(res.kind).toBe("run_snapshot");
    expect(res.status).toBe("partial");
    expect(res.tasks?.filter((t) => t.status === "success")).toHaveLength(2);
    expect(res.tasks?.filter((t) => t.status === "failed")).toHaveLength(1);
  });

  it("parses native MXU_WEBHOOK GET trigger with query params", () => {
    const res = maaEndAdapter.normalize({
      method: "GET",
      headers: {},
      query: { task: "daily_routine", status: "success" },
      rawBody: "",
      parsedBody: null,
      receivedAt: "2026-12-23T06:52:00.000Z"
    });
    expect(res.kind).toBe("task_update");
    expect(res.tasks?.[0]?.name).toBe("daily_routine");
    expect(res.tasks?.[0]?.status).toBe("success");
  });

  it("treats bare MXU_WEBHOOK GET request as ping", () => {
    const res = maaEndAdapter.normalize({
      method: "GET",
      headers: {},
      query: {},
      rawBody: "",
      parsedBody: null,
      receivedAt: "2026-12-23T06:52:00.000Z"
    });
    expect(res.kind).toBe("ping");
  });

  it("handles MXU_WEBHOOK error & run_end=true and Retransmitter Warn/Info messages", () => {
    const errGet = maaEndAdapter.normalize({
      method: "GET",
      headers: {},
      query: { task: "base", error: "Popup stuck", run_end: "true" },
      rawBody: "",
      parsedBody: null,
      receivedAt: "2026-12-23T06:52:00.000Z"
    });
    expect(errGet.kind).toBe("run_snapshot");
    expect(errGet.status).toBe("failed");
    expect(errGet.errorMessage).toBe("Popup stuck");

    const warnMsg = maaEndAdapter.normalize(
      makePost({
        id: "evt-warn",
        type: "RUNTIME_MSG",
        level: "Warn",
        instanceName: "Endfield-Alt",
        content: "Slow recognition"
      })
    );
    expect(warnMsg.tasks?.[0]?.status).toBe("warning");
    expect(warnMsg.tasks?.[0]?.name).toBe("Endfield-Alt");

    const mixedRun = maaEndAdapter.normalize(
      makePost({
        id: "evt-mix",
        type: "RUN_SUMMARY",
        level: "Info",
        run: {
          tasks: [
            { name: "T1", status: "ok" },
            { name: "T2", status: "failed", error: "crash" },
            { name: "T3", status: "skipped" }
          ]
        }
      })
    );
    expect(mixedRun.status).toBe("partial");
    expect(mixedRun.tasks?.[2]?.status).toBe("skipped");
  });

  it("extracts runId, durationSeconds, interrupted outcome, and strips inline HTML from Retransmitter payloads", () => {
    const htmlLog = maaEndAdapter.normalize(
      makePost({
        id: "log-html-1",
        type: "log",
        timestamp: "2026-12-23T12:19:05.000Z",
        instanceId: "inst-1",
        instanceName: "Profile A",
        level: "focus",
        runId: "run-abc-123",
        content:
          '<div style="color:#00bfff;">获得以下物品：</div><div><span><img src="data:image/png;base64,AAAA" /><span>素材 ×1</span></span></div>'
      })
    );
    expect(htmlLog.kind).toBe("task_update");
    expect(htmlLog.externalRunId).toBe("run-abc-123");
    expect(htmlLog.summary).not.toContain("<div");
    expect(htmlLog.summary).not.toContain("base64");
    expect(htmlLog.summary).toContain("素材 ×1");

    const interrupted = maaEndAdapter.normalize(
      makePost({
        id: "run-abc-123",
        type: "run.summary",
        timestamp: "2026-12-23T12:20:00.000Z",
        instanceId: "inst-1",
        instanceName: "Profile A",
        level: "interrupted",
        runId: "run-abc-123",
        content: "Profile A · 连接中断\r\n本轮起点未完整捕获",
        run: {
          id: "run-abc-123",
          outcome: "interrupted",
          durationSeconds: 73,
          partial: true,
          tasks: [
            { name: "TaskOne", status: "succeeded" },
            { name: "TaskTwo", status: "running" }
          ]
        }
      })
    );
    expect(interrupted.kind).toBe("run_snapshot");
    expect(interrupted.externalRunId).toBe("run-abc-123");
    expect(interrupted.status).toBe("partial");
    expect(interrupted.durationSec).toBe(73);
    expect(interrupted.errorMessage).toContain("连接中断");
    expect(interrupted.tasks?.[1]?.status).toBe("warning");

    // Delayed interrupted flush without durationSeconds should anchor to actual execution time, not next-day reconnect
    const delayedInterrupted = maaEndAdapter.normalize(
      makePost({
        id: "run-delayed-1",
        type: "run.summary",
        timestamp: "2026-12-23T21:32:22.000Z",
        instanceId: "inst-1",
        instanceName: "Profile A",
        level: "interrupted",
        runId: "run-delayed-1",
        content: "Profile A · 连接中断",
        run: {
          id: "run-delayed-1",
          outcome: "interrupted",
          startedAt: "2026-12-23T12:27:21.000Z",
          finishedAt: "2026-12-23T21:32:22.000Z",
          partial: true,
          tasks: [{ name: "TaskTwo", status: "running" }],
          logs: [{ timestamp: "2026-12-23T12:27:25.000Z", type: "info", message: "Started" }]
        }
      })
    );
    expect(delayedInterrupted.occurredAt).toBe("2026-12-23T12:27:25.000Z");
    expect(delayedInterrupted.durationSec).toBe(4);
    expect(delayedInterrupted.tasks?.[0]?.status).toBe("warning");
  });
});
