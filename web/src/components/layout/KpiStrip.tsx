import { Clock } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { DashboardResponse } from "@game-dashboard/shared";
import { formatRelativeTime } from "../../locales";

export function KpiStrip({ kpis }: { kpis: DashboardResponse["kpis"] }) {
  const { t, i18n } = useTranslation("dashboard");
  const locale = i18n.language;

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span
        className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-medium"
        style={{
          borderColor: "color-mix(in srgb, var(--ga-status-success) 30%, transparent)",
          backgroundColor: "color-mix(in srgb, var(--ga-status-success) 10%, transparent)",
          color: "var(--ga-status-success)"
        }}
      >
        <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: "var(--ga-status-success)" }} />
        {t("kpis.passedToday", { passed: kpis.passedToday, total: kpis.totalSources })}
      </span>

      {kpis.needsAttention > 0 && (
        <span
          className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-medium"
          style={{
            borderColor: "color-mix(in srgb, var(--ga-status-failed) 35%, transparent)",
            backgroundColor: "color-mix(in srgb, var(--ga-status-failed) 12%, transparent)",
            color: "var(--ga-status-failed)"
          }}
        >
          <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: "var(--ga-status-failed)" }} />
          {t("kpis.needsAttention", { count: kpis.needsAttention })}
        </span>
      )}

      {kpis.running > 0 && (
        <span
          className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-medium"
          style={{
            borderColor: "color-mix(in srgb, var(--ga-status-running) 35%, transparent)",
            backgroundColor: "color-mix(in srgb, var(--ga-status-running) 12%, transparent)",
            color: "var(--ga-status-running)"
          }}
        >
          <span className="ga-live-dot h-1.5 w-1.5 rounded-full" style={{ backgroundColor: "var(--ga-status-running)" }} />
          {t("kpis.running", { count: kpis.running })}
        </span>
      )}

      <span
        className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1"
        style={{
          borderColor: "var(--ga-card-border)",
          color: "var(--ga-text-secondary)"
        }}
      >
        <Clock className="h-3 w-3" />
        {t("kpis.lastSync", { time: formatRelativeTime(kpis.lastSyncAt, locale) })}
      </span>
    </div>
  );
}
