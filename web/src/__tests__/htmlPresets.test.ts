import { describe, expect, it } from "vitest";
import { BUILTIN_THEME_PRESETS, DEFAULT_THEME, type ThemeConfig } from "@game-dashboard/shared";
import { buildPresetHtml } from "../theme/htmlPresets";

describe("buildPresetHtml — helix-lab", () => {
  const helix = BUILTIN_THEME_PRESETS["helix-lab"];

  it("injects the active palette into the self-contained preset", () => {
    const html = buildPresetHtml("helix-lab", helix);
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain('<canvas id="lab"');
    expect(html).toContain(`"bg":"${helix.colors.pageBg}"`);
    expect(html).toContain(`"ink":"${helix.colors.textPrimary}"`);
    expect(html).toContain(`"accent":"${helix.colors.accentPrimary}"`);
    expect(html).toContain('"respectReducedMotion":true');
    // Exactly one config block survives the substitution.
    expect(html.match(/\/\*GA_CONFIG\*\//g)).toHaveLength(1);
  });

  it("follows other palettes and the reduced-motion toggle", () => {
    const theme: ThemeConfig = {
      ...DEFAULT_THEME,
      background: { ...DEFAULT_THEME.background, respectReducedMotion: false }
    };
    const html = buildPresetHtml("helix-lab", theme);
    expect(html).toContain(`"bg":"${DEFAULT_THEME.colors.pageBg}"`);
    expect(html).toContain('"respectReducedMotion":false');
  });

  it("is offline-safe and sandbox-friendly", () => {
    const html = buildPresetHtml("helix-lab", helix);
    // No external scripts, fonts, images, or network calls.
    expect(html).not.toMatch(/https?:\/\//);
    expect(html).not.toMatch(/<(link|img|iframe|script|source)\b[^>]*\b(src|href)\s*=/i);
    expect(html).not.toMatch(/\b(fetch|XMLHttpRequest|WebSocket|localStorage|document\.cookie)\b/);
    // Live palette sync + accessibility hooks.
    expect(html).toContain("ga-theme-update");
    expect(html).toContain("prefers-reduced-motion");
  });
});
