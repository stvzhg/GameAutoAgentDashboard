import { useEffect, useState, type FormEvent } from "react";
import { Download, RefreshCw, Save } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { LogLevel, LogRotationFrequency, LoggingConfig } from "@game-dashboard/shared";
import { api } from "../../api/client";
import { formatRunTimestamp } from "../../locales";

const COMPONENTS = [
  "webhook",
  "adapter",
  "aggregator",
  "screenshot",
  "theme",
  "sse",
  "watchdog",
  "http",
  "logs"
];

function levelColor(level: string): string {
  const lower = level.toLowerCase();
  if (lower === "error" || lower === "fatal") return "var(--ga-status-failed)";
  if (lower === "warn") return "var(--ga-status-partial)";
  if (lower === "debug" || lower === "trace") return "var(--ga-status-running)";
  return "var(--ga-status-success)";
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function LogsTab({
  onInspectSource
}: {
  onInspectSource?: (sourceSlug: string) => void;
}) {
  const { t, i18n } = useTranslation("settings");
  const queryClient = useQueryClient();

  const { data: cfgData } = useQuery({
    queryKey: ["logging-config"],
    queryFn: api.getLoggingConfig
  });

  const [draft, setDraft] = useState<LoggingConfig>({
    level: "info",
    retentionDays: 30,
    rotationFrequency: "daily",
    maxFileSizeMb: 20,
    compressRotated: true
  });
  const [retentionText, setRetentionText] = useState("30");
  const [maxSizeText, setMaxSizeText] = useState("20");
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    if (cfgData?.logging) {
      setDraft(cfgData.logging);
      setRetentionText(String(cfgData.logging.retentionDays));
      setMaxSizeText(String(cfgData.logging.maxFileSizeMb));
    }
  }, [cfgData]);

  const [selectedFile, setSelectedFile] = useState<string>("");
  const [levelFilter, setLevelFilter] = useState<string>("");
  const [componentFilter, setComponentFilter] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const { data: filesData } = useQuery({
    queryKey: ["log-files"],
    queryFn: api.getLogFiles
  });

  const files = filesData?.files ?? [];
  const activeFile = selectedFile || files.find((f) => f.active)?.filename || files[0]?.filename || "";

  const { data: tailData, refetch: refetchTail, isFetching } = useQuery({
    queryKey: ["log-tail", activeFile, levelFilter, componentFilter, searchQuery],
    queryFn: () =>
      api.tailLogs({
        file: activeFile || undefined,
        level: levelFilter || undefined,
        component: componentFilter || undefined,
        q: searchQuery || undefined,
        limit: 200
      })
  });

  const saveMutation = useMutation({
    mutationFn: (next: LoggingConfig) => api.patchLoggingConfig(next),
    onSuccess: (res) => {
      setDraft(res.logging);
      setSavedNotice(t("logs.savedNotice"));
      void queryClient.invalidateQueries({ queryKey: ["logging-config"] });
    }
  });

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    setSavedNotice(null);
    const retentionDays = Math.min(Math.max(Number.parseInt(retentionText, 10) || 30, 1), 365);
    const maxFileSizeMb = Math.min(Math.max(Number.parseInt(maxSizeText, 10) || 20, 5), 200);
    setRetentionText(String(retentionDays));
    setMaxSizeText(String(maxFileSizeMb));
    saveMutation.mutate({ ...draft, retentionDays, maxFileSizeMb });
  };

  const entries = tailData?.entries ?? [];

  return (
    <div className="space-y-6">
      <form onSubmit={handleSave} className="ga-card space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">{t("logs.configTitle")}</h3>
          <button
            type="submit"
            disabled={saveMutation.isPending}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
            style={{
              backgroundColor: "var(--ga-accent-primary)",
              color: "var(--ga-button-text)"
            }}
          >
            <Save className="h-3.5 w-3.5" />
            {t("logs.saveConfig")}
          </button>
        </div>

        {savedNotice && (
          <p className="text-xs font-medium" style={{ color: "var(--ga-status-success)" }}>
            {savedNotice}
          </p>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="space-y-1 text-xs">
            <span style={{ color: "var(--ga-text-secondary)" }}>{t("logs.level")}</span>
            <select
              aria-label={t("logs.level")}
              value={draft.level}
              onChange={(e) => setDraft({ ...draft, level: e.target.value as LogLevel })}
              className="ga-input w-full rounded-lg px-3 py-2 text-xs"
            >
              {(["debug", "info", "warn", "error"] as const).map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl.toUpperCase()}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span style={{ color: "var(--ga-text-secondary)" }}>{t("logs.retentionDays")}</span>
            <input
              type="number"
              aria-label={t("logs.retentionDays")}
              min={1}
              max={365}
              value={retentionText}
              onChange={(e) => setRetentionText(e.target.value)}
              className="ga-input w-full rounded-lg px-3 py-2 text-xs"
            />
          </label>

          <label className="space-y-1 text-xs">
            <span style={{ color: "var(--ga-text-secondary)" }}>{t("logs.rotationFrequency")}</span>
            <select
              aria-label={t("logs.rotationFrequency")}
              value={draft.rotationFrequency}
              onChange={(e) =>
                setDraft({ ...draft, rotationFrequency: e.target.value as LogRotationFrequency })
              }
              className="ga-input w-full rounded-lg px-3 py-2 text-xs"
            >
              <option value="daily">{t("logs.frequencies.daily")}</option>
              <option value="hourly">{t("logs.frequencies.hourly")}</option>
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span style={{ color: "var(--ga-text-secondary)" }}>{t("logs.maxFileSizeMb")}</span>
            <input
              type="number"
              aria-label={t("logs.maxFileSizeMb")}
              min={5}
              max={200}
              value={maxSizeText}
              onChange={(e) => setMaxSizeText(e.target.value)}
              className="ga-input w-full rounded-lg px-3 py-2 text-xs"
            />
          </label>
        </div>

        <label className="inline-flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={draft.compressRotated}
            onChange={(e) => setDraft({ ...draft, compressRotated: e.target.checked })}
          />
          <span style={{ color: "var(--ga-text-secondary)" }}>{t("logs.compressRotated")}</span>
        </label>
      </form>

      <section className="ga-card space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">{t("logs.viewerTitle")}</h3>
          <div className="flex items-center gap-2">
            {activeFile && (
              <a
                href={`/api/v1/logs/download/${encodeURIComponent(activeFile)}`}
                className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium"
                style={{ borderColor: "var(--ga-card-border)", color: "var(--ga-text-primary)" }}
              >
                <Download className="h-3.5 w-3.5" />
                {t("logs.download")}
              </a>
            )}
            <button
              type="button"
              onClick={() => void refetchTail()}
              className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium"
              style={{ borderColor: "var(--ga-card-border)", color: "var(--ga-text-primary)" }}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
              {t("logs.refresh")}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <select
            aria-label={t("logs.fileLabel")}
            value={activeFile}
            onChange={(e) => setSelectedFile(e.target.value)}
            className="ga-input rounded-lg px-3 py-2 text-xs"
          >
            {files.map((f) => (
              <option key={f.filename} value={f.filename}>
                {f.filename} ({formatBytes(f.sizeBytes)}){f.active ? ` · ${t("logs.activeTag")}` : ""}
              </option>
            ))}
          </select>

          <select
            aria-label={t("logs.filterLevel")}
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value)}
            className="ga-input rounded-lg px-3 py-2 text-xs"
          >
            <option value="">{t("logs.allLevels")}</option>
            {(["debug", "info", "warn", "error"] as const).map((lvl) => (
              <option key={lvl} value={lvl}>
                {lvl.toUpperCase()}
              </option>
            ))}
          </select>

          <select
            aria-label={t("logs.filterComponent")}
            value={componentFilter}
            onChange={(e) => setComponentFilter(e.target.value)}
            className="ga-input rounded-lg px-3 py-2 text-xs"
          >
            <option value="">{t("logs.allComponents")}</option>
            {COMPONENTS.map((comp) => (
              <option key={comp} value={comp}>
                {comp}
              </option>
            ))}
          </select>

          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t("logs.searchPlaceholder")}
            className="ga-input rounded-lg px-3 py-2 text-xs"
          />
        </div>

        {entries.length === 0 ? (
          <p className="py-6 text-center text-xs" style={{ color: "var(--ga-text-muted)" }}>
            {t("logs.empty")}
          </p>
        ) : (
          <div
            className="ga-font-mono max-h-[460px] divide-y overflow-auto rounded-lg border text-[11px]"
            style={{
              borderColor: "var(--ga-card-border)",
              backgroundColor: "var(--ga-input-bg)"
            }}
          >
            {entries.map((entry, idx) => (
              <div key={`${entry.time}-${idx}`} className="flex flex-wrap items-baseline gap-2 px-3 py-2">
                <span style={{ color: "var(--ga-text-muted)" }}>
                  {formatRunTimestamp(entry.time, i18n.language)}
                </span>
                <span
                  className="rounded px-1.5 py-0.5 font-semibold uppercase"
                  style={{
                    color: levelColor(entry.level),
                    backgroundColor: `color-mix(in srgb, ${levelColor(entry.level)} 14%, transparent)`
                  }}
                >
                  {entry.level}
                </span>
                {entry.component && (
                  <span style={{ color: "var(--ga-accent-primary)" }}>[{entry.component}]</span>
                )}
                <span className="flex-1 break-all" style={{ color: "var(--ga-text-primary)" }}>
                  {entry.msg}
                </span>
                {entry.sourceSlug && onInspectSource && (
                  <button
                    type="button"
                    onClick={() => onInspectSource(entry.sourceSlug!)}
                    className="underline"
                    style={{ color: "var(--ga-status-running)" }}
                  >
                    {entry.sourceSlug} ({t("logs.openRaw")})
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
