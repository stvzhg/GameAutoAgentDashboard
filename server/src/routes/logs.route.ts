import fs from "node:fs";
import type { FastifyInstance } from "fastify";
import { UpdateLoggingConfigSchema } from "@game-dashboard/shared";
import type { ServerConfig } from "../config.js";
import type { RotatingLoggerHandle } from "../logging/logger.js";
import { listLogFiles, resolveSafeLogPath, tailLogs } from "../logging/log-reader.js";
import type { SettingsService } from "../services/settings.service.js";

export function registerLogRoutes(
  app: FastifyInstance,
  config: ServerConfig,
  settings: SettingsService,
  logHandle: RotatingLoggerHandle
): void {
  app.get("/api/v1/settings/logging", async () => {
    return { logging: settings.getLoggingConfig() };
  });

  app.patch("/api/v1/settings/logging", async (request, reply) => {
    const parsed = UpdateLoggingConfigSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: {
          code: "INVALID_LOGGING_CONFIG",
          message: "Invalid logging configuration",
          details: parsed.error.issues
        }
      });
    }
    const updated = settings.updateLoggingConfig(parsed.data);
    logHandle.updateConfig(updated);
    logHandle.logger.info(
      { component: "logs", logging: updated },
      "Updated runtime logging configuration"
    );
    return { logging: updated };
  });

  app.get("/api/v1/logs/files", async () => {
    return {
      files: listLogFiles(config.logsDir, logHandle.getActiveLogFile())
    };
  });

  app.get<{
    Querystring: {
      file?: string;
      level?: string;
      component?: string;
      sourceSlug?: string;
      q?: string;
      limit?: string;
    };
  }>("/api/v1/logs/tail", async (request) => {
    const limit = request.query.limit ? Number.parseInt(request.query.limit, 10) : 200;
    return tailLogs(config.logsDir, logHandle.getActiveLogFile(), {
      file: request.query.file,
      level: request.query.level,
      component: request.query.component,
      sourceSlug: request.query.sourceSlug,
      q: request.query.q,
      limit: Number.isFinite(limit) ? limit : 200
    });
  });

  app.get<{ Params: { filename: string } }>(
    "/api/v1/logs/download/:filename",
    async (request, reply) => {
      const safePath = resolveSafeLogPath(config.logsDir, request.params.filename);
      if (!safePath) {
        return reply.code(404).send({
          error: { code: "NOT_FOUND", message: "Log file not found" }
        });
      }
      const contentType = request.params.filename.endsWith(".gz")
        ? "application/gzip"
        : "text/plain; charset=utf-8";
      const stream = fs.createReadStream(safePath);
      return reply
        .header("Content-Type", contentType)
        .header("Content-Disposition", `attachment; filename="${request.params.filename}"`)
        .header("X-Content-Type-Options", "nosniff")
        .send(stream);
    }
  );
}
