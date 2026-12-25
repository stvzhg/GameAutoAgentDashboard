import fs from "node:fs";
import type { FastifyInstance } from "fastify";
import type { DashboardCardDto, DashboardResponse, RunStatus } from "@game-dashboard/shared";
import type { ServerConfig } from "../config.js";
import type { DatabaseContext } from "../db/client.js";
import { mapRawExecutionRun, mapRawExecutionTask, mapRawGameSource } from "../db/schema.js";
import {
  computeGameDay,
  mapRunRow,
  type AggregatorService
} from "../services/aggregator.service.js";
import type { ScreenshotService } from "../services/screenshot.service.js";
import type { SettingsService } from "../services/settings.service.js";
import { mapSourceRow } from "./sources.route.js";

export function registerDashboardRoutes(
  app: FastifyInstance,
  dbCtx: DatabaseContext,
  config: ServerConfig,
  aggregator: AggregatorService,
  screenshots: ScreenshotService,
  settings: SettingsService
): void {
  const sqlite = dbCtx.sqlite;

  app.get("/api/v1/dashboard", async (): Promise<DashboardResponse> => {
    const nowIso = new Date().toISOString();
    const appSettings = settings.getAppSettings();
    const sources = (
      sqlite
        .prepare("SELECT * FROM game_sources WHERE enabled = 1 ORDER BY sort_order ASC, created_at ASC")
        .all() as Array<Record<string, unknown>>
    ).map(mapRawGameSource);

    let passedToday = 0;
    let needsAttention = 0;
    let running = 0;
    let pendingToday = 0;
    let lastSyncAt: string | null = null;

    const cards: DashboardCardDto[] = sources.map((source) => {
      const currentGameDay = computeGameDay(nowIso, source.resetHourUtc);
      const latestRaw = sqlite
        .prepare("SELECT * FROM execution_runs WHERE source_id = ? ORDER BY game_day DESC, created_at DESC, rowid DESC LIMIT 1")
        .get(source.id) as Record<string, unknown> | undefined;

      let latestRun = null;
      if (latestRaw) {
        const latestRunRow = mapRawExecutionRun(latestRaw);
        const tasks = (
          sqlite
            .prepare("SELECT * FROM execution_tasks WHERE run_id = ? ORDER BY order_index ASC")
            .all(latestRunRow.id) as Array<Record<string, unknown>>
        ).map(mapRawExecutionTask);
        latestRun = mapRunRow(latestRunRow, tasks);

        const candidateTimes = [
          latestRunRow.createdAt,
          latestRunRow.startedAt,
          latestRunRow.finishedAt,
          ...tasks.map((t) => t.updatedAt)
        ].filter((ts): ts is string => typeof ts === "string" && ts.length > 0);
        for (const ts of candidateTimes) {
          if (!lastSyncAt || ts > lastSyncAt) {
            lastSyncAt = ts;
          }
        }
      }

      const displayStatus: RunStatus = !latestRun
        ? "pending"
        : latestRun.status === "running"
          ? "running"
          : latestRun.gameDay !== currentGameDay
            ? "pending"
            : latestRun.status;

      if (displayStatus === "success") passedToday += 1;
      else if (displayStatus === "partial" || displayStatus === "failed") needsAttention += 1;
      else if (displayStatus === "running") running += 1;
      else pendingToday += 1;

      const history = aggregator.getHistoryForSource(
        source.id,
        currentGameDay,
        appSettings.historyDays
      );

      return {
        source: mapSourceRow(source, config.baseUrl),
        currentGameDay,
        displayStatus,
        latestRun,
        history
      };
    });

    return {
      generatedAt: nowIso,
      historyDays: appSettings.historyDays,
      kpis: {
        totalSources: sources.length,
        passedToday,
        needsAttention,
        running,
        pendingToday,
        lastSyncAt
      },
      cards
    };
  });

  app.get<{ Params: { runId: string } }>("/api/v1/runs/:runId", async (request, reply) => {
    const run = aggregator.getRunDetail(request.params.runId);
    if (!run) {
      return reply.code(404).send({
        error: { code: "NOT_FOUND", message: "Execution run not found" }
      });
    }
    return { run };
  });

  app.get<{ Params: { filename: string } }>(
    "/api/v1/screenshots/:filename",
    async (request, reply) => {
      const safePath = screenshots.resolveSafePath(request.params.filename);
      if (!safePath) {
        return reply.code(404).send({
          error: { code: "NOT_FOUND", message: "Screenshot not found" }
        });
      }
      const stream = fs.createReadStream(safePath);
      return reply
        .header("Content-Type", "image/webp")
        .header("Cache-Control", "public, max-age=86400")
        .send(stream);
    }
  );
}
