import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import type { LogEntryDto, LogFileDto } from "@game-dashboard/shared";
import { isValidLogFilename } from "./logger.js";

const PINO_LEVEL_LABELS: Record<number, string> = {
  10: "trace",
  20: "debug",
  30: "info",
  40: "warn",
  50: "error",
  60: "fatal"
};

const LEVEL_PRIORITY: Record<string, number> = {
  trace: 10,
  debug: 20,
  info: 30,
  warn: 40,
  error: 50,
  fatal: 60
};

export function listLogFiles(logsDir: string, activeFilename: string): LogFileDto[] {
  if (!fs.existsSync(logsDir)) return [];
  const files: LogFileDto[] = [];
  for (const entry of fs.readdirSync(logsDir)) {
    if (!isValidLogFilename(entry)) continue;
    const fullPath = path.join(logsDir, entry);
    try {
      const stat = fs.statSync(fullPath);
      if (!stat.isFile()) continue;
      files.push({
        filename: entry,
        sizeBytes: stat.size,
        modifiedAt: stat.mtime.toISOString(),
        compressed: entry.endsWith(".gz"),
        active: entry === activeFilename
      });
    } catch {
      // skip disappearing files
    }
  }
  return files.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
}

export function resolveSafeLogPath(logsDir: string, filename: string): string | null {
  if (!isValidLogFilename(filename)) return null;
  const resolvedDir = path.resolve(logsDir);
  const resolvedPath = path.resolve(logsDir, filename);
  if (!resolvedPath.startsWith(`${resolvedDir}${path.sep}`)) return null;
  if (!fs.existsSync(resolvedPath)) return null;
  return resolvedPath;
}

export interface TailLogsOptions {
  file?: string;
  level?: string;
  component?: string;
  sourceSlug?: string;
  q?: string;
  limit?: number;
}

export function tailLogs(
  logsDir: string,
  activeFilename: string,
  options: TailLogsOptions = {}
): { file: string | null; entries: LogEntryDto[] } {
  const targetFile = options.file ?? activeFilename;
  const resolved = resolveSafeLogPath(logsDir, targetFile);
  if (!resolved) {
    return { file: null, entries: [] };
  }

  const rawBuf = fs.readFileSync(resolved);
  const text = targetFile.endsWith(".gz")
    ? zlib.gunzipSync(rawBuf).toString("utf8")
    : rawBuf.toString("utf8");

  const minLevelNum = options.level ? (LEVEL_PRIORITY[options.level.toLowerCase()] ?? 0) : 0;
  const queryLower = options.q?.trim().toLowerCase() ?? "";
  const limit = Math.min(Math.max(options.limit ?? 200, 1), 1000);

  const lines = text.split("\n").filter((l) => l.trim().length > 0);
  const matched: LogEntryDto[] = [];

  for (let i = lines.length - 1; i >= 0 && matched.length < limit; i -= 1) {
    const line = lines[i];
    if (!line) continue;
    try {
      const parsed = JSON.parse(line) as Record<string, unknown>;
      const rawLevel = parsed.level;
      const levelNum = typeof rawLevel === "number" ? rawLevel : 30;
      const levelStr =
        typeof rawLevel === "number"
          ? (PINO_LEVEL_LABELS[rawLevel] ?? "info")
          : String(rawLevel ?? "info").toLowerCase();

      if (minLevelNum > 0 && levelNum < minLevelNum) continue;

      const component = typeof parsed.component === "string" ? parsed.component : undefined;
      if (options.component && component !== options.component) continue;

      const sourceSlug = typeof parsed.sourceSlug === "string" ? parsed.sourceSlug : undefined;
      if (options.sourceSlug && sourceSlug !== options.sourceSlug) continue;

      const msg = typeof parsed.msg === "string" ? parsed.msg : "";
      if (queryLower && !line.toLowerCase().includes(queryLower)) continue;

      const time =
        typeof parsed.time === "string"
          ? parsed.time
          : typeof parsed.time === "number"
            ? new Date(parsed.time).toISOString()
            : new Date().toISOString();

      const {
        time: _t,
        level: _l,
        component: _c,
        msg: _m,
        reqId,
        sourceSlug: _s,
        runId,
        eventId,
        durationMs,
        ...rest
      } = parsed;

      matched.push({
        time,
        level: levelStr,
        component,
        msg,
        reqId: typeof reqId === "string" ? reqId : undefined,
        sourceSlug,
        runId: typeof runId === "string" ? runId : undefined,
        eventId: typeof eventId === "string" ? eventId : undefined,
        durationMs: typeof durationMs === "number" ? durationMs : undefined,
        extra: Object.keys(rest).length > 0 ? rest : undefined
      });
    } catch {
      if (!queryLower || line.toLowerCase().includes(queryLower)) {
        matched.push({
          time: new Date().toISOString(),
          level: "info",
          msg: line
        });
      }
    }
  }

  return { file: targetFile, entries: matched };
}
