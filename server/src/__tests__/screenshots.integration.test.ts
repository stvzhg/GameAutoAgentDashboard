import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp, type AppContext } from "../app.js";

const VALID_PNG_1X1 =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

describe("screenshots integration", () => {
  let tmpDir: string;
  let ctx: AppContext;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ga-shots-"));
    ctx = await buildApp({
      dataDir: tmpDir,
      nodeEnv: "test",
      enableStdoutLogs: false,
      disableTimers: true
    });
  });

  afterEach(async () => {
    await ctx.app.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("converts valid base64 PNG screenshot to WebP and blocks path traversal", async () => {
    const srcRes = await ctx.app.inject({
      method: "POST",
      url: "/api/v1/sources",
      payload: {
        slug: "bgi-shot",
        name: "BetterGI",
        gameTitle: "Genshin Impact",
        adapterType: "bettergi"
      }
    });
    const { webhookToken } = srcRes.json() as { webhookToken: string };

    const hookRes = await ctx.app.inject({
      method: "POST",
      url: "/api/v1/webhooks/bgi-shot",
      headers: { authorization: `Bearer ${webhookToken}` },
      payload: {
        event: "task.error",
        result: 2,
        message: "Match timeout",
        screenshot: VALID_PNG_1X1
      }
    });
    expect(hookRes.statusCode).toBe(200);
    const runId = hookRes.json().runId as string;

    const runRes = await ctx.app.inject({ method: "GET", url: `/api/v1/runs/${runId}` });
    const shotUrl = runRes.json().run.screenshotUrl as string;
    expect(shotUrl).toMatch(/^\/api\/v1\/screenshots\/.+\.webp$/);

    const imgRes = await ctx.app.inject({ method: "GET", url: shotUrl });
    expect(imgRes.statusCode).toBe(200);
    expect(imgRes.headers["content-type"]).toBe("image/webp");

    // Path traversal must be rejected
    const trav = await ctx.app.inject({
      method: "GET",
      url: "/api/v1/screenshots/..%2Fdashboard.db"
    });
    expect(trav.statusCode).toBe(404);
  });

  it("rejects spoofed non-image base64 payload", async () => {
    const srcRes = await ctx.app.inject({
      method: "POST",
      url: "/api/v1/sources",
      payload: {
        slug: "bgi-bad-shot",
        name: "BetterGI",
        gameTitle: "Genshin Impact",
        adapterType: "bettergi"
      }
    });
    const { webhookToken } = srcRes.json() as { webhookToken: string };
    const fakeB64 = Buffer.from("not-an-image-at-all").toString("base64");

    const hookRes = await ctx.app.inject({
      method: "POST",
      url: "/api/v1/webhooks/bgi-bad-shot",
      headers: { authorization: `Bearer ${webhookToken}` },
      payload: {
        event: "task.error",
        result: 2,
        message: "Oops",
        screenshot: fakeB64
      }
    });
    const runRes = await ctx.app.inject({
      method: "GET",
      url: `/api/v1/runs/${hookRes.json().runId}`
    });
    expect(runRes.json().run.screenshotUrl).toBeNull();
  });
});
