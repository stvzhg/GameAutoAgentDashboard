import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cors from "@fastify/cors";
import multipart from "@fastify/multipart";
import fastifyStatic from "@fastify/static";
import Fastify, { type FastifyBaseLogger, type FastifyInstance } from "fastify";
import { loadConfig, type ServerConfig } from "./config.js";
import { initDatabase } from "./db/client.js";
import { createRotatingLogger, type RotatingLoggerHandle } from "./logging/logger.js";
import { registerDashboardRoutes } from "./routes/dashboard.route.js";
import { registerHealthRoutes } from "./routes/health.route.js";
import { registerLogRoutes } from "./routes/logs.route.js";
import { registerRawEventRoutes } from "./routes/raw-events.route.js";
import { registerSettingsRoutes } from "./routes/settings.route.js";
import { registerSseRoutes } from "./routes/sse.route.js";
import { registerSourceRoutes } from "./routes/sources.route.js";
import { registerWebhookRoutes } from "./routes/webhooks.route.js";
import { AggregatorService } from "./services/aggregator.service.js";
import { AppEventBus } from "./services/event-bus.js";
import { IngestionService } from "./services/ingestion.service.js";
import { ScreenshotService } from "./services/screenshot.service.js";
import { SettingsService } from "./services/settings.service.js";
import { SseService } from "./services/sse.service.js";
import { ThemeService } from "./services/theme.service.js";
import { WatchdogService } from "./services/watchdog.service.js";

declare module "fastify" {
  interface FastifyRequest {
    rawBodyString?: string;
  }
}

export interface BuildAppOptions extends Partial<ServerConfig> {
  enableStdoutLogs?: boolean;
  disableTimers?: boolean;
  webDistDir?: string;
}

export interface AppContext {
  app: FastifyInstance;
  config: ServerConfig;
  logHandle: RotatingLoggerHandle;
  eventBus: AppEventBus;
  watchdog: WatchdogService;
  themes: ThemeService;
}

export async function buildApp(options: BuildAppOptions = {}): Promise<AppContext> {
  const { enableStdoutLogs, disableTimers, webDistDir, ...configOverrides } = options;
  const config = loadConfig(configOverrides);
  const dbCtx = initDatabase(config.dbPath);
  const settings = new SettingsService(dbCtx, config);
  const initialLoggingConfig = settings.getLoggingConfig();

  const logHandle = createRotatingLogger(
    config.logsDir,
    initialLoggingConfig,
    enableStdoutLogs ?? config.nodeEnv !== "test"
  );

  const app = Fastify({
    loggerInstance: logHandle.logger as FastifyBaseLogger,
    bodyLimit: config.bodyLimitBytes
  });

  // Preserve raw JSON body string verbatim for archival
  app.removeContentTypeParser("application/json");
  app.addContentTypeParser(
    "application/json",
    { parseAs: "string" },
    (request, body, done) => {
      const str = typeof body === "string" ? body : body.toString("utf8");
      request.rawBodyString = str;
      if (!str.trim()) {
        done(null, null);
        return;
      }
      try {
        done(null, JSON.parse(str));
      } catch {
        // Keep invalid JSON payload verbatim so raw_webhook_events captures it
        done(null, str);
      }
    }
  );

  app.addContentTypeParser(
    "text/plain",
    { parseAs: "string" },
    (request, body, done) => {
      const str = typeof body === "string" ? body : body.toString("utf8");
      request.rawBodyString = str;
      done(null, str);
    }
  );

  app.addContentTypeParser(
    "application/x-www-form-urlencoded",
    { parseAs: "string" },
    (request, body, done) => {
      const str = typeof body === "string" ? body : body.toString("utf8");
      request.rawBodyString = str;
      const params = new URLSearchParams(str);
      const obj: Record<string, string> = {};
      for (const [k, v] of params.entries()) {
        obj[k] = v;
      }
      done(null, obj);
    }
  );

  await app.register(cors, { origin: true });
  await app.register(multipart, { limits: { fileSize: 10 * 1024 * 1024 } });

  const eventBus = new AppEventBus();
  const sse = new SseService();
  const screenshots = new ScreenshotService(config.screenshotsDir, logHandle.logger);
  const themes = new ThemeService(
    dbCtx,
    config.themesDir,
    config.themeConfigPath,
    sse,
    logHandle.logger
  );
  themes.init();

  const aggregator = new AggregatorService(dbCtx, sse, eventBus);
  const ingestion = new IngestionService(dbCtx, aggregator, screenshots, logHandle.logger);
  const watchdog = new WatchdogService(
    dbCtx,
    screenshots,
    logHandle,
    sse,
    logHandle.logger,
    () => {
      const s = settings.getAppSettings();
      return {
        retentionScreenshotDays: s.retentionScreenshotDays,
        retentionRawEventDays: s.retentionRawEventDays
      };
    }
  );

  if (!disableTimers) {
    sse.startHeartbeat();
    watchdog.start(config.watchdogIntervalMs);
  }

  registerHealthRoutes(app, dbCtx);
  registerWebhookRoutes(app, ingestion);
  registerSourceRoutes(app, dbCtx, config, sse);
  registerDashboardRoutes(app, dbCtx, config, aggregator, screenshots, settings);
  registerRawEventRoutes(app, dbCtx, ingestion);
  registerSettingsRoutes(app, settings, themes);
  registerLogRoutes(app, config, settings, logHandle);
  registerSseRoutes(app, sse);

  // Serve built React SPA when web/dist/index.html is present
  const defaultWebDist = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../web/dist"
  );
  const resolvedWebDist = webDistDir ? path.resolve(webDistDir) : defaultWebDist;
  const indexHtmlPath = path.join(resolvedWebDist, "index.html");
  if (fs.existsSync(indexHtmlPath)) {
    await app.register(fastifyStatic, {
      root: resolvedWebDist,
      wildcard: false
    });
    app.setNotFoundHandler((request, reply) => {
      if (request.url.startsWith("/api/")) {
        return reply.code(404).send({
          error: { code: "NOT_FOUND", message: "API route not found" }
        });
      }
      return reply.sendFile("index.html");
    });
  }

  app.addHook("onClose", async () => {
    watchdog.close();
    sse.close();
    themes.close();
    dbCtx.close();
    logHandle.close();
  });

  return { app, config, logHandle, eventBus, watchdog, themes };
}
