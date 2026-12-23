import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Logger } from "pino";
import {
  BUILTIN_THEME_PRESETS,
  DEFAULT_THEME,
  ThemeConfigSchema,
  type ThemeConfig,
  type ThemeResponse
} from "@game-dashboard/shared";
import type { DatabaseContext } from "../db/client.js";
import { mapRawAppSetting } from "../db/schema.js";
import type { SseService } from "./sse.service.js";

const THEME_DB_KEY = "theme";

export type ThemeAssetType = "backgrounds" | "fonts" | "icons";

const ALLOWED_ASSET_EXTENSIONS: Record<ThemeAssetType, Set<string>> = {
  backgrounds: new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".html"]),
  fonts: new Set([".woff2", ".woff", ".ttf", ".otf"]),
  icons: new Set([".png", ".jpg", ".jpeg", ".webp", ".svg", ".ico"])
};

const ASSET_CONTENT_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".html": "text/html; charset=utf-8",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".otf": "font/otf"
};

const SAFE_ASSET_FILENAME = /^[a-zA-Z0-9._-]+$/;

function deepMergeTheme(base: ThemeConfig, override: Record<string, unknown>): ThemeConfig {
  return {
    ...base,
    ...override,
    colors: {
      ...base.colors,
      ...(typeof override.colors === "object" && override.colors !== null ? override.colors : {})
    },
    surface: {
      ...base.surface,
      ...(typeof override.surface === "object" && override.surface !== null ? override.surface : {})
    },
    fonts: {
      ...base.fonts,
      ...(typeof override.fonts === "object" && override.fonts !== null ? override.fonts : {})
    },
    background: {
      ...base.background,
      ...(typeof override.background === "object" && override.background !== null
        ? override.background
        : {}),
      color: {
        ...base.background.color,
        ...(typeof (override.background as Record<string, unknown> | undefined)?.color === "object" &&
        (override.background as Record<string, unknown>).color !== null
          ? ((override.background as Record<string, unknown>).color as object)
          : {})
      },
      image: {
        ...base.background.image,
        ...(typeof (override.background as Record<string, unknown> | undefined)?.image === "object" &&
        (override.background as Record<string, unknown>).image !== null
          ? ((override.background as Record<string, unknown>).image as object)
          : {})
      },
      html: {
        ...base.background.html,
        ...(typeof (override.background as Record<string, unknown> | undefined)?.html === "object" &&
        (override.background as Record<string, unknown>).html !== null
          ? ((override.background as Record<string, unknown>).html as object)
          : {})
      }
    },
    agentIcons: {
      ...base.agentIcons,
      ...(typeof override.agentIcons === "object" && override.agentIcons !== null
        ? override.agentIcons
        : {}),
      byAdapter: {
        ...base.agentIcons.byAdapter,
        ...(typeof (override.agentIcons as Record<string, unknown> | undefined)?.byAdapter === "object" &&
        (override.agentIcons as Record<string, unknown>).byAdapter !== null
          ? ((override.agentIcons as Record<string, unknown>).byAdapter as object)
          : {})
      },
      bySlug: {
        ...base.agentIcons.bySlug,
        ...(typeof (override.agentIcons as Record<string, unknown> | undefined)?.bySlug === "object" &&
        (override.agentIcons as Record<string, unknown>).bySlug !== null
          ? ((override.agentIcons as Record<string, unknown>).bySlug as object)
          : {})
      }
    }
  } as ThemeConfig;
}

export class ThemeService {
  private currentTheme: ThemeConfig = DEFAULT_THEME;
  private watcher: fs.FSWatcher | null = null;
  private debounceTimer: NodeJS.Timeout | null = null;
  private suppressWatchUntil = 0;

  constructor(
    private readonly dbCtx: DatabaseContext,
    private readonly themesDir: string,
    private readonly configPath: string,
    private readonly sse: SseService,
    private readonly logger: Logger
  ) {
    fs.mkdirSync(path.join(themesDir, "backgrounds"), { recursive: true });
    fs.mkdirSync(path.join(themesDir, "fonts"), { recursive: true });
    fs.mkdirSync(path.join(themesDir, "icons"), { recursive: true });
    fs.mkdirSync(path.dirname(configPath), { recursive: true });
  }

  init(): void {
    this.currentTheme = this.loadFromDiskOrDb();
    this.startWatching();
  }

  private loadFromDiskOrDb(): ThemeConfig {
    if (fs.existsSync(this.configPath)) {
      const parsed = this.tryReadThemeFile(this.configPath);
      if (parsed) {
        this.persistToDb(parsed);
        return parsed;
      }
      this.logger.warn(
        { component: "theme", configPath: this.configPath },
        "Invalid theme config file; falling back to default or DB theme"
      );
    }

    const rawRow = this.dbCtx.sqlite
      .prepare("SELECT * FROM app_settings WHERE key = ?")
      .get(THEME_DB_KEY) as Record<string, unknown> | undefined;

    if (rawRow) {
      const row = mapRawAppSetting(rawRow);
      try {
        const raw = JSON.parse(row.valueJson) as Record<string, unknown>;
        const validated = ThemeConfigSchema.safeParse(deepMergeTheme(DEFAULT_THEME, raw));
        if (validated.success) {
          return validated.data;
        }
      } catch {
        // ignore bad DB value
      }
    }

    return DEFAULT_THEME;
  }

  private tryReadThemeFile(filePath: string): ThemeConfig | null {
    try {
      const text = fs.readFileSync(filePath, "utf8");
      const raw = JSON.parse(text) as Record<string, unknown>;
      const presetKey =
        typeof raw.preset === "string" && raw.preset in BUILTIN_THEME_PRESETS
          ? (raw.preset as Exclude<ThemeConfig["preset"], "custom">)
          : "midnight-slate";
      const merged = deepMergeTheme(BUILTIN_THEME_PRESETS[presetKey], raw);
      const parsed = ThemeConfigSchema.safeParse(merged);
      if (!parsed.success) {
        this.logger.warn(
          { component: "theme", issues: parsed.error.issues },
          "Theme JSON failed schema validation"
        );
        return null;
      }
      return parsed.data;
    } catch (err) {
      this.logger.warn({ component: "theme", err }, "Failed to read/parse theme config file");
      return null;
    }
  }

  private persistToDb(theme: ThemeConfig): void {
    const now = new Date().toISOString();
    this.dbCtx.sqlite
      .prepare(`
        INSERT INTO app_settings (key, value_json, updated_at)
        VALUES (?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at
      `)
      .run(THEME_DB_KEY, JSON.stringify(theme), now);
  }

  isReadOnly(): boolean {
    const target = fs.existsSync(this.configPath) ? this.configPath : path.dirname(this.configPath);
    try {
      fs.accessSync(target, fs.constants.W_OK);
      return false;
    } catch {
      return true;
    }
  }

  getThemeResponse(): ThemeResponse {
    return {
      theme: this.currentTheme,
      configPath: this.configPath,
      readOnly: this.isReadOnly(),
      presets: BUILTIN_THEME_PRESETS
    };
  }

  getTheme(): ThemeConfig {
    return this.currentTheme;
  }

  saveTheme(input: unknown): { ok: true; response: ThemeResponse } | { ok: false; code: string; message: string } {
    if (this.isReadOnly()) {
      return {
        ok: false,
        code: "THEME_READ_ONLY",
        message: "Theme config file is mounted read-only"
      };
    }

    const parsed = ThemeConfigSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        code: "INVALID_THEME",
        message: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")
      };
    }

    const next = parsed.data;
    this.suppressWatchUntil = Date.now() + 800;
    const tmpPath = `${this.configPath}.tmp`;
    fs.writeFileSync(tmpPath, `${JSON.stringify(next, null, 2)}\n`, "utf8");
    fs.renameSync(tmpPath, this.configPath);

    this.currentTheme = next;
    this.persistToDb(next);
    this.sse.broadcast({ type: "theme.updated", timestamp: new Date().toISOString() });
    this.logger.info({ component: "theme", preset: next.preset }, "Updated theme configuration");

    return { ok: true, response: this.getThemeResponse() };
  }

  saveAsset(
    assetType: ThemeAssetType,
    originalFilename: string,
    content: Buffer
  ): { ok: true; filename: string; url: string } | { ok: false; message: string } {
    const ext = path.extname(originalFilename).toLowerCase();
    const allowed = ALLOWED_ASSET_EXTENSIONS[assetType];
    if (!allowed.has(ext)) {
      return {
        ok: false,
        message: `Unsupported ${assetType} file extension: ${ext || "(none)"}`
      };
    }

    const maxBytes =
      assetType === "backgrounds"
        ? 10 * 1024 * 1024
        : assetType === "icons"
          ? 2 * 1024 * 1024
          : 5 * 1024 * 1024;
    if (content.length === 0 || content.length > maxBytes) {
      return {
        ok: false,
        message: `Asset size must be between 1 byte and ${maxBytes} bytes`
      };
    }

    const filename = `${crypto.randomUUID()}${ext}`;
    const dest = path.join(this.themesDir, assetType, filename);
    fs.writeFileSync(dest, content);

    this.logger.info({ component: "theme", assetType, filename, bytes: content.length }, "Uploaded theme asset");
    return {
      ok: true,
      filename,
      url: `/api/v1/theme/assets/${assetType}/${filename}`
    };
  }

  resolveAsset(assetType: ThemeAssetType, filename: string): { filePath: string; contentType: string } | null {
    if (!SAFE_ASSET_FILENAME.test(filename) || filename.includes("..")) return null;
    const ext = path.extname(filename).toLowerCase();
    if (!ALLOWED_ASSET_EXTENSIONS[assetType].has(ext)) return null;

    const dirResolved = path.resolve(this.themesDir, assetType);
    const fileResolved = path.resolve(dirResolved, filename);
    if (!fileResolved.startsWith(`${dirResolved}${path.sep}`)) return null;
    if (!fs.existsSync(fileResolved)) return null;

    return {
      filePath: fileResolved,
      contentType: ASSET_CONTENT_TYPES[ext] ?? "application/octet-stream"
    };
  }

  private startWatching(): void {
    const watchDir = path.dirname(this.configPath);
    const targetName = path.basename(this.configPath);
    try {
      this.watcher = fs.watch(watchDir, (_eventType, filename) => {
        if (filename && filename !== targetName) return;
        if (Date.now() < this.suppressWatchUntil) return;
        if (this.debounceTimer) clearTimeout(this.debounceTimer);
        this.debounceTimer = setTimeout(() => {
          this.reloadFromDisk();
        }, 300);
        this.debounceTimer.unref?.();
      });
      this.watcher.unref?.();
    } catch (err) {
      this.logger.warn({ component: "theme", err }, "Unable to start theme file watcher");
    }
  }

  reloadFromDisk(): boolean {
    if (!fs.existsSync(this.configPath)) return false;
    const parsed = this.tryReadThemeFile(this.configPath);
    if (!parsed) {
      this.logger.warn(
        { component: "theme", configPath: this.configPath },
        "Keeping previous valid theme after invalid config reload"
      );
      return false;
    }
    this.currentTheme = parsed;
    this.persistToDb(parsed);
    this.sse.broadcast({ type: "theme.updated", timestamp: new Date().toISOString() });
    this.logger.info({ component: "theme", preset: parsed.preset }, "Hot-reloaded theme from disk");
    return true;
  }

  close(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (this.watcher) {
      this.watcher.close();
      this.watcher = null;
    }
  }
}
