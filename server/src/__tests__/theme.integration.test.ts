import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BUILTIN_THEME_PRESETS } from "@game-dashboard/shared";
import { buildApp, type AppContext } from "../app.js";

describe("theme integration", () => {
  let tmpDir: string;
  let ctx: AppContext;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ga-theme-"));
    ctx = await buildApp({
      dataDir: tmpDir,
      nodeEnv: "test",
      enableStdoutLogs: false,
      disableTimers: true
    });
  });

  afterEach(async () => {
    await ctx.app.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("returns default preset, persists PUT updates to theme.json, and falls back on corrupt file", async () => {
    const initial = await ctx.app.inject({ method: "GET", url: "/api/v1/settings/theme" });
    expect(initial.statusCode).toBe(200);
    expect(initial.json().theme.preset).toBe("midnight-slate");
    expect(initial.json().readOnly).toBe(false);

    const nextTheme = {
      ...BUILTIN_THEME_PRESETS["cyber-neon"],
      background: {
        ...BUILTIN_THEME_PRESETS["cyber-neon"].background,
        type: "html" as const,
        html: { preset: "aurora" as const, file: "", inlineHtml: "" }
      }
    };

    const putRes = await ctx.app.inject({
      method: "PUT",
      url: "/api/v1/settings/theme",
      payload: nextTheme
    });
    expect(putRes.statusCode).toBe(200);
    expect(fs.existsSync(ctx.config.themeConfigPath)).toBe(true);
    const saved = JSON.parse(fs.readFileSync(ctx.config.themeConfigPath, "utf8"));
    expect(saved.preset).toBe("cyber-neon");

    // Corrupt file on disk and trigger reload => keeps last known good theme
    fs.writeFileSync(ctx.config.themeConfigPath, "{broken json", "utf8");
    expect(ctx.themes.reloadFromDisk()).toBe(false);
    expect(ctx.themes.getTheme().preset).toBe("cyber-neon");
  });

  it("validates allowed theme asset upload extensions", async () => {
    const boundary = "----testboundary";
    const makeMultipart = (filename: string, content: string, type = "backgrounds") =>
      [
        `--${boundary}`,
        `Content-Disposition: form-data; name="type"`,
        "",
        type,
        `--${boundary}`,
        `Content-Disposition: form-data; name="file"; filename="${filename}"`,
        "Content-Type: application/octet-stream",
        "",
        content,
        `--${boundary}--`,
        ""
      ].join("\r\n");

    const bad = await ctx.app.inject({
      method: "POST",
      url: "/api/v1/theme/assets/upload",
      headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
      payload: makeMultipart("evil.exe", "MZ")
    });
    expect(bad.statusCode).toBe(400);

    const goodHtml = await ctx.app.inject({
      method: "POST",
      url: "/api/v1/theme/assets/upload",
      headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
      payload: makeMultipart("anim.html", "<html><body>hello</body></html>")
    });
    expect(goodHtml.statusCode).toBe(201);
    const assetUrl = goodHtml.json().url as string;

    const served = await ctx.app.inject({ method: "GET", url: assetUrl });
    expect(served.statusCode).toBe(200);
    expect(served.headers["content-type"]).toContain("text/html");

    const goodIcon = await ctx.app.inject({
      method: "POST",
      url: "/api/v1/theme/assets/upload",
      headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
      payload: makeMultipart("custom-game.svg", "<svg xmlns='http://www.w3.org/2000/svg'></svg>", "icons")
    });
    expect(goodIcon.statusCode).toBe(201);
    const iconUrl = goodIcon.json().url as string;
    expect(iconUrl).toMatch(/^\/api\/v1\/theme\/assets\/icons\/.+\.svg$/);

    const servedIcon = await ctx.app.inject({ method: "GET", url: iconUrl });
    expect(servedIcon.statusCode).toBe(200);
    expect(servedIcon.headers["content-type"]).toContain("image/svg+xml");
    expect(servedIcon.headers["content-security-policy"]).toBe("sandbox");
  });
});
