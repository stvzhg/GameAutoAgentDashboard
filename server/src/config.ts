import path from "node:path";
import { z } from "zod";
import { LogLevelSchema, LogRotationFrequencySchema } from "@game-dashboard/shared";

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  HOST: z.string().default("0.0.0.0"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATA_DIR: z.string().default("./data"),
  THEME_CONFIG_PATH: z.string().optional(),
  BASE_URL: z.string().default("http://localhost:3000"),
  LOG_LEVEL: LogLevelSchema.default("info"),
  LOG_RETENTION_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  LOG_ROTATION_FREQUENCY: LogRotationFrequencySchema.default("daily"),
  LOG_MAX_FILE_SIZE_MB: z.coerce.number().int().min(5).max(200).default(20),
  LOG_COMPRESS_ROTATED: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),
  RETENTION_SCREENSHOT_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  RETENTION_RAW_EVENT_DAYS: z.coerce.number().int().min(1).max(365).default(60),
  BODY_LIMIT_BYTES: z.coerce.number().int().default(10 * 1024 * 1024),
  WATCHDOG_INTERVAL_MS: z.coerce.number().int().min(1000).default(5 * 60 * 1000)
});

export interface ServerConfig {
  nodeEnv: "development" | "production" | "test";
  host: string;
  port: number;
  dataDir: string;
  dbPath: string;
  logsDir: string;
  screenshotsDir: string;
  themesDir: string;
  themeConfigPath: string;
  baseUrl: string;
  logLevel: "debug" | "info" | "warn" | "error";
  logRetentionDays: number;
  logRotationFrequency: "daily" | "hourly";
  logMaxFileSizeMb: number;
  logCompressRotated: boolean;
  retentionScreenshotDays: number;
  retentionRawEventDays: number;
  bodyLimitBytes: number;
  watchdogIntervalMs: number;
}

export function loadConfig(overrides: Partial<ServerConfig> = {}): ServerConfig {
  const env = EnvSchema.parse(process.env);
  const dataDir = path.resolve(overrides.dataDir ?? env.DATA_DIR);
  const themesDir = path.join(dataDir, "themes");
  return {
    nodeEnv: overrides.nodeEnv ?? env.NODE_ENV,
    host: overrides.host ?? env.HOST,
    port: overrides.port ?? env.PORT,
    dataDir,
    dbPath: overrides.dbPath ?? path.join(dataDir, "dashboard.db"),
    logsDir: overrides.logsDir ?? path.join(dataDir, "logs"),
    screenshotsDir: overrides.screenshotsDir ?? path.join(dataDir, "screenshots"),
    themesDir,
    themeConfigPath:
      overrides.themeConfigPath ??
      (env.THEME_CONFIG_PATH ? path.resolve(env.THEME_CONFIG_PATH) : path.join(dataDir, "theme.json")),
    baseUrl: (overrides.baseUrl ?? env.BASE_URL).replace(/\/+$/, ""),
    logLevel: overrides.logLevel ?? env.LOG_LEVEL,
    logRetentionDays: overrides.logRetentionDays ?? env.LOG_RETENTION_DAYS,
    logRotationFrequency: overrides.logRotationFrequency ?? env.LOG_ROTATION_FREQUENCY,
    logMaxFileSizeMb: overrides.logMaxFileSizeMb ?? env.LOG_MAX_FILE_SIZE_MB,
    logCompressRotated: overrides.logCompressRotated ?? env.LOG_COMPRESS_ROTATED,
    retentionScreenshotDays: overrides.retentionScreenshotDays ?? env.RETENTION_SCREENSHOT_DAYS,
    retentionRawEventDays: overrides.retentionRawEventDays ?? env.RETENTION_RAW_EVENT_DAYS,
    bodyLimitBytes: overrides.bodyLimitBytes ?? env.BODY_LIMIT_BYTES,
    watchdogIntervalMs: overrides.watchdogIntervalMs ?? env.WATCHDOG_INTERVAL_MS
  };
}
