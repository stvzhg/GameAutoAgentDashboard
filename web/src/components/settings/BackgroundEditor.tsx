import { useRef, useState } from "react";
import { Download, ShieldAlert, Upload } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { HtmlBackgroundPreset, ThemeBackground, ThemeConfig } from "@game-dashboard/shared";
import { api } from "../../api/client";
import { buildPresetHtml, injectThemeIntoHtml } from "../../theme/htmlPresets";

const HTML_PRESETS: HtmlBackgroundPreset[] = [
  "aurora",
  "starfield",
  "cyber-grid",
  "floating-orbs",
  "helix-lab",
  "concrete-core",
  "none"
];

export function BackgroundEditor({
  theme,
  background,
  disabled,
  onChange
}: {
  theme: ThemeConfig;
  background: ThemeBackground;
  disabled: boolean;
  onChange: (next: ThemeBackground) => void;
}) {
  const { t } = useTranslation("settings");
  const imgInputRef = useRef<HTMLInputElement | null>(null);
  const htmlInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const handleUpload = async (file: File, kind: "image" | "html") => {
    setUploadError(null);
    setUploading(true);
    try {
      const res = await api.uploadThemeAsset("backgrounds", file);
      if (kind === "image") {
        onChange({
          ...background,
          type: "image",
          image: { ...background.image, src: res.url }
        });
      } else {
        onChange({
          ...background,
          type: "html",
          html: { ...background.html, file: res.filename, inlineHtml: "" }
        });
      }
    } catch (err) {
      setUploadError(
        t("appearance.uploadError", { error: err instanceof Error ? err.message : String(err) })
      );
    } finally {
      setUploading(false);
    }
  };

  const handleExportHtml = () => {
    let htmlContent = "";
    let filename = `${background.html.preset || "background"}.html`;
    if (background.html.file) {
      window.open(
        `/api/v1/theme/assets/backgrounds/${encodeURIComponent(background.html.file)}`,
        "_blank",
        "noopener,noreferrer"
      );
      return;
    }
    if (background.html.inlineHtml.trim().length > 0) {
      htmlContent = injectThemeIntoHtml(background.html.inlineHtml, theme);
      filename = "custom-background.html";
    } else {
      htmlContent = buildPresetHtml(background.html.preset, theme);
    }
    const blob = new Blob([htmlContent], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const modes: Array<ThemeBackground["type"]> = ["color", "image", "html"];

  return (
    <div className="space-y-4">
      <div
        className="inline-flex rounded-lg border p-0.5 text-xs font-medium"
        style={{ borderColor: "var(--ga-card-border)", backgroundColor: "var(--ga-input-bg)" }}
      >
        {modes.map((mode) => {
          const active = background.type === mode;
          return (
            <button
              key={mode}
              type="button"
              disabled={disabled}
              onClick={() => onChange({ ...background, type: mode })}
              className="rounded-md px-3 py-1.5 transition-colors disabled:opacity-50"
              style={
                active
                  ? { backgroundColor: "var(--ga-accent-primary)", color: "var(--ga-button-text)" }
                  : { color: "var(--ga-text-secondary)" }
              }
            >
              {t(`appearance.bgModes.${mode}`)}
            </button>
          );
        })}
      </div>

      {uploadError && (
        <p className="text-xs font-medium" style={{ color: "var(--ga-error-box-text)" }}>
          {uploadError}
        </p>
      )}

      {background.type === "color" && (
        <label className="block space-y-1 text-xs">
          <span style={{ color: "var(--ga-text-secondary)" }}>{t("appearance.bgColorValue")}</span>
          <input
            type="text"
            disabled={disabled}
            value={background.color.value}
            onChange={(e) =>
              onChange({ ...background, color: { value: e.target.value } })
            }
            className="ga-input ga-font-mono w-full rounded-lg px-3 py-2 text-xs disabled:opacity-60"
          />
        </label>
      )}

      {background.type === "image" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-0 flex-1 space-y-1 text-xs">
              <span style={{ color: "var(--ga-text-secondary)" }}>{t("appearance.bgImageSrc")}</span>
              <input
                type="text"
                disabled={disabled}
                value={background.image.src}
                onChange={(e) =>
                  onChange({
                    ...background,
                    image: { ...background.image, src: e.target.value }
                  })
                }
                className="ga-input ga-font-mono w-full rounded-lg px-3 py-2 text-xs disabled:opacity-60"
              />
            </label>
            <input
              ref={imgInputRef}
              type="file"
              accept=".png,.jpg,.jpeg,.webp,.gif"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleUpload(file, "image");
                e.target.value = "";
              }}
            />
            <button
              type="button"
              disabled={disabled || uploading}
              onClick={() => imgInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium disabled:opacity-50"
              style={{ borderColor: "var(--ga-card-border)", color: "var(--ga-text-primary)" }}
            >
              <Upload className="h-3.5 w-3.5" />
              {t("appearance.bgImageUpload")}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="space-y-1 text-xs">
              <span style={{ color: "var(--ga-text-secondary)" }}>{t("appearance.bgImageFit")}</span>
              <select
                disabled={disabled}
                value={background.image.fit}
                onChange={(e) =>
                  onChange({
                    ...background,
                    image: {
                      ...background.image,
                      fit: e.target.value as "cover" | "contain" | "tile"
                    }
                  })
                }
                className="ga-input w-full rounded-lg px-3 py-2 text-xs"
              >
                {(["cover", "contain", "tile"] as const).map((fit) => (
                  <option key={fit} value={fit}>
                    {t(`appearance.bgImageFits.${fit}`)}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 text-xs">
              <span style={{ color: "var(--ga-text-secondary)" }}>
                {t("appearance.bgImagePosition")}
              </span>
              <input
                type="text"
                disabled={disabled}
                value={background.image.position}
                onChange={(e) =>
                  onChange({
                    ...background,
                    image: { ...background.image, position: e.target.value }
                  })
                }
                className="ga-input w-full rounded-lg px-3 py-2 text-xs"
              />
            </label>

            <label className="space-y-1 text-xs">
              <span style={{ color: "var(--ga-text-secondary)" }}>
                {t("appearance.bgImageBlur", { value: background.image.blurPx })}
              </span>
              <input
                type="range"
                disabled={disabled}
                min={0}
                max={24}
                step={1}
                value={background.image.blurPx}
                onChange={(e) =>
                  onChange({
                    ...background,
                    image: { ...background.image, blurPx: Number(e.target.value) }
                  })
                }
                className="w-full"
              />
            </label>
          </div>
        </div>
      )}

      {background.type === "html" && (
        <div className="space-y-3">
          <div
            className="flex items-start gap-2 rounded-lg border px-3 py-2 text-xs"
            style={{
              borderColor: "color-mix(in srgb, var(--ga-status-running) 35%, transparent)",
              backgroundColor: "color-mix(in srgb, var(--ga-status-running) 10%, transparent)",
              color: "var(--ga-text-secondary)"
            }}
          >
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" style={{ color: "var(--ga-status-running)" }} />
            <span>{t("appearance.bgHtmlSandboxNote")}</span>
          </div>

          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-[180px] flex-1 space-y-1 text-xs">
              <span style={{ color: "var(--ga-text-secondary)" }}>
                {t("appearance.bgHtmlPreset")}
              </span>
              <select
                disabled={disabled}
                value={background.html.preset}
                onChange={(e) =>
                  onChange({
                    ...background,
                    html: {
                      ...background.html,
                      preset: e.target.value as HtmlBackgroundPreset,
                      file: "",
                      inlineHtml: ""
                    }
                  })
                }
                className="ga-input w-full rounded-lg px-3 py-2 text-xs"
              >
                {HTML_PRESETS.map((p) => (
                  <option key={p} value={p}>
                    {t(`appearance.bgHtmlPresets.${p}`)}
                  </option>
                ))}
              </select>
            </label>
            <input
              ref={htmlInputRef}
              type="file"
              accept=".html"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleUpload(file, "html");
                e.target.value = "";
              }}
            />
            <button
              type="button"
              disabled={disabled || uploading}
              onClick={() => htmlInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium disabled:opacity-50"
              style={{ borderColor: "var(--ga-card-border)", color: "var(--ga-text-primary)" }}
            >
              <Upload className="h-3.5 w-3.5" />
              {t("appearance.bgHtmlUpload")}
            </button>
            <button
              type="button"
              disabled={
                disabled ||
                (background.html.preset === "none" &&
                  !background.html.file &&
                  background.html.inlineHtml.trim().length === 0)
              }
              onClick={handleExportHtml}
              className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium disabled:opacity-50"
              style={{ borderColor: "var(--ga-card-border)", color: "var(--ga-text-primary)" }}
            >
              <Download className="h-3.5 w-3.5" />
              {t("appearance.bgHtmlExport")}
            </button>
          </div>

          {background.html.file && (
            <p className="ga-font-mono text-[11px]" style={{ color: "var(--ga-accent-primary)" }}>
              {background.html.file}
            </p>
          )}

          <label className="block space-y-1 text-xs">
            <span style={{ color: "var(--ga-text-secondary)" }}>{t("appearance.bgHtmlInline")}</span>
            <textarea
              disabled={disabled}
              rows={4}
              value={background.html.inlineHtml}
              onChange={(e) =>
                onChange({
                  ...background,
                  html: { ...background.html, inlineHtml: e.target.value, file: "" }
                })
              }
              className="ga-input ga-font-mono w-full rounded-lg p-2.5 text-xs disabled:opacity-60"
            />
          </label>
        </div>
      )}

      {/* Overlay Scrim & Motion */}
      <div className="grid grid-cols-1 gap-3 border-t pt-3 sm:grid-cols-3" style={{ borderColor: "var(--ga-card-border)" }}>
        <label className="space-y-1 text-xs">
          <span style={{ color: "var(--ga-text-secondary)" }}>{t("appearance.bgOverlayColor")}</span>
          <div className="flex items-center gap-2">
            <input
              type="color"
              disabled={disabled}
              value={background.overlayColor.slice(0, 7)}
              onChange={(e) => onChange({ ...background, overlayColor: e.target.value })}
              className="ga-input h-8 w-10 cursor-pointer rounded p-0.5"
            />
            <input
              type="text"
              disabled={disabled}
              value={background.overlayColor}
              onChange={(e) => onChange({ ...background, overlayColor: e.target.value })}
              className="ga-input ga-font-mono w-full rounded-lg px-2 py-1.5 text-xs"
            />
          </div>
        </label>

        <label className="space-y-1 text-xs">
          <span style={{ color: "var(--ga-text-secondary)" }}>
            {t("appearance.bgOverlayOpacity", { value: background.overlayOpacity.toFixed(2) })}
          </span>
          <input
            type="range"
            disabled={disabled}
            min={0}
            max={0.95}
            step={0.05}
            value={background.overlayOpacity}
            onChange={(e) =>
              onChange({ ...background, overlayOpacity: Number(e.target.value) })
            }
            className="w-full"
          />
        </label>

        <label className="flex items-center gap-2 self-end pb-1.5 text-xs">
          <input
            type="checkbox"
            disabled={disabled}
            checked={background.respectReducedMotion}
            onChange={(e) =>
              onChange({ ...background, respectReducedMotion: e.target.checked })
            }
          />
          <span style={{ color: "var(--ga-text-secondary)" }}>
            {t("appearance.bgReducedMotion")}
          </span>
        </label>
      </div>
    </div>
  );
}
