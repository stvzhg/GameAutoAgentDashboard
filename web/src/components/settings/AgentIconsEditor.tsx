import { useRef, useState } from "react";
import { Plus, RotateCcw, Trash2, Upload } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  DEFAULT_AGENT_ICONS,
  type AdapterType,
  type ThemeAgentIcons
} from "@game-dashboard/shared";
import { api } from "../../api/client";

const ADAPTER_LIST: AdapterType[] = ["onedragon", "bettergi", "maaend", "generic", "custom"];

export function AgentIconsEditor({
  agentIcons,
  onChange
}: {
  agentIcons: ThemeAgentIcons;
  onChange: (next: ThemeAgentIcons) => void;
}) {
  const { t } = useTranslation(["settings", "adapters"]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [newSlug, setNewSlug] = useState("");
  const [newSlugUrl, setNewSlugUrl] = useState("");
  const fileInputs = useRef<Record<string, HTMLInputElement | null>>({});

  const handleUpload = async (
    file: File,
    target: { kind: "adapter"; adapter: AdapterType } | { kind: "slug"; slug: string }
  ) => {
    const key = target.kind === "adapter" ? `adapter:${target.adapter}` : `slug:${target.slug}`;
    setUploadError(null);
    setUploadingKey(key);
    try {
      const res = await api.uploadThemeAsset("icons", file);
      if (target.kind === "adapter") {
        onChange({
          ...agentIcons,
          byAdapter: {
            ...agentIcons.byAdapter,
            [target.adapter]: res.url
          }
        });
      } else {
        onChange({
          ...agentIcons,
          bySlug: {
            ...agentIcons.bySlug,
            [target.slug]: res.url
          }
        });
      }
    } catch (err) {
      setUploadError(
        t("settings:appearance.uploadError", {
          error: err instanceof Error ? err.message : String(err)
        })
      );
    } finally {
      setUploadingKey(null);
    }
  };

  const handleAddSlugOverride = () => {
    const slug = newSlug.trim().toLowerCase();
    const url = newSlugUrl.trim();
    if (!slug || !url) return;
    onChange({
      ...agentIcons,
      bySlug: {
        ...agentIcons.bySlug,
        [slug]: url
      }
    });
    setNewSlug("");
    setNewSlugUrl("");
  };

  const slugEntries = Object.entries(agentIcons.bySlug);

  return (
    <div className="space-y-4">
      <p className="text-xs" style={{ color: "var(--ga-text-secondary)" }}>
        {t("settings:appearance.agentIconsHint")}
      </p>

      {uploadError && (
        <p className="text-xs font-medium" style={{ color: "var(--ga-error-box-text)" }}>
          {uploadError}
        </p>
      )}

      {/* Size & Corner Radius Sliders */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="space-y-1 text-xs">
          <span style={{ color: "var(--ga-text-secondary)" }}>
            {t("settings:appearance.agentIconSizePx", { value: agentIcons.sizePx })}
          </span>
          <input
            type="range"
            aria-label={t("settings:appearance.agentIconSizeLabel")}
            min={32}
            max={56}
            step={2}
            value={agentIcons.sizePx}
            onChange={(e) =>
              onChange({ ...agentIcons, sizePx: Number(e.target.value) })
            }
            className="w-full"
          />
        </label>

        <label className="space-y-1 text-xs">
          <span style={{ color: "var(--ga-text-secondary)" }}>
            {t("settings:appearance.agentIconRadiusPx", { value: agentIcons.radiusPx })}
          </span>
          <input
            type="range"
            aria-label={t("settings:appearance.agentIconRadiusLabel")}
            min={0}
            max={28}
            step={2}
            value={agentIcons.radiusPx}
            onChange={(e) =>
              onChange({ ...agentIcons, radiusPx: Number(e.target.value) })
            }
            className="w-full"
          />
        </label>
      </div>

      {/* Per-Adapter Icon Rows */}
      <div className="space-y-2.5">
        <h4 className="text-xs font-medium" style={{ color: "var(--ga-text-muted)" }}>
          {t("settings:appearance.agentIconsByAdapter")}
        </h4>
        <div className="space-y-2">
          {ADAPTER_LIST.map((adapter) => {
            const currentSrc = agentIcons.byAdapter[adapter];
            const key = `adapter:${adapter}`;
            return (
              <div
                key={adapter}
                className="flex flex-wrap items-center gap-3 rounded-lg border p-2.5"
                style={{ borderColor: "var(--ga-card-border)" }}
              >
                <div
                  className="flex shrink-0 items-center justify-center overflow-hidden border"
                  style={{
                    width: `${agentIcons.sizePx}px`,
                    height: `${agentIcons.sizePx}px`,
                    borderRadius: `${Math.min(agentIcons.radiusPx, Math.round(agentIcons.sizePx / 2))}px`,
                    borderColor: "var(--ga-card-border)",
                    backgroundColor: "var(--ga-input-bg)"
                  }}
                >
                  {currentSrc && (
                    <img
                      src={currentSrc}
                      alt={t(`adapters:names.${adapter}`)}
                      className="h-full w-full object-cover"
                    />
                  )}
                </div>

                <div className="min-w-[120px] text-xs font-medium">
                  {t(`adapters:names.${adapter}`)}
                </div>

                <input
                  type="text"
                  aria-label={t(`adapters:names.${adapter}`)}
                  value={currentSrc}
                  onChange={(e) =>
                    onChange({
                      ...agentIcons,
                      byAdapter: { ...agentIcons.byAdapter, [adapter]: e.target.value }
                    })
                  }
                  className="ga-input ga-font-mono min-w-[180px] flex-1 rounded-lg px-2.5 py-1.5 text-xs"
                />

                <input
                  ref={(el) => {
                    fileInputs.current[key] = el;
                  }}
                  type="file"
                  accept=".png,.jpg,.jpeg,.webp,.svg,.ico"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleUpload(file, { kind: "adapter", adapter });
                    e.target.value = "";
                  }}
                />

                <button
                  type="button"
                  disabled={uploadingKey === key}
                  onClick={() => fileInputs.current[key]?.click()}
                  className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium disabled:opacity-50"
                  style={{ borderColor: "var(--ga-card-border)", color: "var(--ga-text-primary)" }}
                >
                  <Upload className="h-3.5 w-3.5" />
                  {t("settings:appearance.uploadIcon")}
                </button>

                <button
                  type="button"
                  title={t("settings:appearance.resetIcon")}
                  onClick={() =>
                    onChange({
                      ...agentIcons,
                      byAdapter: {
                        ...agentIcons.byAdapter,
                        [adapter]: DEFAULT_AGENT_ICONS.byAdapter[adapter]
                      }
                    })
                  }
                  className="rounded-lg border p-1.5"
                  style={{ borderColor: "var(--ga-card-border)", color: "var(--ga-text-secondary)" }}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Per-Slug Overrides */}
      <div className="space-y-2.5 border-t pt-3" style={{ borderColor: "var(--ga-card-border)" }}>
        <h4 className="text-xs font-medium" style={{ color: "var(--ga-text-muted)" }}>
          {t("settings:appearance.agentIconsBySlug")}
        </h4>

        {slugEntries.map(([slug, src]) => (
          <div
            key={slug}
            className="flex flex-wrap items-center gap-2 rounded-lg border p-2 text-xs"
            style={{ borderColor: "var(--ga-card-border)" }}
          >
            <img
              src={src}
              alt={slug}
              className="h-8 w-8 shrink-0 rounded-md border object-cover"
              style={{ borderColor: "var(--ga-card-border)" }}
            />
            <code className="ga-font-mono font-semibold">{slug}</code>
            <input
              type="text"
              value={src}
              onChange={(e) =>
                onChange({
                  ...agentIcons,
                  bySlug: { ...agentIcons.bySlug, [slug]: e.target.value }
                })
              }
              className="ga-input ga-font-mono min-w-[160px] flex-1 rounded-lg px-2 py-1 text-xs"
            />
            <button
              type="button"
              onClick={() => {
                const next = { ...agentIcons.bySlug };
                delete next[slug];
                onChange({ ...agentIcons, bySlug: next });
              }}
              className="rounded-lg border p-1.5"
              style={{ borderColor: "var(--ga-error-box-border)", color: "var(--ga-error-box-text)" }}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={newSlug}
            onChange={(e) => setNewSlug(e.target.value)}
            placeholder={t("settings:appearance.slugPlaceholder")}
            className="ga-input ga-font-mono w-44 rounded-lg px-2.5 py-1.5 text-xs"
          />
          <input
            type="text"
            value={newSlugUrl}
            onChange={(e) => setNewSlugUrl(e.target.value)}
            placeholder={t("settings:appearance.iconUrlPlaceholder")}
            className="ga-input ga-font-mono min-w-[200px] flex-1 rounded-lg px-2.5 py-1.5 text-xs"
          />
          <button
            type="button"
            onClick={handleAddSlugOverride}
            className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-medium"
            style={{ borderColor: "var(--ga-card-border)", color: "var(--ga-text-primary)" }}
          >
            <Plus className="h-3.5 w-3.5" />
            {t("settings:appearance.addSlugIcon")}
          </button>
        </div>
      </div>
    </div>
  );
}
