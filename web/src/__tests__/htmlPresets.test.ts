import { describe, expect, it } from "vitest";
import {
  BUILTIN_THEME_PRESETS,
  DEFAULT_THEME,
  type HtmlBackgroundPreset,
  type ThemeConfig
} from "@game-dashboard/shared";
import { buildPresetHtml, injectThemeIntoHtml } from "../theme/htmlPresets";

const ACTIVE_PRESETS: Array<Exclude<HtmlBackgroundPreset, "none">> = [
  "aurora",
  "starfield",
  "cyber-grid",
  "floating-orbs",
  "helix-lab",
  "concrete-core"
];

describe("buildPresetHtml — portable HTML background contract", () => {
  const helix = BUILTIN_THEME_PRESETS["helix-lab"];

  it.each(ACTIVE_PRESETS)("%s injects the active palette into a self-contained HTML document", (preset) => {
    const html = buildPresetHtml(preset, helix);
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain(`"bg":"${helix.colors.pageBg}"`);
    expect(html).toContain(`"ink":"${helix.colors.textPrimary}"`);
    expect(html).toContain(`"accent":"${helix.colors.accentPrimary}"`);
    expect(html).toContain('"respectReducedMotion":true');
    // Exactly one config block survives the substitution.
    expect(html.match(/\/\*GA_CONFIG\*\//g)).toHaveLength(1);
  });

  it.each(ACTIVE_PRESETS)("%s is offline-safe, sandbox-friendly, and supports live message sync", (preset) => {
    const html = buildPresetHtml(preset, helix);
    // No external scripts, fonts, images, or network calls.
    expect(html).not.toMatch(/https?:\/\//);
    expect(html).not.toMatch(/<(link|img|iframe|script|source)\b[^>]*\b(src|href)\s*=/i);
    expect(html).not.toMatch(/\b(fetch|XMLHttpRequest|WebSocket|localStorage|document\.cookie)\b/);
    // Live palette sync + pointer interactivity + accessibility hooks.
    expect(html).toContain("ga-theme-update");
    expect(html).toContain("prefers-reduced-motion");
  });

  it("follows other palettes and the reduced-motion toggle", () => {
    const theme: ThemeConfig = {
      ...DEFAULT_THEME,
      background: { ...DEFAULT_THEME.background, respectReducedMotion: false }
    };
    const html = buildPresetHtml("helix-lab", theme);
    expect(html).toContain(`"bg":"${DEFAULT_THEME.colors.pageBg}"`);
    expect(html).toContain('<canvas id="lab"');
    expect(html).toContain('"respectReducedMotion":false');
  });

  it("leaves custom HTML without GA_CONFIG markers untouched", () => {
    const custom = "<!doctype html><html><body><canvas></canvas></body></html>";
    expect(injectThemeIntoHtml(custom, helix)).toBe(custom);
  });
});
