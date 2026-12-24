import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { betterGiAdapter } from "../bettergi.adapter.js";
import type { RawWebhookInput } from "../types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixDir = path.resolve(__dirname, "../__fixtures__/bettergi");

function makeInput(parsedBody: unknown): RawWebhookInput {
  return {
    method: "POST",
    headers: { "content-type": "application/json" },
    query: {},
    rawBody: JSON.stringify(parsedBody),
    parsedBody,
    receivedAt: "2026-12-23T00:05:00.000Z"
  };
}

describe("betterGiAdapter", () => {
  it("maps dragon.start to run_start", () => {
    const payload = JSON.parse(fs.readFileSync(path.join(fixDir, "dragon-start.json"), "utf8"));
    const res = betterGiAdapter.normalize(makeInput(payload));
    expect(res.kind).toBe("run_start");
    expect(res.status).toBe("running");
  });

  it("maps domain.end (result 0) to task_update with i18n taskKey", () => {
    const payload = JSON.parse(fs.readFileSync(path.join(fixDir, "domain-end.json"), "utf8"));
    const res = betterGiAdapter.normalize(makeInput(payload));
    expect(res.kind).toBe("task_update");
    expect(res.tasks?.[0]?.status).toBe("success");
    expect(res.tasks?.[0]?.taskKey).toBe("adapters.bettergi.events.domain");
  });

  it("maps task.error with result code 2 and screenshot", () => {
    const payload = JSON.parse(fs.readFileSync(path.join(fixDir, "task-error.json"), "utf8"));
    const res = betterGiAdapter.normalize(makeInput(payload));
    expect(res.kind).toBe("task_update");
    expect(res.tasks?.[0]?.status).toBe("failed");
    expect(res.errorMessage).toBe("[task.error] 奖励界面模板匹配超时 (code 2)");
    expect(res.screenshot?.base64).toBeDefined();
  });

  it("maps task.cancel to run_end canceled", () => {
    const res = betterGiAdapter.normalize(
      makeInput({
        event: "task.cancel",
        result: 0,
        message: "User aborted"
      })
    );
    expect(res.kind).toBe("run_end");
    expect(res.status).toBe("canceled");
  });

  it("maps dragon.end to run_end", () => {
    const payload = JSON.parse(fs.readFileSync(path.join(fixDir, "dragon-end.json"), "utf8"));
    const res = betterGiAdapter.normalize(makeInput(payload));
    expect(res.kind).toBe("run_end");
    expect(res.status).toBe("success");
  });

  it("maps notify.test to ping", () => {
    const res = betterGiAdapter.normalize(
      makeInput({ event: "notify.test", result: 0, message: "Test" })
    );
    expect(res.kind).toBe("ping");
  });

  it("handles unknown future event codes gracefully", () => {
    const res = betterGiAdapter.normalize(
      makeInput({ event: "fishing.end", result: 0, message: "Caught 5 fish" })
    );
    expect(res.kind).toBe("task_update");
    expect(res.tasks?.[0]?.name).toBe("fishing.end");
    expect(res.tasks?.[0]?.status).toBe("success");
  });

  it("throws on non-object payloads and marks dragon.end non-zero result as failed", () => {
    expect(() => betterGiAdapter.normalize(makeInput("not-an-object"))).toThrow();

    const failedEnd = betterGiAdapter.normalize(
      makeInput({ event: "dragon.end", result: 1, message: "Crash" })
    );
    expect(failedEnd.kind).toBe("run_end");
    expect(failedEnd.status).toBe("failed");
    expect(failedEnd.errorMessage).toContain("code 1");
  });

  it("treats group.start and group.end as task_update so they aggregate into the dragon run", () => {
    const groupStart = betterGiAdapter.normalize(
      makeInput({ event: "group.start", result: 0, message: "配置组日常周常启动" })
    );
    expect(groupStart.kind).toBe("task_update");
    expect(groupStart.tasks?.[0]?.name).toBe("配置组日常周常");
    expect(groupStart.tasks?.[0]?.status).toBe("running");

    const groupEnd = betterGiAdapter.normalize(
      makeInput({ event: "group.end", result: 0, message: "配置组日常周常结束" })
    );
    expect(groupEnd.kind).toBe("task_update");
    expect(groupEnd.tasks?.[0]?.name).toBe("配置组日常周常");
    expect(groupEnd.tasks?.[0]?.status).toBe("success");

    const genericGroup = betterGiAdapter.normalize(
      makeInput({ event: "group.end", result: 0, message: "" })
    );
    expect(genericGroup.tasks?.[0]?.name).toBe("Config Group");
    expect(genericGroup.tasks?.[0]?.taskKey).toBe("adapters.bettergi.events.group");
  });
});
