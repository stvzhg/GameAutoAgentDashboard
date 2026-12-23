import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp, type AppContext } from "../app.js";

describe("logging & rotation integration", () => {
  let tmpDir: string;
  let ctx: AppContext;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ga-logs-"));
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

  it("defaults to 30-day retention, writes structured NDJSON, updates live, reads .gz, and prunes old logs", async () => {
    const cfgRes = await ctx.app.inject({ method: "GET", url: "/api/v1/settings/logging" });
    expect(cfgRes.statusCode).toBe(200);
    expect(cfgRes.json().logging.retentionDays).toBe(30);

    // Update level and retention live
    const patchRes = await ctx.app.inject({
      method: "PATCH",
      url: "/api/v1/settings/logging",
      payload: { level: "debug", retentionDays: 14 }
    });
    expect(patchRes.statusCode).toBe(200);
    expect(patchRes.json().logging.retentionDays).toBe(14);
    expect(ctx.logHandle.getConfig().level).toBe("debug");

    ctx.logHandle.logger.info(
      { component: "webhook", sourceSlug: "zzz-main", token: "SUPER_SECRET_TOKEN" },
      "Test log entry"
    );

    const filesRes = await ctx.app.inject({ method: "GET", url: "/api/v1/logs/files" });
    expect(filesRes.statusCode).toBe(200);
    expect(filesRes.json().files.length).toBeGreaterThanOrEqual(1);

    const tailRes = await ctx.app.inject({
      method: "GET",
      url: "/api/v1/logs/tail?component=webhook"
    });
    expect(tailRes.statusCode).toBe(200);
    const serialized = JSON.stringify(tailRes.json());
    expect(serialized).toContain("Test log entry");
    expect(serialized).not.toContain("SUPER_SECRET_TOKEN");

    // Create a compressed historical log (5 days old) and an expired log (40 days old)
    const oldKeep = path.join(ctx.config.logsDir, "app.2026-12-10.log.gz");
    const sampleLine = JSON.stringify({
      time: "2026-12-10T01:00:00.000Z",
      level: 30,
      component: "adapter",
      msg: "Compressed historical entry"
    });
    fs.writeFileSync(oldKeep, zlib.gzipSync(`${sampleLine}\n`));
    const fiveDaysAgo = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000);
    fs.utimesSync(oldKeep, fiveDaysAgo, fiveDaysAgo);

    const oldDelete = path.join(ctx.config.logsDir, "app.2026-10-01.log.gz");
    fs.writeFileSync(oldDelete, zlib.gzipSync(`${sampleLine}\n`));
    const fortyDaysAgo = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000);
    fs.utimesSync(oldDelete, fortyDaysAgo, fortyDaysAgo);

    // Tail should transparently decompress .gz
    const gzTail = await ctx.app.inject({
      method: "GET",
      url: "/api/v1/logs/tail?file=app.2026-12-10.log.gz"
    });
    expect(gzTail.statusCode).toBe(200);
    expect(gzTail.json().entries[0].msg).toBe("Compressed historical entry");

    // Prune should remove 40-day-old file (>14d retention) and keep 5-day-old file
    const deletedCount = ctx.logHandle.pruneOldLogs();
    expect(deletedCount).toBe(1);
    expect(fs.existsSync(oldDelete)).toBe(false);
    expect(fs.existsSync(oldKeep)).toBe(true);

    // Path traversal blocked on download
    const trav = await ctx.app.inject({
      method: "GET",
      url: "/api/v1/logs/download/..%2Fdashboard.db"
    });
    expect(trav.statusCode).toBe(404);
  });
});
