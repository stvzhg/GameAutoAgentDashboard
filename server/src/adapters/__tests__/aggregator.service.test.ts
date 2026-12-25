import { afterEach, describe, expect, it } from "vitest";
import { initDatabase } from "../../db/client.js";
import { mapRawGameSource } from "../../db/schema.js";
import { createRotatingLogger } from "../../logging/logger.js";
import { AggregatorService, computeGameDay } from "../../services/aggregator.service.js";
import { AppEventBus } from "../../services/event-bus.js";
import { ScreenshotService } from "../../services/screenshot.service.js";
import { SseService } from "../../services/sse.service.js";
import { WatchdogService } from "../../services/watchdog.service.js";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

function insertSource(dbCtx: ReturnType<typeof initDatabase>, id = "src-1", slug = "genshin-main") {
  dbCtx.sqlite
    .prepare(`
      INSERT INTO game_sources (id, slug, name, game_title, account_label, adapter_type, adapter_config_json, webhook_token_hash, accent_color, reset_hour_utc, session_timeout_min, sort_order, enabled, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      id,
      slug,
      "BetterGI",
      "Genshin Impact",
      "Asia",
      "bettergi",
      "{}",
      "hash",
      "#10B981",
      20,
      90,
      0,
      1,
      "2026-12-23T00:00:00.000Z"
    );
  const sourceRaw = dbCtx.sqlite
    .prepare("SELECT * FROM game_sources WHERE id = ?")
    .get(id) as Record<string, unknown>;
  return mapRawGameSource(sourceRaw);
}

describe("aggregatorService & computeGameDay", () => {
  const closers: Array<() => void> = [];

  afterEach(() => {
    while (closers.length > 0) {
      closers.pop()?.();
    }
  });

  it("computes game day across 04:00 UTC+8 (resetHourUtc = 20) boundary", () => {
    expect(computeGameDay("2026-12-23T03:30:00+08:00", 20)).toBe("2026-12-21");
    expect(computeGameDay("2026-12-23T04:05:00+08:00", 20)).toBe("2026-12-22");
  });

  it("handles ping events without creating runs", () => {
    const dbCtx = initDatabase(":memory:");
    closers.push(() => dbCtx.close());
    const agg = new AggregatorService(dbCtx, new SseService(), new AppEventBus());
    const source = insertSource(dbCtx);

    const res = agg.applyEvent(
      source,
      { kind: "ping", occurredAt: "2026-12-23T00:00:00.000Z", status: "success" },
      null
    );
    expect(res).toEqual({ runId: null, status: null, finalized: false });
    const countRow = dbCtx.sqlite.prepare("SELECT COUNT(*) as c FROM execution_runs").get() as { c: number };
    expect(countRow.c).toBe(0);
  });

  it("aggregates a BetterGI multi-event lifecycle into a single run with duration", () => {
    const dbCtx = initDatabase(":memory:");
    closers.push(() => dbCtx.close());
    const sse = new SseService();
    const bus = new AppEventBus();
    const finalized: string[] = [];
    bus.onRunFinalized((p) => finalized.push(p.status));

    const agg = new AggregatorService(dbCtx, sse, bus);
    const source = insertSource(dbCtx);

    const r1 = agg.applyEvent(
      source,
      { kind: "run_start", occurredAt: "2026-12-23T00:00:00.000Z", status: "running" },
      null
    );
    const r2 = agg.applyEvent(
      source,
      {
        kind: "task_update",
        occurredAt: "2026-12-23T00:03:00.000Z",
        tasks: [{ name: "Auto Domain", status: "running" }],
        metrics: { resin: "100/200" }
      },
      null
    );
    // Upsert same task name to success and add new metric
    agg.applyEvent(
      source,
      {
        kind: "task_update",
        occurredAt: "2026-12-23T00:04:00.000Z",
        tasks: [{ name: "Auto Domain", status: "success", detail: "Cleared" }],
        metrics: { mora: 50000 }
      },
      null
    );
    const r3 = agg.applyEvent(
      source,
      {
        kind: "task_update",
        occurredAt: "2026-12-23T00:06:00.000Z",
        errorMessage: "[task.error] timeout",
        tasks: [{ name: "Task Error", status: "failed", errorMessage: "[task.error] timeout" }]
      },
      null
    );
    const r4 = agg.applyEvent(
      source,
      { kind: "run_end", occurredAt: "2026-12-23T00:10:00.000Z", status: "success" },
      null
    );

    expect(r1.runId).toBe(r2.runId);
    expect(r2.runId).toBe(r3.runId);
    expect(r3.runId).toBe(r4.runId);
    expect(r4.status).toBe("partial");
    expect(finalized).toEqual(["partial"]);

    const detail = agg.getRunDetail(r4.runId!);
    expect(detail?.tasks).toHaveLength(2);
    expect(detail?.tasks[0]?.status).toBe("success");
    expect(detail?.metrics).toEqual({ resin: "100/200", mora: 50000 });
    expect(detail?.durationSec).toBe(600);
    expect(detail?.errorMessage).toContain("timeout");
  });

  it("handles orphan task_update, orphan run_end, superseded run_start, and history strip", () => {
    const dbCtx = initDatabase(":memory:");
    closers.push(() => dbCtx.close());
    const agg = new AggregatorService(dbCtx, new SseService(), new AppEventBus());
    const source = insertSource(dbCtx);

    // Orphan task_update creates a running run on game_day 2026-12-22
    const orphanTask = agg.applyEvent(
      source,
      {
        kind: "task_update",
        occurredAt: "2026-12-22T22:00:00.000Z",
        tasks: [{ name: "Step 1", status: "success" }]
      },
      null
    );
    expect(orphanTask.status).toBe("running");

    // Same-day run_start continues the same daily run instead of creating a duplicate
    const continuedSameDay = agg.applyEvent(
      source,
      { kind: "run_start", occurredAt: "2026-12-22T22:10:00.000Z", status: "running" },
      null
    );
    expect(continuedSameDay.runId).toBe(orphanTask.runId);

    // Close same-day run
    const closed = agg.applyEvent(
      source,
      {
        kind: "run_end",
        occurredAt: "2026-12-22T22:20:00.000Z",
        status: "canceled",
        tasks: [{ name: "Step 2", status: "skipped" }]
      },
      null
    );
    expect(closed.runId).toBe(orphanTask.runId);
    expect(closed.status).toBe("canceled");
    expect(agg.getRunDetail(closed.runId!)?.tasks).toHaveLength(2);

    // Cross-day run_start supersedes an unclosed running run from a previous game day
    const prevDayRunning = agg.applyEvent(
      source,
      {
        kind: "task_update",
        occurredAt: "2026-12-21T22:00:00.000Z",
        tasks: [{ name: "Prev Step", status: "success" }]
      },
      null
    );
    const nextDayStart = agg.applyEvent(
      source,
      { kind: "run_start", occurredAt: "2026-12-23T22:00:00.000Z", status: "running" },
      null
    );
    expect(nextDayStart.runId).not.toBe(prevDayRunning.runId);
    expect(agg.getRunDetail(prevDayRunning.runId!)?.errorMessage).toContain("superseded");

    // Orphan run_end with no active session on a distinct game day
    const orphanEnd = agg.applyEvent(
      source,
      {
        kind: "run_end",
        occurredAt: "2026-12-20T22:00:00.000Z",
        status: "failed",
        errorMessage: "Never started",
        tasks: [{ name: "Init", status: "failed" }]
      },
      null
    );
    expect(orphanEnd.status).toBe("failed");

    // External run id correlation
    const extStart = agg.applyEvent(
      source,
      { kind: "run_start", externalRunId: "ext-99", occurredAt: "2026-12-19T22:00:00.000Z" },
      null
    );
    const extEnd = agg.applyEvent(
      source,
      { kind: "run_end", externalRunId: "ext-99", occurredAt: "2026-12-19T22:05:00.000Z", status: "success" },
      null
    );
    expect(extEnd.runId).toBe(extStart.runId);

    const history = agg.getHistoryForSource(source.id, "2026-12-22", 7);
    expect(history).toHaveLength(7);
    expect(history[6]?.status).toBe("canceled");
    expect(history[5]?.status).toBe("partial");
    expect(history[4]?.status).toBe("failed");
    expect(history[0]?.status).toBe("pending");
    expect(agg.getRunDetail("missing-id")).toBeNull();
  });

  it("aggregates multiple same-day messages (task_updates + run_snapshots + retries) into a single daily review", () => {
    const dbCtx = initDatabase(":memory:");
    closers.push(() => dbCtx.close());
    const agg = new AggregatorService(dbCtx, new SseService(), new AppEventBus());
    const source = insertSource(dbCtx);

    // 1. Streaming log task_update with runId
    const e1 = agg.applyEvent(
      source,
      {
        kind: "task_update",
        externalRunId: "run-day-1",
        occurredAt: "2026-12-23T21:10:00.000Z",
        summary: "Checking screen",
        tasks: [{ name: "Daily Check", status: "failed", errorMessage: "Initial timeout" }]
      },
      null
    );

    // 2. Final run_snapshot for the same runId (retries Daily Check -> success + adds Task B)
    const e2 = agg.applyEvent(
      source,
      {
        kind: "run_snapshot",
        externalRunId: "run-day-1",
        occurredAt: "2026-12-23T21:15:00.000Z",
        status: "success",
        durationSec: 300,
        summary: "Run 1 done",
        tasks: [
          { name: "Daily Check", status: "success" },
          { name: "Domain Farm", status: "success" }
        ]
      },
      null
    );

    // 3. Second execution later the same game day
    const e3 = agg.applyEvent(
      source,
      {
        kind: "run_snapshot",
        externalRunId: "run-day-2",
        occurredAt: "2026-12-23T21:30:00.000Z",
        status: "success",
        durationSec: 120,
        summary: "Run 2 done",
        tasks: [{ name: "Config Group", status: "success" }]
      },
      null
    );

    expect(e2.runId).toBe(e1.runId);
    expect(e3.runId).toBe(e1.runId);

    const runCount = dbCtx.sqlite
      .prepare("SELECT COUNT(*) as c FROM execution_runs WHERE source_id = ?")
      .get(source.id) as { c: number };
    expect(runCount.c).toBe(1);

    const detail = agg.getRunDetail(e1.runId!);
    expect(detail?.status).toBe("success");
    expect(detail?.errorMessage).toBeNull();
    expect(detail?.tasks).toHaveLength(3);
    expect(detail?.tasks.every((t) => t.status === "success" && t.errorMessage === null)).toBe(true);
    expect(detail?.durationSec).toBe(1200);
  });

  it("closes stale running sessions via WatchdogService", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ga-wd-"));
    const dbCtx = initDatabase(":memory:");
    const logHandle = createRotatingLogger(
      tmpDir,
      { level: "error", retentionDays: 30, rotationFrequency: "daily", maxFileSizeMb: 20, compressRotated: true },
      false
    );
    closers.push(() => {
      logHandle.close();
      dbCtx.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    });

    const sse = new SseService();
    const agg = new AggregatorService(dbCtx, sse, new AppEventBus());
    const source = insertSource(dbCtx);
    const source2 = insertSource(dbCtx, "src-2", "maaend-main");

    // Source 1: stuck with an unfinished running task -> times out as partial
    const stuckRun = agg.applyEvent(
      source,
      {
        kind: "task_update",
        occurredAt: "2026-12-23T00:00:00.000Z",
        tasks: [{ name: "Task A", status: "running" }]
      },
      null
    );

    // Source 2: log-only agent where all tasks succeeded without a final completion event -> auto-finalizes as success
    const cleanRun = agg.applyEvent(
      source2,
      {
        kind: "task_update",
        occurredAt: "2026-12-23T00:00:00.000Z",
        tasks: [{ name: "Daily Routine", status: "success", detail: "Step 1" }]
      },
      null
    );
    agg.applyEvent(
      source2,
      {
        kind: "task_update",
        occurredAt: "2026-12-23T00:15:00.000Z",
        tasks: [{ name: "Daily Routine", status: "success", detail: "All done" }]
      },
      null
    );

    const watchdog = new WatchdogService(
      dbCtx,
      new ScreenshotService(path.join(tmpDir, "shots"), logHandle.logger),
      logHandle,
      sse,
      logHandle.logger,
      () => ({ retentionScreenshotDays: 30, retentionRawEventDays: 60 })
    );

    const twoHoursLater = Date.parse("2026-12-23T02:00:00.000Z");
    const result = watchdog.runOnce(twoHoursLater);
    expect(result.closedStaleRuns).toBe(2);

    const stuckUpdated = agg.getRunDetail(stuckRun.runId!);
    expect(stuckUpdated?.status).toBe("partial");
    expect(stuckUpdated?.errorMessage).toContain("timed out");
    expect(stuckUpdated?.tasks[0]?.status).toBe("warning");

    const cleanUpdated = agg.getRunDetail(cleanRun.runId!);
    expect(cleanUpdated?.status).toBe("success");
    expect(cleanUpdated?.errorMessage).toBeNull();
    expect(cleanUpdated?.durationSec).toBe(900);
    expect(cleanUpdated?.finishedAt).toBe("2026-12-23T00:15:00.000Z");
  });

  it("creates a separate daily run when an agent reuses the same externalRunId on a new game day", () => {
    const dbCtx = initDatabase(":memory:");
    closers.push(() => dbCtx.close());
    const agg = new AggregatorService(dbCtx, new SseService(), new AppEventBus());
    const source = insertSource(dbCtx, "src-maa", "maaend-reuse");

    // Day 1 (game_day 2026-12-23) finalized run with externalRunId "shared-run-id"
    const day1 = agg.applyEvent(
      source,
      {
        kind: "run_snapshot",
        externalRunId: "shared-run-id",
        occurredAt: "2026-12-23T22:30:00.000Z",
        status: "success",
        durationSec: 3600,
        tasks: [{ name: "Full Daily Routine", status: "success" }]
      },
      null
    );

    // Day 2 (game_day 2026-12-24) reuses the exact same externalRunId
    const day2 = agg.applyEvent(
      source,
      {
        kind: "task_update",
        externalRunId: "shared-run-id",
        occurredAt: "2026-12-24T21:45:00.000Z",
        tasks: [{ name: "Full Daily Routine", status: "success", detail: "Day 2 step" }]
      },
      null
    );

    expect(day2.runId).not.toBe(day1.runId);
    expect(agg.getRunDetail(day1.runId!)?.gameDay).toBe("2026-12-23");
    expect(agg.getRunDetail(day1.runId!)?.durationSec).toBe(3600);
    expect(agg.getRunDetail(day2.runId!)?.gameDay).toBe("2026-12-24");
  });
});
