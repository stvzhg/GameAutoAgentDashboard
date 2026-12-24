import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { oneDragonAdapter } from "../onedragon.adapter.js";
import type { RawWebhookInput } from "../types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixDir = path.resolve(__dirname, "../__fixtures__/onedragon");

function makeInput(parsedBody: unknown, rawBody = ""): RawWebhookInput {
  return {
    method: "POST",
    headers: { "content-type": "application/json" },
    query: {},
    rawBody: rawBody || JSON.stringify(parsedBody),
    parsedBody,
    receivedAt: "2026-12-23T07:18:00.000Z"
  };
}

describe("oneDragonAdapter", () => {
  it("parses all-success Chinese summary and extracts battery metric", () => {
    const payload = JSON.parse(fs.readFileSync(path.join(fixDir, "success.json"), "utf8"));
    const result = oneDragonAdapter.normalize(makeInput(payload));

    expect(result.kind).toBe("run_snapshot");
    expect(result.status).toBe("success");
    expect(result.tasks).toHaveLength(5);
    expect(result.tasks?.every((t) => t.status === "success")).toBe(true);
    expect(result.metrics?.battery).toBe("180/240");
    expect(result.errorMessage).toBeUndefined();
  });

  it("parses mixed success and failure lines with parenthetical error reasons as partial", () => {
    const payload = JSON.parse(fs.readFileSync(path.join(fixDir, "partial-error.json"), "utf8"));
    const result = oneDragonAdapter.normalize(makeInput(payload));

    expect(result.kind).toBe("run_snapshot");
    expect(result.status).toBe("partial");
    expect(result.tasks?.filter((t) => t.status === "success")).toHaveLength(3);
    const failed = result.tasks?.filter((t) => t.status === "failed") ?? [];
    expect(failed).toHaveLength(2);
    expect(failed[0]?.name).toBe("零号空洞");
    expect(failed[0]?.errorMessage).toBe("识别超时");
    expect(result.errorMessage).toContain("识别超时");
    expect(result.metrics?.battery).toBe("210/240");
    expect(result.screenshot?.base64).toContain("data:image/png;base64,");
  });

  it("treats fatal error without task list as failed", () => {
    const result = oneDragonAdapter.normalize(
      makeInput({
        title: "绝区零一条龙 - 异常中断",
        content: "游戏启动失败，进程未响应"
      })
    );
    expect(result.status).toBe("failed");
    expect(result.errorMessage).toContain("游戏启动失败");
  });

  it("supports Bark/ServerChan field aliases (desp/body)", () => {
    const result = oneDragonAdapter.normalize(
      makeInput({
        title: "OneDragon",
        desp: "✅ Daily Coffee\n❌ Hollow Zero (timeout)"
      })
    );
    expect(result.status).toBe("partial");
    expect(result.tasks).toHaveLength(2);
  });

  it("identifies test push notifications as ping", () => {
    const payload = JSON.parse(fs.readFileSync(path.join(fixDir, "ping.json"), "utf8"));
    const result = oneDragonAdapter.normalize(makeInput(payload));
    expect(result.kind).toBe("ping");
  });

  it("handles warning bullets and all-failed task lists", () => {
    const result = oneDragonAdapter.normalize(
      makeInput({
        title: "OneDragon",
        content: "⚠ Low battery\n❌ Coffee (not unlocked)"
      })
    );
    expect(result.status).toBe("failed");
    expect(result.tasks).toHaveLength(2);
    expect(result.tasks?.[0]?.status).toBe("warning");
    expect(result.tasks?.[1]?.errorMessage).toBe("not unlocked");
  });

  it("splits emoji-prefixed 成功指令 lists into individual tasks and marks 全部失败❌ as failed", () => {
    const okRes = oneDragonAdapter.normalize(
      makeInput({
        title: "一条龙运行通知",
        content:
          "一条龙运行完成：\n当前体力：20/240\n全部成功✅\n✅ 成功指令：兑换码, 邮件, 每日抽签, 咖啡店, 体力刷本\n⏭️ 跳过指令：周本"
      })
    );
    expect(okRes.status).toBe("success");
    expect(okRes.metrics?.battery).toBe("20/240");
    expect(okRes.tasks?.map((t) => `${t.name}:${t.status}`)).toEqual([
      "兑换码:success",
      "邮件:success",
      "每日抽签:success",
      "咖啡店:success",
      "体力刷本:success",
      "周本:skipped"
    ]);

    const failRes = oneDragonAdapter.normalize(
      makeInput({
        title: "一条龙运行通知",
        content: "一条龙运行完成：\n全部失败❌"
      })
    );
    expect(failRes.status).toBe("failed");
    expect(failRes.errorMessage).toContain("全部失败");
  });
});
