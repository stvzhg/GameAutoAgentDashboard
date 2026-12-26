import {
  AppSettingsSchema,
  LoggingConfigSchema,
  type AppSettings,
  type LoggingConfig
} from "@game-dashboard/shared";
import type { ServerConfig } from "../config.js";
import type { DatabaseContext } from "../db/client.js";
import { mapRawAppSetting } from "../db/schema.js";

const APP_SETTINGS_KEY = "app";
const LOGGING_SETTINGS_KEY = "logging";

export class SettingsService {
  constructor(
    private readonly dbCtx: DatabaseContext,
    private readonly serverConfig: ServerConfig
  ) {}

  getAppSettings(): AppSettings {
    const defaults: AppSettings = {
      locale: "en",
      timezone: "auto",
      historyDays: 7,
      retentionScreenshotDays: this.serverConfig.retentionScreenshotDays,
      retentionRawEventDays: this.serverConfig.retentionRawEventDays
    };
    const raw = this.dbCtx.sqlite
      .prepare("SELECT * FROM app_settings WHERE key = ?")
      .get(APP_SETTINGS_KEY) as Record<string, unknown> | undefined;
    if (!raw) return defaults;
    const row = mapRawAppSetting(raw);
    try {
      const merged = { ...defaults, ...(JSON.parse(row.valueJson) as object) };
      const parsed = AppSettingsSchema.safeParse(merged);
      return parsed.success ? parsed.data : defaults;
    } catch {
      return defaults;
    }
  }

  updateAppSettings(patch: Partial<AppSettings>): AppSettings {
    const next = AppSettingsSchema.parse({ ...this.getAppSettings(), ...patch });
    this.upsert(APP_SETTINGS_KEY, next);
    return next;
  }

  getLoggingConfig(): LoggingConfig {
    const defaults: LoggingConfig = {
      level: this.serverConfig.logLevel,
      retentionDays: this.serverConfig.logRetentionDays,
      rotationFrequency: this.serverConfig.logRotationFrequency,
      maxFileSizeMb: this.serverConfig.logMaxFileSizeMb,
      compressRotated: this.serverConfig.logCompressRotated
    };
    const raw = this.dbCtx.sqlite
      .prepare("SELECT * FROM app_settings WHERE key = ?")
      .get(LOGGING_SETTINGS_KEY) as Record<string, unknown> | undefined;
    if (!raw) return defaults;
    const row = mapRawAppSetting(raw);
    try {
      const merged = { ...defaults, ...(JSON.parse(row.valueJson) as object) };
      const parsed = LoggingConfigSchema.safeParse(merged);
      return parsed.success ? parsed.data : defaults;
    } catch {
      return defaults;
    }
  }

  updateLoggingConfig(patch: Partial<LoggingConfig>): LoggingConfig {
    const next = LoggingConfigSchema.parse({ ...this.getLoggingConfig(), ...patch });
    this.upsert(LOGGING_SETTINGS_KEY, next);
    return next;
  }

  private upsert(key: string, value: unknown): void {
    const now = new Date().toISOString();
    this.dbCtx.sqlite
      .prepare(`
        INSERT INTO app_settings (key, value_json, updated_at)
        VALUES (?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at
      `)
      .run(key, JSON.stringify(value), now);
  }
}
