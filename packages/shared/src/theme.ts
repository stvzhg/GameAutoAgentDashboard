import { z } from "zod";

export const HexColorSchema = z
  .string()
  .regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/, "Must be a valid hex color");

export const ThemeColorsSchema = z.object({
  pageBg: HexColorSchema,
  headerBg: HexColorSchema,
  cardBg: HexColorSchema,
  cardBorder: HexColorSchema,
  drawerBg: HexColorSchema,
  inputBg: HexColorSchema,
  textPrimary: HexColorSchema,
  textSecondary: HexColorSchema,
  textMuted: HexColorSchema,
  accentPrimary: HexColorSchema,
  accentHover: HexColorSchema,
  buttonText: HexColorSchema,
  focusRing: HexColorSchema,
  statusSuccess: HexColorSchema,
  statusPartial: HexColorSchema,
  statusFailed: HexColorSchema,
  statusRunning: HexColorSchema,
  statusPending: HexColorSchema,
  errorBoxBg: HexColorSchema,
  errorBoxBorder: HexColorSchema,
  errorBoxText: HexColorSchema
});
export type ThemeColors = z.infer<typeof ThemeColorsSchema>;

export const ThemeSurfaceSchema = z.object({
  cardOpacity: z.number().min(0.4).max(1.0).default(0.92),
  cardBlurPx: z.number().min(0).max(24).default(10),
  cardRadiusPx: z.number().min(0).max(28).default(14)
});
export type ThemeSurface = z.infer<typeof ThemeSurfaceSchema>;

export const UploadedFontSchema = z.object({
  family: z.string().min(1).max(100),
  file: z.string().min(1).max(255),
  format: z.enum(["woff2", "woff", "truetype", "opentype"]).default("woff2")
});
export type UploadedFont = z.infer<typeof UploadedFontSchema>;

export const ThemeFontsSchema = z.object({
  display: z.string().min(1).max(300),
  body: z.string().min(1).max(300),
  mono: z.string().min(1).max(300),
  baseFontSizePx: z.number().int().min(12).max(20).default(14),
  customFontUrls: z.array(z.string().url()).default([]),
  uploadedFonts: z.array(UploadedFontSchema).default([])
});
export type ThemeFonts = z.infer<typeof ThemeFontsSchema>;

export const HtmlBackgroundPresetSchema = z.enum([
  "aurora",
  "starfield",
  "cyber-grid",
  "floating-orbs",
  "helix-lab",
  "concrete-core",
  "none"
]);
export type HtmlBackgroundPreset = z.infer<typeof HtmlBackgroundPresetSchema>;

export const ThemeBackgroundSchema = z.object({
  type: z.enum(["color", "image", "html"]).default("color"),
  color: z
    .object({
      value: z.string().min(1).max(500).default("linear-gradient(135deg, #0B0F19 0%, #111827 100%)")
    })
    .default({ value: "linear-gradient(135deg, #0B0F19 0%, #111827 100%)" }),
  image: z
    .object({
      src: z.string().max(1000).default(""),
      fit: z.enum(["cover", "contain", "tile"]).default("cover"),
      position: z.string().max(64).default("center"),
      blurPx: z.number().min(0).max(24).default(0)
    })
    .default({ src: "", fit: "cover", position: "center", blurPx: 0 }),
  html: z
    .object({
      preset: HtmlBackgroundPresetSchema.default("aurora"),
      file: z.string().max(255).default(""),
      inlineHtml: z.string().max(200_000).default("")
    })
    .default({ preset: "aurora", file: "", inlineHtml: "" }),
  overlayColor: HexColorSchema.default("#0B0F19"),
  overlayOpacity: z.number().min(0).max(0.95).default(0.45),
  respectReducedMotion: z.boolean().default(true)
});
export type ThemeBackground = z.infer<typeof ThemeBackgroundSchema>;

export const ThemePresetIdSchema = z.enum([
  "midnight-slate",
  "cyber-neon",
  "tactical-glass",
  "warm-paper-light",
  "helix-lab",
  "concrete-core",
  "custom"
]);
export type ThemePresetId = z.infer<typeof ThemePresetIdSchema>;

export const DEFAULT_AGENT_ICONS = {
  sizePx: 44,
  radiusPx: 12,
  byAdapter: {
    onedragon: "/icons/games/zzz.svg",
    bettergi: "/icons/games/genshin.svg",
    maaend: "/icons/games/endfield.svg",
    generic: "/icons/games/generic.svg",
    custom: "/icons/games/custom.svg"
  },
  bySlug: {} as Record<string, string>
};

export const ThemeAgentIconsSchema = z.object({
  sizePx: z.number().int().min(32).max(56).default(DEFAULT_AGENT_ICONS.sizePx),
  radiusPx: z.number().int().min(0).max(28).default(DEFAULT_AGENT_ICONS.radiusPx),
  byAdapter: z
    .object({
      onedragon: z.string().max(1000).default(DEFAULT_AGENT_ICONS.byAdapter.onedragon),
      bettergi: z.string().max(1000).default(DEFAULT_AGENT_ICONS.byAdapter.bettergi),
      maaend: z.string().max(1000).default(DEFAULT_AGENT_ICONS.byAdapter.maaend),
      generic: z.string().max(1000).default(DEFAULT_AGENT_ICONS.byAdapter.generic),
      custom: z.string().max(1000).default(DEFAULT_AGENT_ICONS.byAdapter.custom)
    })
    .default(DEFAULT_AGENT_ICONS.byAdapter),
  bySlug: z.record(z.string().max(1000)).default({})
});
export type ThemeAgentIcons = z.infer<typeof ThemeAgentIconsSchema>;

export const ThemeConfigSchema = z.object({
  $schema: z.string().optional(),
  version: z.literal(1).default(1),
  preset: ThemePresetIdSchema.default("midnight-slate"),
  colors: ThemeColorsSchema,
  surface: ThemeSurfaceSchema.default({}),
  fonts: ThemeFontsSchema,
  background: ThemeBackgroundSchema.default({}),
  agentIcons: ThemeAgentIconsSchema.default(DEFAULT_AGENT_ICONS)
});
export type ThemeConfig = z.infer<typeof ThemeConfigSchema>;

const DEFAULT_FONTS: ThemeFonts = {
  display: "Inter, 'Noto Sans SC', system-ui, -apple-system, sans-serif",
  body: "Inter, 'Noto Sans SC', system-ui, -apple-system, sans-serif",
  mono: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
  baseFontSizePx: 14,
  customFontUrls: [],
  uploadedFonts: []
};

export const BUILTIN_THEME_PRESETS: Record<Exclude<ThemePresetId, "custom">, ThemeConfig> = {
  "midnight-slate": {
    $schema: "./theme.schema.json",
    version: 1,
    preset: "midnight-slate",
    colors: {
      pageBg: "#0B0F19",
      headerBg: "#111827",
      cardBg: "#111827",
      cardBorder: "#1F2937",
      drawerBg: "#0F172A",
      inputBg: "#1E293B",
      textPrimary: "#F9FAFB",
      textSecondary: "#9CA3AF",
      textMuted: "#6B7280",
      accentPrimary: "#10B981",
      accentHover: "#059669",
      buttonText: "#052E16",
      focusRing: "#34D399",
      statusSuccess: "#10B981",
      statusPartial: "#F59E0B",
      statusFailed: "#EF4444",
      statusRunning: "#06B6D4",
      statusPending: "#64748B",
      errorBoxBg: "#450A0A",
      errorBoxBorder: "#991B1B",
      errorBoxText: "#FCA5A5"
    },
    surface: {
      cardOpacity: 0.94,
      cardBlurPx: 10,
      cardRadiusPx: 14
    },
    fonts: { ...DEFAULT_FONTS },
    background: {
      type: "color",
      color: { value: "linear-gradient(135deg, #0B0F19 0%, #111827 60%, #0F172A 100%)" },
      image: { src: "", fit: "cover", position: "center", blurPx: 0 },
      html: { preset: "aurora", file: "", inlineHtml: "" },
      overlayColor: "#0B0F19",
      overlayOpacity: 0.4,
      respectReducedMotion: true
    },
    agentIcons: { ...DEFAULT_AGENT_ICONS, byAdapter: { ...DEFAULT_AGENT_ICONS.byAdapter }, bySlug: {} }
  },
  "cyber-neon": {
    $schema: "./theme.schema.json",
    version: 1,
    preset: "cyber-neon",
    colors: {
      pageBg: "#070614",
      headerBg: "#0E0C24",
      cardBg: "#110E2E",
      cardBorder: "#2D2566",
      drawerBg: "#0C0922",
      inputBg: "#1A1542",
      textPrimary: "#F8FAFC",
      textSecondary: "#A5B4FC",
      textMuted: "#6366F1",
      accentPrimary: "#22D3EE",
      accentHover: "#06B6D4",
      buttonText: "#083344",
      focusRing: "#A855F7",
      statusSuccess: "#34D399",
      statusPartial: "#FBBF24",
      statusFailed: "#FB7185",
      statusRunning: "#22D3EE",
      statusPending: "#64748B",
      errorBoxBg: "#3B0722",
      errorBoxBorder: "#BE123C",
      errorBoxText: "#FDA4AF"
    },
    surface: {
      cardOpacity: 0.86,
      cardBlurPx: 14,
      cardRadiusPx: 16
    },
    fonts: { ...DEFAULT_FONTS },
    background: {
      type: "html",
      color: { value: "linear-gradient(135deg, #070614 0%, #1A103D 100%)" },
      image: { src: "", fit: "cover", position: "center", blurPx: 0 },
      html: { preset: "cyber-grid", file: "", inlineHtml: "" },
      overlayColor: "#070614",
      overlayOpacity: 0.35,
      respectReducedMotion: true
    },
    agentIcons: { ...DEFAULT_AGENT_ICONS, byAdapter: { ...DEFAULT_AGENT_ICONS.byAdapter }, bySlug: {} }
  },
  "tactical-glass": {
    $schema: "./theme.schema.json",
    version: 1,
    preset: "tactical-glass",
    colors: {
      pageBg: "#0D1318",
      headerBg: "#141D24",
      cardBg: "#18222B",
      cardBorder: "#2A3947",
      drawerBg: "#121A21",
      inputBg: "#1F2C37",
      textPrimary: "#E2E8F0",
      textSecondary: "#94A3B8",
      textMuted: "#64748B",
      accentPrimary: "#F59E0B",
      accentHover: "#D97706",
      buttonText: "#451A03",
      focusRing: "#FBBF24",
      statusSuccess: "#22C55E",
      statusPartial: "#F59E0B",
      statusFailed: "#EF4444",
      statusRunning: "#38BDF8",
      statusPending: "#64748B",
      errorBoxBg: "#3F1010",
      errorBoxBorder: "#991B1B",
      errorBoxText: "#FECACA"
    },
    surface: {
      cardOpacity: 0.8,
      cardBlurPx: 18,
      cardRadiusPx: 10
    },
    fonts: { ...DEFAULT_FONTS },
    background: {
      type: "html",
      color: { value: "radial-gradient(circle at top right, #1D2E3A, #0D1318)" },
      image: { src: "", fit: "cover", position: "center", blurPx: 0 },
      html: { preset: "starfield", file: "", inlineHtml: "" },
      overlayColor: "#0D1318",
      overlayOpacity: 0.45,
      respectReducedMotion: true
    },
    agentIcons: { ...DEFAULT_AGENT_ICONS, byAdapter: { ...DEFAULT_AGENT_ICONS.byAdapter }, bySlug: {} }
  },
  "warm-paper-light": {
    $schema: "./theme.schema.json",
    version: 1,
    preset: "warm-paper-light",
    colors: {
      pageBg: "#F6F3EC",
      headerBg: "#FFFFFF",
      cardBg: "#FFFFFF",
      cardBorder: "#E5DFD3",
      drawerBg: "#FCFBF8",
      inputBg: "#F3EFE6",
      textPrimary: "#1C1917",
      textSecondary: "#57534E",
      textMuted: "#78716C",
      accentPrimary: "#0F766E",
      accentHover: "#115E59",
      buttonText: "#FFFFFF",
      focusRing: "#14B8A6",
      statusSuccess: "#059669",
      statusPartial: "#D97706",
      statusFailed: "#DC2626",
      statusRunning: "#0284C7",
      statusPending: "#78716C",
      errorBoxBg: "#FEF2F2",
      errorBoxBorder: "#FECACA",
      errorBoxText: "#991B1B"
    },
    surface: {
      cardOpacity: 0.98,
      cardBlurPx: 0,
      cardRadiusPx: 14
    },
    fonts: { ...DEFAULT_FONTS },
    background: {
      type: "color",
      color: { value: "linear-gradient(135deg, #F6F3EC 0%, #EFEAE0 100%)" },
      image: { src: "", fit: "cover", position: "center", blurPx: 0 },
      html: { preset: "none", file: "", inlineHtml: "" },
      overlayColor: "#F6F3EC",
      overlayOpacity: 0,
      respectReducedMotion: true
    },
    agentIcons: { ...DEFAULT_AGENT_ICONS, byAdapter: { ...DEFAULT_AGENT_ICONS.byAdapter }, bySlug: {} }
  },
  /**
   * Helix Lab — clean clinical research-lab aesthetic (original design).
   * Light silver surfaces, ink-black linework, sharp industrial corners, a teal signal
   * accent and amber hazard highlights, paired with the animated `helix-lab` HTML
   * background and a matching original agent icon set.
   */
  "helix-lab": {
    $schema: "./theme.schema.json",
    version: 1,
    preset: "helix-lab",
    colors: {
      pageBg: "#EEF1F4",
      headerBg: "#F8FAFB",
      cardBg: "#FFFFFF",
      cardBorder: "#C9D2DB",
      drawerBg: "#F7F9FA",
      inputBg: "#EBEFF3",
      textPrimary: "#10151B",
      textSecondary: "#46515E",
      textMuted: "#6E7B88",
      accentPrimary: "#0B8FA3",
      accentHover: "#09788A",
      buttonText: "#FFFFFF",
      focusRing: "#22B8CF",
      statusSuccess: "#12976F",
      statusPartial: "#C77C08",
      statusFailed: "#D2333B",
      statusRunning: "#0B8FA3",
      statusPending: "#8793A0",
      errorBoxBg: "#FDF2F2",
      errorBoxBorder: "#EDB4B7",
      errorBoxText: "#9B1C22"
    },
    surface: {
      cardOpacity: 0.86,
      cardBlurPx: 12,
      cardRadiusPx: 4
    },
    fonts: {
      ...DEFAULT_FONTS,
      display: "'DIN Alternate', Bahnschrift, Barlow, 'Noto Sans SC', system-ui, -apple-system, sans-serif"
    },
    background: {
      type: "html",
      color: { value: "linear-gradient(160deg, #F4F6F8 0%, #E6EBF0 100%)" },
      image: { src: "", fit: "cover", position: "center", blurPx: 0 },
      html: { preset: "helix-lab", file: "", inlineHtml: "" },
      overlayColor: "#EEF1F4",
      overlayOpacity: 0.12,
      respectReducedMotion: true
    },
    agentIcons: {
      sizePx: 44,
      radiusPx: 6,
      byAdapter: {
        onedragon: "/icons/themes/helix-lab/onedragon.svg",
        bettergi: "/icons/themes/helix-lab/bettergi.svg",
        maaend: "/icons/themes/helix-lab/maaend.svg",
        generic: "/icons/themes/helix-lab/generic.svg",
        custom: "/icons/themes/helix-lab/custom.svg"
      },
      bySlug: {}
    }
  },
  /**
   * Concretecore (砼核) — brutalist exposed-concrete megastructure aesthetic (original design).
   * Monumental dark concrete surfaces, sharp 2px slab corners, warm sodium-amber signal accent,
   * paired with the animated `concrete-core` HTML background and matching brutalist icon set.
   */
  "concrete-core": {
    $schema: "./theme.schema.json",
    version: 1,
    preset: "concrete-core",
    colors: {
      pageBg: "#1A1C1E",
      headerBg: "#222528",
      cardBg: "#25282C",
      cardBorder: "#3A3F44",
      drawerBg: "#1E2023",
      inputBg: "#151719",
      textPrimary: "#E4E6E5",
      textSecondary: "#A3A8AC",
      textMuted: "#6E7479",
      accentPrimary: "#D4843E",
      accentHover: "#BA6F2D",
      buttonText: "#141210",
      focusRing: "#E59A54",
      statusSuccess: "#6B9E78",
      statusPartial: "#D4843E",
      statusFailed: "#C4514A",
      statusRunning: "#7FA1B8",
      statusPending: "#6E7479",
      errorBoxBg: "#2D1A19",
      errorBoxBorder: "#7A332E",
      errorBoxText: "#EAB6B2"
    },
    surface: {
      cardOpacity: 0.88,
      cardBlurPx: 8,
      cardRadiusPx: 2
    },
    fonts: {
      ...DEFAULT_FONTS,
      display: "'DIN Alternate', Bahnschrift, 'PingFang SC', 'Noto Sans SC', system-ui, sans-serif"
    },
    background: {
      type: "html",
      color: { value: "linear-gradient(180deg, #1F2225 0%, #141618 100%)" },
      image: { src: "", fit: "cover", position: "center", blurPx: 0 },
      html: { preset: "concrete-core", file: "", inlineHtml: "" },
      overlayColor: "#141618",
      overlayOpacity: 0.16,
      respectReducedMotion: true
    },
    agentIcons: {
      sizePx: 44,
      radiusPx: 2,
      byAdapter: {
        onedragon: "/icons/themes/concrete-core/onedragon.svg",
        bettergi: "/icons/themes/concrete-core/bettergi.svg",
        maaend: "/icons/themes/concrete-core/maaend.svg",
        generic: "/icons/themes/concrete-core/generic.svg",
        custom: "/icons/themes/concrete-core/custom.svg"
      },
      bySlug: {}
    }
  }
};

export const DEFAULT_THEME: ThemeConfig = BUILTIN_THEME_PRESETS["midnight-slate"];

export const ThemeResponseSchema = z.object({
  theme: ThemeConfigSchema,
  configPath: z.string(),
  readOnly: z.boolean(),
  presets: z.record(ThemeConfigSchema)
});
export type ThemeResponse = z.infer<typeof ThemeResponseSchema>;
