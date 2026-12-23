import { useEffect, useState, type FormEvent } from "react";
import { Save } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { AppSettings } from "@game-dashboard/shared";
import { api } from "../../api/client";
import { setAppLocale } from "../../locales";

export function GeneralTab() {
  const { t } = useTranslation("settings");
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: ["app-settings"],
    queryFn: api.getSettings
  });

  const [draft, setDraft] = useState<AppSettings>({
    locale: "en",
    historyDays: 7,
    retentionScreenshotDays: 30,
    retentionRawEventDays: 60
  });
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    if (data?.settings) setDraft(data.settings);
  }, [data]);

  const saveMutation = useMutation({
    mutationFn: (next: AppSettings) => api.patchSettings(next),
    onSuccess: (res) => {
      setDraft(res.settings);
      setAppLocale(res.settings.locale);
      setSavedNotice(t("general.savedNotice"));
      void queryClient.invalidateQueries({ queryKey: ["app-settings"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    }
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setSavedNotice(null);
    saveMutation.mutate(draft);
  };

  return (
    <form onSubmit={handleSubmit} className="ga-card max-w-2xl space-y-5 p-5">
      <h3 className="text-sm font-semibold">{t("general.title")}</h3>

      {savedNotice && (
        <p className="text-xs font-medium" style={{ color: "var(--ga-status-success)" }}>
          {savedNotice}
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="space-y-1 text-xs">
          <span style={{ color: "var(--ga-text-secondary)" }}>{t("general.locale")}</span>
          <select
            value={draft.locale}
            onChange={(e) => setDraft({ ...draft, locale: e.target.value as "en" | "zh-CN" })}
            className="ga-input w-full rounded-lg px-3 py-2 text-sm"
          >
            <option value="en">English (en)</option>
            <option value="zh-CN">简体中文 (zh-CN)</option>
          </select>
        </label>

        <label className="space-y-1 text-xs">
          <span style={{ color: "var(--ga-text-secondary)" }}>{t("general.historyDays")}</span>
          <select
            value={draft.historyDays}
            onChange={(e) => setDraft({ ...draft, historyDays: Number(e.target.value) })}
            className="ga-input w-full rounded-lg px-3 py-2 text-sm"
          >
            {[7, 14, 30].map((days) => (
              <option key={days} value={days}>
                {t("general.historyDaysOption", { count: days })}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1 text-xs">
          <span style={{ color: "var(--ga-text-secondary)" }}>
            {t("general.retentionScreenshotDays")}
          </span>
          <input
            type="number"
            min={1}
            max={365}
            value={draft.retentionScreenshotDays}
            onChange={(e) =>
              setDraft({
                ...draft,
                retentionScreenshotDays: Number.parseInt(e.target.value, 10) || 30
              })
            }
            className="ga-input w-full rounded-lg px-3 py-2 text-sm"
          />
        </label>

        <label className="space-y-1 text-xs">
          <span style={{ color: "var(--ga-text-secondary)" }}>
            {t("general.retentionRawEventDays")}
          </span>
          <input
            type="number"
            min={1}
            max={365}
            value={draft.retentionRawEventDays}
            onChange={(e) =>
              setDraft({
                ...draft,
                retentionRawEventDays: Number.parseInt(e.target.value, 10) || 60
              })
            }
            className="ga-input w-full rounded-lg px-3 py-2 text-sm"
          />
        </label>
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saveMutation.isPending}
          className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-50"
          style={{
            backgroundColor: "var(--ga-accent-primary)",
            color: "var(--ga-button-text)"
          }}
        >
          <Save className="h-3.5 w-3.5" />
          {t("general.save")}
        </button>
      </div>
    </form>
  );
}
