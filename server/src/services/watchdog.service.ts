import type { Logger } from "pino";
import type { DatabaseContext } from "../db/client.js";
import { mapRawExecutionRun, mapRawExecutionTask, mapRawGameSource } from "../db/schema.js";
import type { RotatingLoggerHandle } from "../logging/logger.js";
import type { ScreenshotService } from "./screenshot.service.js";
import type { SseService } from "./sse.service.js";

export interface WatchdogSettings {
  retentionScreenshotDays: number;
  retentionRawEventDays: number;
}

export class WatchdogService {
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly dbCtx: DatabaseContext,
    private readonly screenshots: ScreenshotService,
    private readonly logHandle: RotatingLoggerHandle,
    private readonly sse: SseService,
    private readonly logger: Logger,
    private readonly getSettings: () => WatchdogSettings
  ) {}

  start(intervalMs: number): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.runOnce();
    }, intervalMs);
    this.timer.unref?.();
  }

  runOnce(nowMs = Date.now()): {
    closedStaleRuns: number;
    prunedScreenshots: number;
    prunedRawEvents: number;
    prunedLogs: number;
  } {
    const settings = this.getSettings();
    const closedStaleRuns = this.closeStaleSessions(nowMs);
    const prunedScreenshots = this.screenshots.pruneOlderThan(settings.retentionScreenshotDays, nowMs);

    const rawCutoffIso = new Date(
      nowMs - settings.retentionRawEventDays * 24 * 60 * 60 * 1000
    ).toISOString();
    const res = this.dbCtx.sqlite
      .prepare("DELETE FROM raw_webhook_events WHERE received_at < ?")
      .run(rawCutoffIso);
    const prunedRawEvents = Number(res.changes ?? 0);
    const prunedLogs = this.logHandle.pruneOldLogs(nowMs);

    if (closedStaleRuns > 0 || prunedScreenshots > 0 || prunedRawEvents > 0 || prunedLogs > 0) {
      this.logger.info(
        {
          component: "watchdog",
          closedStaleRuns,
          prunedScreenshots,
          prunedRawEvents,
          prunedLogs
        },
        "Completed watchdog maintenance sweep"
      );
    }

    return { closedStaleRuns, prunedScreenshots, prunedRawEvents, prunedLogs };
  }

  closeStaleSessions(nowMs = Date.now()): number {
    const sqlite = this.dbCtx.sqlite;
    const rawSources = sqlite
      .prepare("SELECT * FROM game_sources")
      .all() as Array<Record<string, unknown>>;
    const timeoutBySource = new Map<string, number>();
    for (const s of rawSources.map(mapRawGameSource)) {
      timeoutBySource.set(s.id, s.sessionTimeoutMin * 60 * 1000);
    }

    const rawRunning = sqlite
      .prepare("SELECT * FROM execution_runs WHERE status = 'running'")
      .all() as Array<Record<string, unknown>>;

    let closed = 0;
    const nowIso = new Date(nowMs).toISOString();

    for (const rawRun of rawRunning) {
      const run = mapRawExecutionRun(rawRun);
      const timeoutMs = timeoutBySource.get(run.sourceId) ?? 90 * 60 * 1000;
      const startedMs = Date.parse(run.startedAt);
      if (Number.isNaN(startedMs)) continue;

      const rawTasks = sqlite
        .prepare("SELECT * FROM execution_tasks WHERE run_id = ?")
        .all(run.id) as Array<Record<string, unknown>>;
      const tasks = rawTasks.map(mapRawExecutionTask);

      // Measure inactivity from the latest task update (or run start if no tasks yet)
      let lastActivityMs = startedMs;
      for (const task of tasks) {
        const updatedMs = Date.parse(task.updatedAt);
        if (!Number.isNaN(updatedMs) && updatedMs > lastActivityMs) {
          lastActivityMs = updatedMs;
        }
      }
      if (nowMs - lastActivityMs < timeoutMs) continue;

      const hasFailed = tasks.some((t) => t.status === "failed");
      const hasWarning = tasks.some((t) => t.status === "warning");
      const hasRunning = tasks.some((t) => t.status === "running");
      const hasPassed = tasks.some((t) => t.status === "success");

      // If an agent only streams task updates without a final completion event,
      // and every recorded task succeeded with no errors, finalize cleanly as success.
      const isCleanImplicitCompletion =
        tasks.length > 0 && hasPassed && !hasFailed && !hasWarning && !hasRunning && !run.errorMessage;

      let finalStatus: "success" | "partial" | "failed";
      let finishedAtIso: string;
      let durationSec: number;
      let nextErr: string | null;

      if (isCleanImplicitCompletion) {
        finalStatus = "success";
        finishedAtIso = new Date(lastActivityMs).toISOString();
        durationSec = Math.max(0, Math.round((lastActivityMs - startedMs) / 1000));
        nextErr = null;
      } else {
        finalStatus = hasFailed && !hasPassed ? "failed" : "partial";
        finishedAtIso = nowIso;
        durationSec = Math.max(0, Math.round((nowMs - startedMs) / 1000));
        nextErr = run.errorMessage
          ? `${run.errorMessage} | Session timed out waiting for completion event`
          : "Session timed out waiting for completion event";
        if (hasRunning) {
          sqlite
            .prepare("UPDATE execution_tasks SET status = 'warning', updated_at = ? WHERE run_id = ? AND status = 'running'")
            .run(nowIso, run.id);
        }
      }

      sqlite
        .prepare(`
          UPDATE execution_runs
          SET status = ?, finished_at = ?, duration_sec = ?, error_message = ?
          WHERE id = ? AND status = 'running'
        `)
        .run(finalStatus, finishedAtIso, durationSec, nextErr, run.id);

      this.sse.broadcast({
        type: "run.updated",
        sourceId: run.sourceId,
        runId: run.id,
        status: finalStatus,
        timestamp: nowIso
      });
      closed += 1;
    }

    return closed;
  }

  close(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
