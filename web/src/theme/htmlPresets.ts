import type { HtmlBackgroundPreset, ThemeConfig } from "@game-dashboard/shared";
import auroraHtml from "./presets/aurora.html?raw";
import concreteCoreHtml from "./presets/concrete-core.html?raw";
import cyberGridHtml from "./presets/cyber-grid.html?raw";
import floatingOrbsHtml from "./presets/floating-orbs.html?raw";
import helixLabHtml from "./presets/helix-lab.html?raw";
import starfieldHtml from "./presets/starfield.html?raw";

const GA_CONFIG_PATTERN = /\/\*GA_CONFIG\*\/[\s\S]*?\/\*END_GA_CONFIG\*\//;

export interface HtmlBackgroundRuntimeConfig {
  bg: string;
  ink: string;
  accent: string;
  accent2: string;
  warn: string;
  muted: string;
  respectReducedMotion: boolean;
}

const PRESET_TEMPLATES: Record<Exclude<HtmlBackgroundPreset, "none">, string> = {
  aurora: auroraHtml,
  "cyber-grid": cyberGridHtml,
  starfield: starfieldHtml,
  "floating-orbs": floatingOrbsHtml,
  "helix-lab": helixLabHtml,
  "concrete-core": concreteCoreHtml
};

export function toHtmlRuntimeConfig(theme: ThemeConfig): HtmlBackgroundRuntimeConfig {
  return {
    bg: theme.colors.pageBg,
    ink: theme.colors.textPrimary,
    accent: theme.colors.accentPrimary,
    accent2: theme.colors.statusRunning,
    warn: theme.colors.statusPartial,
    muted: theme.colors.textMuted,
    respectReducedMotion: theme.background.respectReducedMotion
  };
}

/**
 * Injects the active palette into a standalone HTML background file that declares a
 * `/*GA_CONFIG*\/{...}/*END_GA_CONFIG*\/` block. Files without the marker are returned as-is.
 * The resulting HTML remains standalone-safe and listens for `ga-theme-update` and `pointer`
 * `postMessage` events inside `<iframe sandbox="allow-scripts" referrerPolicy="no-referrer">`.
 */
export function injectThemeIntoHtml(html: string, theme: ThemeConfig): string {
  if (!GA_CONFIG_PATTERN.test(html)) return html;
  const json = JSON.stringify(toHtmlRuntimeConfig(theme)).replace(/</g, "\\u003c");
  return html.replace(GA_CONFIG_PATTERN, `/*GA_CONFIG*/${json}/*END_GA_CONFIG*/`);
}

export function buildPresetHtml(
  preset: HtmlBackgroundPreset,
  theme: ThemeConfig
): string {
  if (preset === "none") {
    return `<!doctype html><html><body style="margin:0;background:${theme.colors.pageBg};"></body></html>`;
  }
  const template = PRESET_TEMPLATES[preset];
  if (!template) {
    return `<!doctype html><html><body style="margin:0;background:${theme.colors.pageBg};"></body></html>`;
  }
  return injectThemeIntoHtml(template, theme);
}
