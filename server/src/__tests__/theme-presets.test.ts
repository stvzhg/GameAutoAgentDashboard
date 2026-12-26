import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BUILTIN_THEME_PRESETS, ThemeConfigSchema } from "@game-dashboard/shared";
import { buildApp, type AppContext } from "../app.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const webPublic = path.join(repoRoot, "web", "public");

describe("built-in theme presets", () => {
  it.each(Object.entries(BUILTIN_THEME_PRESETS))("%s validates against ThemeConfigSchema", (key, preset) => {
    const parsed = ThemeConfigSchema.parse(preset);
    expect(parsed.preset).toBe(key);
  });

  it.each(Object.entries(BUILTIN_THEME_PRESETS))("%s only references bundled agent icons", (_key, preset) => {
    for (const src of Object.values(preset.agentIcons.byAdapter)) {
      expect(src.startsWith("/icons/")).toBe(true);
      expect(fs.existsSync(path.join(webPublic, src))).toBe(true);
    }
  });

  it("ships the helix-lab HTML animation background as a bundled preset", () => {
    const helix = BUILTIN_THEME_PRESETS["helix-lab"];
    expect(helix.background.type).toBe("html");
    expect(helix.background.html.preset).toBe("helix-lab");
    expect(fs.existsSync(path.join(repoRoot, "web", "src", "theme", "presets", "helix-lab.html"))).toBe(true);
  });

  it("ships the concrete-core HTML animation background as a bundled preset", () => {
    const concrete = BUILTIN_THEME_PRESETS["concrete-core"];
    expect(concrete.background.type).toBe("html");
    expect(concrete.background.html.preset).toBe("concrete-core");
    expect(fs.existsSync(path.join(repoRoot, "web", "src", "theme", "presets", "concrete-core.html"))).toBe(true);
  });
});

describe("helix-lab theme persistence", () => {
  let tmpDir: string;
  let ctx: AppContext;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ga-theme-helix-"));
    ctx = await buildApp({ dataDir: tmpDir, nodeEnv: "test", enableStdoutLogs: false, disableTimers: true });
  });

  afterEach(async () => {
    await ctx.app.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("round-trips through PUT /api/v1/settings/theme and theme.json", async () => {
    const res = await ctx.app.inject({
      method: "PUT",
      url: "/api/v1/settings/theme",
      payload: BUILTIN_THEME_PRESETS["helix-lab"]
    });
    expect(res.statusCode).toBe(200);

    const saved = JSON.parse(fs.readFileSync(ctx.config.themeConfigPath, "utf8"));
    expect(saved.preset).toBe("helix-lab");
    expect(saved.background.html.preset).toBe("helix-lab");

    const reread = await ctx.app.inject({ method: "GET", url: "/api/v1/settings/theme" });
    expect(reread.json().theme.agentIcons.byAdapter.maaend).toBe("/icons/themes/helix-lab/maaend.svg");
    expect(Object.keys(reread.json().presets)).toContain("helix-lab");
  });

  it("round-trips concrete-core through PUT /api/v1/settings/theme and theme.json", async () => {
    const res = await ctx.app.inject({
      method: "PUT",
      url: "/api/v1/settings/theme",
      payload: BUILTIN_THEME_PRESETS["concrete-core"]
    });
    expect(res.statusCode).toBe(200);

    const saved = JSON.parse(fs.readFileSync(ctx.config.themeConfigPath, "utf8"));
    expect(saved.preset).toBe("concrete-core");
    expect(saved.background.html.preset).toBe("concrete-core");

    const reread = await ctx.app.inject({ method: "GET", url: "/api/v1/settings/theme" });
    expect(reread.json().theme.agentIcons.byAdapter.onedragon).toBe("/icons/themes/concrete-core/onedragon.svg");
    expect(Object.keys(reread.json().presets)).toContain("concrete-core");
  });
});
