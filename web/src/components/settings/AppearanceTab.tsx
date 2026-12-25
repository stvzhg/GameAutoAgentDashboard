import { useEffect, useRef, useState } from "react";
import { Download, Lock, RotateCcw, Save, Upload } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  DEFAULT_THEME,
  ThemeConfigSchema,
  type ThemeColors,
  type ThemeConfig
} from "@game-dashboard/shared";
import { api } from "../../api/client";
import { useTheme } from "../../theme/ThemeProvider";
import { AgentIconsEditor } from "./AgentIconsEditor";
import { BackgroundEditor } from "./BackgroundEditor";

const COLOR_GROUPS: Array<{
  groupKey: "surfaces" | "typography" | "accents" | "statuses";
  keys: Array<keyof ThemeColors>;
}> = [
  { groupKey: "surfaces", keys: ["pageBg", "headerBg", "cardBg", "cardBorder", "drawerBg", "inputBg"] },
  { groupKey: "typography", keys: ["textPrimary", "textSecondary", "textMuted"] },
  { groupKey: "accents", keys: ["accentPrimary", "accentHover", "buttonText", "focusRing"] },
  {
    groupKey: "statuses",
    keys: [
      "statusSuccess",
      "statusPartial",
      "statusFailed",
      "statusRunning",
      "statusPending",
      "errorBoxBg",
      "errorBoxBorder",
      "errorBoxText"
    ]
  }
];

function formatFontExt(filename: string): "woff2" | "woff" | "truetype" | "opentype" {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".woff2")) return "woff2";
  if (lower.endsWith(".woff")) return "woff";
  if (lower.endsWith(".otf")) return "opentype";
  return "truetype";
}

export function AppearanceTab() {
  const { t } = useTranslation("settings");
  const queryClient = useQueryClient();
  const { savedTheme, readOnly, configPath, presets, setPreviewTheme } = useTheme();
  const [draft, setDraft] = useState<ThemeConfig>(savedTheme);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const importInputRef = useRef<HTMLInputElement | null>(null);
  const fontInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDraft(savedTheme);
  }, [savedTheme]);

  useEffect(() => {
    return () => {
      setPreviewTheme(null);
    };
  }, [setPreviewTheme]);

  const applyDraft = (next: ThemeConfig) => {
    setDraft(next);
    setPreviewTheme(next);
    setStatusMsg(null);
    setErrorMsg(null);
  };

  const saveMutation = useMutation({
    mutationFn: (theme: ThemeConfig) => api.saveTheme(theme),
    onSuccess: (res) => {
      setPreviewTheme(null);
      setStatusMsg(t("appearance.savedToast", { path: res.configPath }));
      setErrorMsg(null);
      void queryClient.invalidateQueries({ queryKey: ["theme"] });
    },
    onError: (err: Error) => {
      setErrorMsg(err.message);
    }
  });

  const handleExport = () => {
    const blob = new Blob([`${JSON.stringify(draft, null, 2)}\n`], {
      type: "application/json"
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "theme.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = async (file: File) => {
    setErrorMsg(null);
    try {
      const text = await file.text();
      const raw = JSON.parse(text) as unknown;
      const parsed = ThemeConfigSchema.safeParse(raw);
      if (!parsed.success) {
        setErrorMsg(
          t("appearance.importError", {
            error: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")
          })
        );
        return;
      }
      applyDraft(parsed.data);
    } catch (err) {
      setErrorMsg(
        t("appearance.importError", { error: err instanceof Error ? err.message : String(err) })
      );
    }
  };

  const handleFontUpload = async (file: File) => {
    setErrorMsg(null);
    try {
      const res = await api.uploadThemeAsset("fonts", file);
      const family = file.name.replace(/\.(woff2|woff|ttf|otf)$/i, "").replace(/[^a-zA-Z0-9 _-]/g, "");
      const nextFont = {
        family: family || "CustomFont",
        file: res.filename,
        format: formatFontExt(res.filename)
      };
      applyDraft({
        ...draft,
        preset: "custom",
        fonts: {
          ...draft.fonts,
          body: `'${nextFont.family}', ${draft.fonts.body}`,
          uploadedFonts: [...draft.fonts.uploadedFonts, nextFont]
        }
      });
      setStatusMsg(t("appearance.fontUploaded", { family: nextFont.family }));
    } catch (err) {
      setErrorMsg(
        t("appearance.uploadError", { error: err instanceof Error ? err.message : String(err) })
      );
    }
  };

  const presetKeys = Object.keys(presets);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <code
          className="ga-font-mono rounded px-2 py-1"
          style={{ backgroundColor: "var(--ga-input-bg)", color: "var(--ga-text-secondary)" }}
        >
          {t("appearance.configPath", { path: configPath })}
        </code>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleImport(f);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium"
            style={{ borderColor: "var(--ga-card-border)", color: "var(--ga-text-primary)" }}
          >
            <Upload className="h-3.5 w-3.5" />
            {t("appearance.importJson")}
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium"
            style={{ borderColor: "var(--ga-card-border)", color: "var(--ga-text-primary)" }}
          >
            <Download className="h-3.5 w-3.5" />
            {t("appearance.exportJson")}
          </button>
          <button
            type="button"
            onClick={() => applyDraft(DEFAULT_THEME)}
            className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium"
            style={{ borderColor: "var(--ga-card-border)", color: "var(--ga-text-secondary)" }}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {t("appearance.reset")}
          </button>
        </div>
      </div>

      {readOnly && (
        <div
          data-testid="theme-readonly-banner"
          className="flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium"
          style={{
            borderColor: "color-mix(in srgb, var(--ga-status-partial) 45%, transparent)",
            backgroundColor: "color-mix(in srgb, var(--ga-status-partial) 12%, transparent)",
            color: "var(--ga-status-partial)"
          }}
        >
          <Lock className="h-4 w-4 shrink-0" />
          <span>{t("appearance.readOnlyNotice")}</span>
        </div>
      )}

      {statusMsg && (
        <div
          className="rounded-lg border px-3 py-2 text-xs font-medium"
          style={{
            borderColor: "color-mix(in srgb, var(--ga-status-success) 40%, transparent)",
            backgroundColor: "color-mix(in srgb, var(--ga-status-success) 10%, transparent)",
            color: "var(--ga-status-success)"
          }}
        >
          {statusMsg}
        </div>
      )}

      {errorMsg && (
        <div
          className="rounded-lg border px-3 py-2 text-xs font-medium"
          style={{
            borderColor: "var(--ga-error-box-border)",
            backgroundColor: "color-mix(in srgb, var(--ga-error-box-bg) 70%, transparent)",
            color: "var(--ga-error-box-text)"
          }}
        >
          {errorMsg}
        </div>
      )}

      {/* Presets */}
      <section className="space-y-2.5">
        <h3 className="text-sm font-semibold">{t("appearance.presetsTitle")}</h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {presetKeys.map((key) => {
            const p = presets[key]!;
            const active = draft.preset === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => applyDraft(p)}
                className="flex flex-col gap-2 rounded-xl border p-3 text-left transition-all"
                style={{
                  borderColor: active ? "var(--ga-accent-primary)" : "var(--ga-card-border)",
                  backgroundColor: p.colors.cardBg,
                  color: p.colors.textPrimary
                }}
              >
                <div className="flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded-full" style={{ backgroundColor: p.colors.pageBg }} />
                  <span className="h-3 w-3 rounded-full" style={{ backgroundColor: p.colors.accentPrimary }} />
                  <span className="h-3 w-3 rounded-full" style={{ backgroundColor: p.colors.statusFailed }} />
                </div>
                <span className="text-xs font-semibold">{t(`appearance.presets.${key}`)}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Background */}
      <section className="ga-card space-y-3 p-4">
        <h3 className="text-sm font-semibold">{t("appearance.backgroundTitle")}</h3>
        <BackgroundEditor
          theme={draft}
          background={draft.background}
          disabled={false}
          onChange={(background) => applyDraft({ ...draft, background })}
        />
      </section>

      {/* Agent Icons */}
      <section className="ga-card space-y-3 p-4">
        <h3 className="text-sm font-semibold">{t("appearance.agentIconsTitle")}</h3>
        <AgentIconsEditor
          agentIcons={draft.agentIcons}
          onChange={(agentIcons) => applyDraft({ ...draft, preset: "custom", agentIcons })}
        />
      </section>

      {/* Surface & Glassmorphism */}
      <section className="ga-card space-y-3 p-4">
        <h3 className="text-sm font-semibold">{t("appearance.surfaceTitle")}</h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <label className="space-y-1 text-xs">
            <span style={{ color: "var(--ga-text-secondary)" }}>
              {t("appearance.cardOpacity", { value: draft.surface.cardOpacity.toFixed(2) })}
            </span>
            <input
              type="range"
              min={0.4}
              max={1}
              step={0.02}
              value={draft.surface.cardOpacity}
              onChange={(e) =>
                applyDraft({
                  ...draft,
                  surface: { ...draft.surface, cardOpacity: Number(e.target.value) }
                })
              }
              className="w-full"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span style={{ color: "var(--ga-text-secondary)" }}>
              {t("appearance.cardBlurPx", { value: draft.surface.cardBlurPx })}
            </span>
            <input
              type="range"
              min={0}
              max={24}
              step={1}
              value={draft.surface.cardBlurPx}
              onChange={(e) =>
                applyDraft({
                  ...draft,
                  surface: { ...draft.surface, cardBlurPx: Number(e.target.value) }
                })
              }
              className="w-full"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span style={{ color: "var(--ga-text-secondary)" }}>
              {t("appearance.cardRadiusPx", { value: draft.surface.cardRadiusPx })}
            </span>
            <input
              type="range"
              min={0}
              max={28}
              step={1}
              value={draft.surface.cardRadiusPx}
              onChange={(e) =>
                applyDraft({
                  ...draft,
                  surface: { ...draft.surface, cardRadiusPx: Number(e.target.value) }
                })
              }
              className="w-full"
            />
          </label>
        </div>
      </section>

      {/* Colors */}
      <section className="ga-card space-y-4 p-4">
        <h3 className="text-sm font-semibold">{t("appearance.colorsTitle")}</h3>
        <div className="space-y-4">
          {COLOR_GROUPS.map((group) => (
            <div key={group.groupKey} className="space-y-2">
              <h4 className="text-xs font-medium" style={{ color: "var(--ga-text-muted)" }}>
                {t(`appearance.colorGroups.${group.groupKey}`)}
              </h4>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {group.keys.map((key) => (
                  <label key={key} className="space-y-1 text-xs">
                    <span style={{ color: "var(--ga-text-secondary)" }}>
                      {t(`appearance.colorLabels.${key}`)}
                    </span>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={draft.colors[key].slice(0, 7)}
                        onChange={(e) =>
                          applyDraft({
                            ...draft,
                            preset: "custom",
                            colors: { ...draft.colors, [key]: e.target.value }
                          })
                        }
                        className="ga-input h-8 w-9 cursor-pointer rounded p-0.5"
                      />
                      <input
                        type="text"
                        value={draft.colors[key]}
                        onChange={(e) =>
                          applyDraft({
                            ...draft,
                            preset: "custom",
                            colors: { ...draft.colors, [key]: e.target.value }
                          })
                        }
                        className="ga-input ga-font-mono w-full rounded-lg px-2 py-1.5 text-xs"
                      />
                    </div>
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Fonts */}
      <section className="ga-card space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">{t("appearance.fontsTitle")}</h3>
          <input
            ref={fontInputRef}
            type="file"
            accept=".woff2,.woff,.ttf,.otf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleFontUpload(f);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => fontInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium"
            style={{ borderColor: "var(--ga-card-border)", color: "var(--ga-text-primary)" }}
          >
            <Upload className="h-3.5 w-3.5" />
            {t("appearance.uploadFont")}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-xs">
            <span style={{ color: "var(--ga-text-secondary)" }}>{t("appearance.fontDisplay")}</span>
            <input
              type="text"
              value={draft.fonts.display}
              onChange={(e) =>
                applyDraft({ ...draft, preset: "custom", fonts: { ...draft.fonts, display: e.target.value } })
              }
              className="ga-input ga-font-mono w-full rounded-lg px-3 py-2 text-xs"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span style={{ color: "var(--ga-text-secondary)" }}>{t("appearance.fontBody")}</span>
            <input
              type="text"
              value={draft.fonts.body}
              onChange={(e) =>
                applyDraft({ ...draft, preset: "custom", fonts: { ...draft.fonts, body: e.target.value } })
              }
              className="ga-input ga-font-mono w-full rounded-lg px-3 py-2 text-xs"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span style={{ color: "var(--ga-text-secondary)" }}>{t("appearance.fontMono")}</span>
            <input
              type="text"
              value={draft.fonts.mono}
              onChange={(e) =>
                applyDraft({ ...draft, preset: "custom", fonts: { ...draft.fonts, mono: e.target.value } })
              }
              className="ga-input ga-font-mono w-full rounded-lg px-3 py-2 text-xs"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span style={{ color: "var(--ga-text-secondary)" }}>
              {t("appearance.baseFontSizePx", { value: draft.fonts.baseFontSizePx })}
            </span>
            <input
              type="range"
              min={12}
              max={20}
              step={1}
              value={draft.fonts.baseFontSizePx}
              onChange={(e) =>
                applyDraft({
                  ...draft,
                  fonts: { ...draft.fonts, baseFontSizePx: Number(e.target.value) }
                })
              }
              className="w-full"
            />
          </label>
        </div>

        <label className="block space-y-1 text-xs">
          <span style={{ color: "var(--ga-text-secondary)" }}>{t("appearance.customFontUrls")}</span>
          <textarea
            rows={2}
            value={draft.fonts.customFontUrls.join("\n")}
            onChange={(e) =>
              applyDraft({
                ...draft,
                fonts: {
                  ...draft.fonts,
                  customFontUrls: e.target.value
                    .split("\n")
                    .map((s) => s.trim())
                    .filter((s) => s.length > 0)
                }
              })
            }
            className="ga-input ga-font-mono w-full rounded-lg p-2.5 text-xs"
          />
        </label>
      </section>

      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={() => {
            setDraft(savedTheme);
            setPreviewTheme(null);
          }}
          className="rounded-lg border px-4 py-2 text-xs font-medium"
          style={{ borderColor: "var(--ga-card-border)", color: "var(--ga-text-secondary)" }}
        >
          {t("appearance.revert")}
        </button>
        <button
          type="button"
          disabled={readOnly || saveMutation.isPending}
          onClick={() => saveMutation.mutate(draft)}
          className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-50"
          style={{
            backgroundColor: "var(--ga-accent-primary)",
            color: "var(--ga-button-text)"
          }}
        >
          <Save className="h-3.5 w-3.5" />
          {t("appearance.save")}
        </button>
      </div>
    </div>
  );
}
