import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import type { Logger } from "pino";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const SAFE_SCREENSHOT_NAME = /^[a-f0-9-]{16,64}\.webp$/;

function detectImageMagic(buf: Buffer): "png" | "jpeg" | "webp" | null {
  if (buf.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return "png";
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "jpeg";
  }
  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "webp";
  }
  return null;
}

export class ScreenshotService {
  constructor(
    private readonly screenshotsDir: string,
    private readonly logger: Logger
  ) {
    fs.mkdirSync(screenshotsDir, { recursive: true });
  }

  async saveFromBase64(rawInput: string): Promise<string | null> {
    const trimmed = rawInput.trim();
    if (!trimmed) return null;

    const match = /^data:image\/[a-zA-Z0-9+.-]+;base64,(.+)$/s.exec(trimmed);
    const b64 = match?.[1] ?? trimmed;
    const normalized = b64.replace(/\s+/g, "");

    let buffer: Buffer;
    try {
      buffer = Buffer.from(normalized, "base64");
    } catch {
      this.logger.warn({ component: "screenshot" }, "Failed to decode base64 screenshot");
      return null;
    }

    if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
      this.logger.warn(
        { component: "screenshot", sizeBytes: buffer.length },
        "Screenshot rejected due to empty or oversized payload"
      );
      return null;
    }

    const kind = detectImageMagic(buffer);
    if (!kind) {
      this.logger.warn({ component: "screenshot" }, "Screenshot rejected: invalid image magic bytes");
      return null;
    }

    const filename = `${crypto.randomUUID()}.webp`;
    const outPath = path.join(this.screenshotsDir, filename);

    try {
      await sharp(buffer)
        .resize({ width: 1920, withoutEnlargement: true })
        .webp({ quality: 82 })
        .toFile(outPath);
      this.logger.debug({ component: "screenshot", filename, kind }, "Saved screenshot as WebP");
      return filename;
    } catch (err) {
      this.logger.warn({ component: "screenshot", err }, "Failed to process screenshot with sharp");
      return null;
    }
  }

  resolveSafePath(filename: string): string | null {
    if (!SAFE_SCREENSHOT_NAME.test(filename)) return null;
    const dirResolved = path.resolve(this.screenshotsDir);
    const fileResolved = path.resolve(this.screenshotsDir, filename);
    if (!fileResolved.startsWith(`${dirResolved}${path.sep}`)) return null;
    if (!fs.existsSync(fileResolved)) return null;
    return fileResolved;
  }

  pruneOlderThan(days: number, nowMs = Date.now()): number {
    if (!fs.existsSync(this.screenshotsDir)) return 0;
    const cutoffMs = nowMs - days * 24 * 60 * 60 * 1000;
    let deleted = 0;
    for (const entry of fs.readdirSync(this.screenshotsDir)) {
      if (!SAFE_SCREENSHOT_NAME.test(entry)) continue;
      const fullPath = path.join(this.screenshotsDir, entry);
      try {
        const stat = fs.statSync(fullPath);
        if (stat.mtimeMs < cutoffMs) {
          fs.unlinkSync(fullPath);
          deleted += 1;
        }
      } catch {
        // ignore
      }
    }
    return deleted;
  }
}
