import fs from "node:fs";
import path from "node:path";
import { Writable } from "node:stream";
import zlib from "node:zlib";
import pino, { type Logger } from "pino";
import type { LoggingConfig } from "@game-dashboard/shared";

export interface RotatingLoggerHandle {
  logger: Logger;
  getConfig: () => LoggingConfig;
  getActiveLogFile: () => string;
  updateConfig: (next: LoggingConfig) => void;
  pruneOldLogs: (nowMs?: number) => number;
  close: () => void;
}

const LOG_FILE_REGEX = /^app\.(\d{4}-\d{2}-\d{2}(?:-\d{2})?(?:\.\d+)?)\.log(\.gz)?$/;

function formatBucket(date: Date, frequency: "daily" | "hourly"): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  if (frequency === "hourly") {
    const h = String(date.getUTCHours()).padStart(2, "0");
    return `${y}-${m}-${d}-${h}`;
  }
  return `${y}-${m}-${d}`;
}

function compressFileGzipSync(filePath: string): void {
  if (!fs.existsSync(filePath) || filePath.endsWith(".gz")) return;
  const gzPath = `${filePath}.gz`;
  try {
    const data = fs.readFileSync(filePath);
    const compressed = zlib.gzipSync(data);
    fs.writeFileSync(gzPath, compressed);
    fs.unlinkSync(filePath);
  } catch {
    // Keep uncompressed file if compression fails
  }
}

export function createRotatingLogger(
  logsDir: string,
  initialConfig: LoggingConfig,
  enableStdout = true
): RotatingLoggerHandle {
  fs.mkdirSync(logsDir, { recursive: true });

  let config: LoggingConfig = { ...initialConfig };
  let currentBucket = formatBucket(new Date(), config.rotationFrequency);
  let partIndex = 0;
  let currentBytes = 0;
  let closed = false;

  const resolveFilePath = (bucket: string, part: number): string => {
    const suffix = part === 0 ? bucket : `${bucket}.${part}`;
    return path.join(logsDir, `app.${suffix}.log`);
  };

  let activeFile = resolveFilePath(currentBucket, partIndex);
  if (fs.existsSync(activeFile)) {
    currentBytes = fs.statSync(activeFile).size;
  }

  let fd: number | null = fs.openSync(activeFile, "a");

  const rotateIfNeeded = (incomingBytes: number): void => {
    if (closed) return;
    const nowBucket = formatBucket(new Date(), config.rotationFrequency);
    const maxBytes = config.maxFileSizeMb * 1024 * 1024;
    const bucketChanged = nowBucket !== currentBucket;
    const sizeExceeded = currentBytes > 0 && currentBytes + incomingBytes > maxBytes;

    if (!bucketChanged && !sizeExceeded) return;

    const oldFile = activeFile;
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore close errors
      }
      fd = null;
    }

    if (config.compressRotated) {
      compressFileGzipSync(oldFile);
    }

    if (bucketChanged) {
      currentBucket = nowBucket;
      partIndex = 0;
    } else {
      partIndex += 1;
    }

    activeFile = resolveFilePath(currentBucket, partIndex);
    currentBytes = fs.existsSync(activeFile) ? fs.statSync(activeFile).size : 0;
    fd = fs.openSync(activeFile, "a");
    pruneOldLogs();
  };

  const pruneOldLogs = (nowMs = Date.now()): number => {
    if (!fs.existsSync(logsDir)) return 0;
    const cutoffMs = nowMs - config.retentionDays * 24 * 60 * 60 * 1000;
    let deleted = 0;
    for (const entry of fs.readdirSync(logsDir)) {
      if (!LOG_FILE_REGEX.test(entry)) continue;
      const fullPath = path.join(logsDir, entry);
      if (path.resolve(fullPath) === path.resolve(activeFile)) continue;
      try {
        const stat = fs.statSync(fullPath);
        if (stat.mtimeMs < cutoffMs) {
          fs.unlinkSync(fullPath);
          deleted += 1;
        }
      } catch {
        // ignore transient errors
      }
    }
    return deleted;
  };

  const fileWritable = new Writable({
    write(chunk, _encoding, callback) {
      try {
        if (closed) {
          callback();
          return;
        }
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        rotateIfNeeded(buf.length);
        if (fd !== null) {
          fs.writeSync(fd, buf);
          currentBytes += buf.length;
        }
        callback();
      } catch (err) {
        callback(err instanceof Error ? err : new Error(String(err)));
      }
    }
  });

  const streams: pino.StreamEntry[] = [{ level: "debug", stream: fileWritable }];
  if (enableStdout) {
    streams.push({ level: "debug", stream: process.stdout });
  }

  const logger = pino(
    {
      level: config.level,
      timestamp: pino.stdTimeFunctions.isoTime,
      redact: {
        paths: [
          "req.headers.authorization",
          "req.headers['x-webhook-token']",
          "req.headers.cookie",
          "headers.authorization",
          "headers['x-webhook-token']",
          "headers.cookie",
          "token",
          "webhookToken",
          "query.token",
          "password"
        ],
        censor: "[REDACTED]"
      },
      base: undefined
    },
    pino.multistream(streams)
  );

  return {
    logger,
    getConfig: () => ({ ...config }),
    getActiveLogFile: () => path.basename(activeFile),
    updateConfig: (next: LoggingConfig) => {
      const freqChanged = next.rotationFrequency !== config.rotationFrequency;
      config = { ...next };
      logger.level = config.level;
      if (freqChanged) {
        rotateIfNeeded(0);
      }
      pruneOldLogs();
    },
    pruneOldLogs,
    close: () => {
      if (closed) return;
      closed = true;
      if (fd !== null) {
        try {
          fs.closeSync(fd);
        } catch {
          // ignore
        }
        fd = null;
      }
      fileWritable.end();
    }
  };
}

export function isValidLogFilename(filename: string): boolean {
  return LOG_FILE_REGEX.test(filename) && !filename.includes("..") && !filename.includes("/") && !filename.includes("\\");
}
