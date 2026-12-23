import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { BUILTIN_THEME_PRESETS, DEFAULT_THEME, type ThemeConfig } from "@game-dashboard/shared";
import { api } from "../api/client";

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  if (clean.length === 3) {
    const r = Number.parseInt(`${clean[0]}${clean[0]}`, 16);
    const g = Number.parseInt(`${clean[1]}${clean[1]}`, 16);
    const b = Number.parseInt(`${clean[2]}${clean[2]}`, 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  if (clean.length >= 6) {
    const r = Number.parseInt(clean.slice(0, 2), 16);
    const g = Number.parseInt(clean.slice(2, 4), 16);
    const b = Number.parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  return hex;
}

export function applyThemeToDocument(theme: ThemeConfig): void {
  const root = document.documentElement;
  const c = theme.colors;
  root.style.setProperty("--ga-page-bg", c.pageBg);
  root.style.setProperty("--ga-header-bg", c.headerBg);
  root.style.setProperty("--ga-card-bg", c.cardBg);
  root.style.setProperty("--ga-card-bg-rgba", hexToRgba(c.cardBg, theme.surface.cardOpacity));
  root.style.setProperty("--ga-card-border", c.cardBorder);
  root.style.setProperty("--ga-drawer-bg", c.drawerBg);
  root.style.setProperty("--ga-input-bg", c.inputBg);
  root.style.setProperty("--ga-text-primary", c.textPrimary);
  root.style.setProperty("--ga-text-secondary", c.textSecondary);
  root.style.setProperty("--ga-text-muted", c.textMuted);
  root.style.setProperty("--ga-accent-primary", c.accentPrimary);
  root.style.setProperty("--ga-accent-hover", c.accentHover);
  root.style.setProperty("--ga-button-text", c.buttonText);
  root.style.setProperty("--ga-focus-ring", c.focusRing);
  root.style.setProperty("--ga-status-success", c.statusSuccess);
  root.style.setProperty("--ga-status-partial", c.statusPartial);
  root.style.setProperty("--ga-status-failed", c.statusFailed);
  root.style.setProperty("--ga-status-running", c.statusRunning);
  root.style.setProperty("--ga-status-pending", c.statusPending);
  root.style.setProperty("--ga-error-box-bg", c.errorBoxBg);
  root.style.setProperty("--ga-error-box-border", c.errorBoxBorder);
  root.style.setProperty("--ga-error-box-text", c.errorBoxText);

  root.style.setProperty("--ga-card-opacity", String(theme.surface.cardOpacity));
  root.style.setProperty("--ga-card-blur", `${theme.surface.cardBlurPx}px`);
  root.style.setProperty("--ga-card-radius", `${theme.surface.cardRadiusPx}px`);
  root.style.setProperty("--ga-agent-icon-size", `${theme.agentIcons.sizePx}px`);
  root.style.setProperty("--ga-agent-icon-radius", `${theme.agentIcons.radiusPx}px`);

  root.style.setProperty("--ga-font-display", theme.fonts.display);
  root.style.setProperty("--ga-font-body", theme.fonts.body);
  root.style.setProperty("--ga-font-mono", theme.fonts.mono);
  root.style.setProperty("--ga-base-font-size", `${theme.fonts.baseFontSizePx}px`);

  document.querySelectorAll("link[data-ga-font-url]").forEach((el) => el.remove());
  for (const url of theme.fonts.customFontUrls) {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = url;
    link.setAttribute("data-ga-font-url", "true");
    document.head.appendChild(link);
  }

  let styleTag = document.getElementById("ga-uploaded-fonts") as HTMLStyleElement | null;
  if (theme.fonts.uploadedFonts.length > 0) {
    if (!styleTag) {
      styleTag = document.createElement("style");
      styleTag.id = "ga-uploaded-fonts";
      document.head.appendChild(styleTag);
    }
    styleTag.textContent = theme.fonts.uploadedFonts
      .map(
        (f) =>
          `@font-face { font-family: '${f.family.replace(/'/g, "")}'; src: url('/api/v1/theme/assets/fonts/${encodeURIComponent(f.file)}') format('${f.format}'); font-display: swap; }`
      )
      .join("\n");
  } else if (styleTag) {
    styleTag.remove();
  }
}

export interface ThemeContextValue {
  theme: ThemeConfig;
  savedTheme: ThemeConfig;
  readOnly: boolean;
  configPath: string;
  presets: Record<string, ThemeConfig>;
  setPreviewTheme: (theme: ThemeConfig | null) => void;
}

export const ThemeContext = createContext<ThemeContextValue>({
  theme: DEFAULT_THEME,
  savedTheme: DEFAULT_THEME,
  readOnly: false,
  configPath: "/data/theme.json",
  presets: BUILTIN_THEME_PRESETS,
  setPreviewTheme: () => {}
});

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { data } = useQuery({
    queryKey: ["theme"],
    queryFn: api.getTheme,
    staleTime: 60_000,
    retry: 1
  });

  const [previewTheme, setPreviewTheme] = useState<ThemeConfig | null>(null);
  const savedTheme = data?.theme ?? DEFAULT_THEME;
  const theme = previewTheme ?? savedTheme;
  const readOnly = data?.readOnly ?? false;
  const configPath = data?.configPath ?? "/data/theme.json";
  const presets = data?.presets ?? BUILTIN_THEME_PRESETS;

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  return (
    <ThemeContext.Provider
      value={{ theme, savedTheme, readOnly, configPath, presets, setPreviewTheme }}
    >
      {children}
    </ThemeContext.Provider>
  );
}
