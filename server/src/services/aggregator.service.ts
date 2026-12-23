import crypto from "node:crypto";
import type {
  ExecutionRunDto,
  ExecutionTaskDto,
  HistoryDayDto,
  NormalizedEvent,
  NormalizedTask,
  RunStatus,
  TaskStatus
} from "@game-dashboard/shared";
import type { DatabaseContext } from "../db/client.js";
import {
  mapRawExecutionRun,
  mapRawExecutionTask,
  type ExecutionRunRow,
  type ExecutionTaskRow,
  type GameSourceRow
} from "../db/schema.js";
import type { AppEventBus } from "./event-bus.js";
import type { SseService } from "./sse.service.js";

/**
 * Shift occurredAt back by resetHourUtc hours in UTC and return YYYY-MM-DD.
 * Example: reset at 04:00 UTC+8 => resetHourUtc = 20.
 *   2026-12-23T03:30+08:00 (2026-12-22T19:30Z) - 20h => 2026-12-21
 *   2026-12-23T04:05+08:00 (2026-12-22T20:05Z) - 20h => 2026-12-22
 */
export function computeGameDay(occurredAtIso: string, resetHourUtc: number): string {
  const ms = Date.parse(occurredAtIso);
  const shiftedMs = (Number.isNaN(ms) ? Date.now() : ms) - resetHourUtc * 60 * 60 * 1000;
  const d = new Date(shiftedMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function getRecentGameDays(currentGameDay: string, count: number): string[] {
  const baseMs = Date.parse(`${currentGameDay}T00:00:00Z`);
  const days: string[] = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(baseMs - i * 24 * 60 * 60 * 1000);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, "0");
    const day = String(d.getUTCDate()).padStart(2, "0");
    days.push(`${y}-${m}-${day}`);
  }
  return days;
}

function mapTaskRow(row: ExecutionTaskRow): ExecutionTaskDto {
  return {
    id: row.id,
    runId: row.runId,
    taskName: row.taskName,
    taskKey: row.taskKey,
    status: row.status as TaskStatus,
    detail: row.detail,
    errorMessage: row.errorMessage,
    durationSec: row.durationSec,
    orderIndex: row.orderIndex,
    updatedAt: row.updatedAt
  };
}

export function mapRunRow(
  row: ExecutionRunRow,
  tasks: ExecutionTaskRow[]
): ExecutionRunDto {
  let metrics: Record<string, string | number> = {};
  try {
    metrics = JSON.parse(row.metricsJson) as Record<string, string | number>;
  } catch {
    metrics = {};
  }
  return {
    id: row.id,
    sourceId: row.sourceId,
    externalRunId: row.externalRunId,
    gameDay: row.gameDay,
    status: row.status as RunStatus,
    summary: row.summary,
    errorMessage: row.errorMessage,
    metrics,
    screenshotUrl: row.screenshotPath ? `/api/v1/screenshots/${row.screenshotPath}` : null,
    startedAt: row.startedAt,
    finishedAt: row.finishedAt,
    durationSec: row.durationSec,
    createdAt: row.createdAt,
    tasks: tasks.map(mapTaskRow)
  };
}

function rollupStatus(
  eventStatus: RunStatus | undefined,
  tasks: ExecutionTaskRow[],
  errorMessage: string | null
): RunStatus {
  if (eventStatus === "canceled") return "canceled";
  const failedTasks = tasks.filter((t) => t.status === "failed").length;
  const passedTasks = tasks.filter((t) => t.status === "success").length;

  if (failedTasks > 0 && passedTasks > 0) return "partial";
  if (failedTasks > 0 && passedTasks === 0) return "failed";
  if (eventStatus === "failed") return "failed";
  if (eventStatus === "partial") return "partial";
  if (errorMessage && tasks.length === 0) return "failed";
  return "success";
}

function computeDurationSec(startedAt: string, finishedAt: string): number {
  const start = Date.parse(startedAt);
  const end = Date.parse(finishedAt);
  if (Number.isNaN(start) || Number.isNaN(end)) return 0;
  return Math.max(0, Math.round((end - start) / 1000));
}

export interface AggregateResult {
  runId: string | null;
  status: RunStatus | null;
  finalized: boolean;
}

export class AggregatorService {
  constructor(
    private readonly dbCtx: DatabaseContext,
    private readonly sse: SseService,
    private readonly eventBus: AppEventBus
  ) {}

  applyEvent(
    source: GameSourceRow,
    event: NormalizedEvent,
    screenshotFilename: string | null
  ): AggregateResult {
    const sqlite = this.dbCtx.sqlite;
    const nowIso = new Date().toISOString();
    const gameDay = computeGameDay(event.occurredAt, source.resetHourUtc);

    if (event.kind === "ping") {
      this.sse.broadcast({
        type: "source.ping",
        sourceId: source.id,
        timestamp: nowIso
      });
      return { runId: null, status: null, finalized: false };
    }

    const txResult = this.dbCtx.transaction((): AggregateResult => {
      const getTasksForRun = (runId: string): ExecutionTaskRow[] => {
        const rows = sqlite
          .prepare("SELECT * FROM execution_tasks WHERE run_id = ? ORDER BY order_index ASC")
          .all(runId) as Array<Record<string, unknown>>;
        return rows.map(mapRawExecutionTask);
      };

      const upsertTasks = (runId: string, incoming: NormalizedTask[]): void => {
        const existing = getTasksForRun(runId);
        let nextOrder = existing.length;

        const updateStmt = sqlite.prepare(`
          UPDATE execution_tasks
          SET task_key = ?, status = ?, detail = ?, error_message = ?, duration_sec = ?, updated_at = ?
          WHERE id = ?
        `);
        const insertStmt = sqlite.prepare(`
          INSERT INTO execution_tasks (id, run_id, task_name, task_key, status, detail, error_message, duration_sec, order_index, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);

        for (const task of incoming) {
          const found = existing.find((e) => e.taskName === task.name);
          if (found) {
            updateStmt.run(
              task.taskKey ?? found.taskKey,
              task.status,
              task.detail ?? found.detail,
              task.errorMessage ?? found.errorMessage,
              task.durationSec ?? found.durationSec,
              event.occurredAt,
              found.id
            );
          } else {
            insertStmt.run(
              crypto.randomUUID(),
              runId,
              task.name,
              task.taskKey ?? null,
              task.status,
              task.detail ?? null,
              task.errorMessage ?? null,
              task.durationSec ?? null,
              nextOrder,
              event.occurredAt
            );
            nextOrder += 1;
          }
        }
      };

      const findActiveRun = (): ExecutionRunRow | undefined => {
        if (event.externalRunId) {
          const raw = sqlite
            .prepare(
              "SELECT * FROM execution_runs WHERE source_id = ? AND external_run_id = ? ORDER BY created_at DESC LIMIT 1"
            )
            .get(source.id, event.externalRunId) as Record<string, unknown> | undefined;
          if (raw) return mapRawExecutionRun(raw);
        }

        const rawRunning = sqlite
          .prepare(
            "SELECT * FROM execution_runs WHERE source_id = ? AND status = 'running' ORDER BY created_at DESC LIMIT 1"
          )
          .get(source.id) as Record<string, unknown> | undefined;

        if (rawRunning) {
          const latestRunning = mapRawExecutionRun(rawRunning);
          const ageMs = Date.parse(event.occurredAt) - Date.parse(latestRunning.startedAt);
          if (Number.isNaN(ageMs) || ageMs <= source.sessionTimeoutMin * 60 * 1000) {
            return latestRunning;
          }
        }

        return undefined;
      };

      if (event.kind === "run_snapshot") {
        const runId = crypto.randomUUID();
        const tasksList = event.tasks ?? [];
        const failedTasks = tasksList.filter((t) => t.status === "failed").length;
        const passedTasks = tasksList.filter((t) => t.status === "success").length;
        let status: RunStatus = event.status ?? "success";
        if (status === "unknown") {
          if (failedTasks > 0 && passedTasks > 0) status = "partial";
          else if (failedTasks > 0 || event.errorMessage) status = "failed";
          else status = "success";
        }
        const durationSec = event.durationSec ?? 0;
        const startedAt =
          durationSec > 0
            ? new Date(Date.parse(event.occurredAt) - durationSec * 1000).toISOString()
            : event.occurredAt;

        sqlite
          .prepare(`
            INSERT INTO execution_runs (id, source_id, external_run_id, game_day, status, summary, error_message, metrics_json, screenshot_path, started_at, finished_at, duration_sec, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `)
          .run(
            runId,
            source.id,
            event.externalRunId ?? null,
            gameDay,
            status,
            event.summary ?? null,
            event.errorMessage ?? null,
            JSON.stringify(event.metrics ?? {}),
            screenshotFilename,
            startedAt,
            event.occurredAt,
            durationSec,
            nowIso
          );

        if (tasksList.length > 0) {
          upsertTasks(runId, tasksList);
        }

        return { runId, status, finalized: true };
      }

      if (event.kind === "run_start") {
        const staleRows = sqlite
          .prepare("SELECT * FROM execution_runs WHERE source_id = ? AND status = 'running'")
          .all(source.id) as Array<Record<string, unknown>>;

        for (const staleRaw of staleRows) {
          const stale = mapRawExecutionRun(staleRaw);
          const staleTasks = getTasksForRun(stale.id);
          const finalStatus = rollupStatus("partial", staleTasks, stale.errorMessage);
          sqlite
            .prepare(`
              UPDATE execution_runs
              SET status = ?, finished_at = ?, duration_sec = ?, error_message = ?
              WHERE id = ?
            `)
            .run(
              finalStatus,
              event.occurredAt,
              computeDurationSec(stale.startedAt, event.occurredAt),
              stale.errorMessage ?? "Session superseded by new run start",
              stale.id
            );
        }

        const runId = crypto.randomUUID();
        sqlite
          .prepare(`
            INSERT INTO execution_runs (id, source_id, external_run_id, game_day, status, summary, error_message, metrics_json, screenshot_path, started_at, finished_at, duration_sec, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `)
          .run(
            runId,
            source.id,
            event.externalRunId ?? null,
            gameDay,
            "running",
            event.summary ?? null,
            event.errorMessage ?? null,
            JSON.stringify(event.metrics ?? {}),
            screenshotFilename,
            event.occurredAt,
            null,
            null,
            nowIso
          );

        return { runId, status: "running", finalized: false };
      }

      if (event.kind === "task_update") {
        let active = findActiveRun();
        if (!active) {
          const runId = crypto.randomUUID();
          sqlite
            .prepare(`
              INSERT INTO execution_runs (id, source_id, external_run_id, game_day, status, summary, error_message, metrics_json, screenshot_path, started_at, finished_at, duration_sec, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `)
            .run(
              runId,
              source.id,
              event.externalRunId ?? null,
              gameDay,
              "running",
              event.summary ?? null,
              event.errorMessage ?? null,
              JSON.stringify(event.metrics ?? {}),
              screenshotFilename,
              event.occurredAt,
              null,
              null,
              nowIso
            );
          const created = sqlite
            .prepare("SELECT * FROM execution_runs WHERE id = ?")
            .get(runId) as Record<string, unknown>;
          active = mapRawExecutionRun(created);
        }

        if (event.tasks && event.tasks.length > 0) {
          upsertTasks(active.id, event.tasks);
        }

        const mergedMetrics = (() => {
          try {
            const existing = JSON.parse(active.metricsJson) as Record<string, string | number>;
            return { ...existing, ...(event.metrics ?? {}) };
          } catch {
            return event.metrics ?? {};
          }
        })();

        const nextError = event.errorMessage
          ? active.errorMessage && !active.errorMessage.includes(event.errorMessage)
            ? `${active.errorMessage} | ${event.errorMessage}`
            : event.errorMessage
          : active.errorMessage;

        sqlite
          .prepare(`
            UPDATE execution_runs
            SET summary = ?, error_message = ?, metrics_json = ?, screenshot_path = ?
            WHERE id = ?
          `)
          .run(
            event.summary ?? active.summary,
            nextError,
            JSON.stringify(mergedMetrics),
            screenshotFilename ?? active.screenshotPath,
            active.id
          );

        return { runId: active.id, status: "running", finalized: false };
      }

      // run_end
      let active = findActiveRun();
      if (!active) {
        const runId = crypto.randomUUID();
        const status = event.status ?? (event.errorMessage ? "failed" : "success");
        sqlite
          .prepare(`
            INSERT INTO execution_runs (id, source_id, external_run_id, game_day, status, summary, error_message, metrics_json, screenshot_path, started_at, finished_at, duration_sec, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `)
          .run(
            runId,
            source.id,
            event.externalRunId ?? null,
            gameDay,
            status,
            event.summary ?? null,
            event.errorMessage ?? null,
            JSON.stringify(event.metrics ?? {}),
            screenshotFilename,
            event.occurredAt,
            event.occurredAt,
            0,
            nowIso
          );
        if (event.tasks && event.tasks.length > 0) {
          upsertTasks(runId, event.tasks);
        }
        return { runId, status, finalized: true };
      }

      if (event.tasks && event.tasks.length > 0) {
        upsertTasks(active.id, event.tasks);
      }

      const childTasks = getTasksForRun(active.id);
      const nextError = event.errorMessage
        ? active.errorMessage && !active.errorMessage.includes(event.errorMessage)
          ? `${active.errorMessage} | ${event.errorMessage}`
          : event.errorMessage
        : active.errorMessage;

      const finalStatus = rollupStatus(event.status, childTasks, nextError);
      const durationSec = event.durationSec ?? computeDurationSec(active.startedAt, event.occurredAt);

      sqlite
        .prepare(`
          UPDATE execution_runs
          SET status = ?, summary = ?, error_message = ?, screenshot_path = ?, finished_at = ?, duration_sec = ?
          WHERE id = ?
        `)
        .run(
          finalStatus,
          event.summary ?? active.summary,
          nextError,
          screenshotFilename ?? active.screenshotPath,
          event.occurredAt,
          durationSec,
          active.id
        );

      return { runId: active.id, status: finalStatus, finalized: true };
    });

    if (txResult.runId && txResult.status) {
      this.sse.broadcast({
        type: "run.updated",
        sourceId: source.id,
        runId: txResult.runId,
        status: txResult.status,
        timestamp: nowIso
      });
      if (txResult.finalized) {
        this.eventBus.emitRunFinalized({
          sourceId: source.id,
          sourceSlug: source.slug,
          runId: txResult.runId,
          gameDay,
          status: txResult.status,
          errorMessage: event.errorMessage ?? null,
          finishedAt: event.occurredAt
        });
      }
    }

    return txResult;
  }

  getHistoryForSource(
    sourceId: string,
    currentGameDay: string,
    daysCount: number
  ): HistoryDayDto[] {
    const dayList = getRecentGameDays(currentGameDay, daysCount);
    const placeholders = dayList.map(() => "?").join(", ");
    const rawRuns = this.dbCtx.sqlite
      .prepare(
        `SELECT * FROM execution_runs WHERE source_id = ? AND game_day IN (${placeholders}) ORDER BY created_at DESC, rowid DESC`
      )
      .all(sourceId, ...dayList) as Array<Record<string, unknown>>;
    const runs = rawRuns.map(mapRawExecutionRun);

    const tasksByRun = new Map<string, ExecutionTaskRow[]>();
    if (runs.length > 0) {
      const runIds = runs.map((r) => r.id);
      const runPlaceholders = runIds.map(() => "?").join(", ");
      const rawTasks = this.dbCtx.sqlite
        .prepare(`SELECT * FROM execution_tasks WHERE run_id IN (${runPlaceholders})`)
        .all(...runIds) as Array<Record<string, unknown>>;
      for (const t of rawTasks.map(mapRawExecutionTask)) {
        const arr = tasksByRun.get(t.runId) ?? [];
        arr.push(t);
        tasksByRun.set(t.runId, arr);
      }
    }

    return dayList.map((day) => {
      const latestForDay = runs.find((r) => r.gameDay === day);
      if (!latestForDay) {
        return {
          gameDay: day,
          status: "pending" as RunStatus,
          passedTasks: 0,
          totalTasks: 0,
          durationSec: null,
          runId: null
        };
      }
      const dayTasks = tasksByRun.get(latestForDay.id) ?? [];
      const passed = dayTasks.filter((t) => t.status === "success").length;
      return {
        gameDay: day,
        status: latestForDay.status as RunStatus,
        passedTasks: passed,
        totalTasks: dayTasks.length,
        durationSec: latestForDay.durationSec,
        runId: latestForDay.id
      };
    });
  }

  getRunDetail(runId: string): ExecutionRunDto | null {
    const raw = this.dbCtx.sqlite
      .prepare("SELECT * FROM execution_runs WHERE id = ?")
      .get(runId) as Record<string, unknown> | undefined;
    if (!raw) return null;
    const rawTasks = this.dbCtx.sqlite
      .prepare("SELECT * FROM execution_tasks WHERE run_id = ? ORDER BY order_index ASC")
      .all(runId) as Array<Record<string, unknown>>;
    return mapRunRow(mapRawExecutionRun(raw), rawTasks.map(mapRawExecutionTask));
  }
}
