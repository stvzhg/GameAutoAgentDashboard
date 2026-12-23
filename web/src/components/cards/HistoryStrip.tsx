import { ArrowRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { HistoryDayDto, RunStatus } from "@game-dashboard/shared";
import { formatWeekdayShort } from "../../locales";

function statusColor(status: RunStatus): string {
  switch (status) {
    case "success":
      return "var(--ga-status-success)";
    case "partial":
      return "var(--ga-status-partial)";
    case "failed":
      return "var(--ga-status-failed)";
    case "running":
      return "var(--ga-status-running)";
    default:
      return "color-mix(in srgb, var(--ga-status-pending) 55%, transparent)";
  }
}

export function HistoryStrip({
  history,
  onOpenHistory
}: {
  history: HistoryDayDto[];
  onOpenHistory: () => void;
}) {
  const { t, i18n } = useTranslation(["dashboard", "common"]);
  const locale = i18n.language;

  return (
    <div
      className="flex items-end justify-between gap-3 border-t pt-4"
      style={{ borderColor: "var(--ga-card-border)" }}
    >
      <div className="space-y-1.5">
        <span className="block text-[11px] font-medium" style={{ color: "var(--ga-text-muted)" }}>
          {t("dashboard:card.pastDays", { count: history.length })}
        </span>
        <div className="flex items-center gap-1.5">
          {history.map((day) => {
            const label = formatWeekdayShort(day.gameDay, locale);
            const tooltip =
              day.runId === null
                ? t("dashboard:card.pendingDayTooltip", { day: day.gameDay })
                : t("dashboard:card.dayTooltip", {
                    day: day.gameDay,
                    status: t(`common:status.${day.status}`),
                    passed: day.passedTasks,
                    total: day.totalTasks
                  });
            return (
              <div
                key={day.gameDay}
                title={tooltip}
                data-testid="history-day-square"
                className="flex flex-col items-center gap-1"
              >
                <span
                  className="block h-3.5 w-3.5 rounded-[4px]"
                  style={{ backgroundColor: statusColor(day.status) }}
                />
                <span className="text-[10px]" style={{ color: "var(--ga-text-muted)" }}>
                  {label.slice(0, 3)}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <button
        type="button"
        onClick={onOpenHistory}
        className="inline-flex shrink-0 items-center gap-1 text-xs font-medium transition-opacity hover:opacity-80"
        style={{ color: "var(--ga-text-secondary)" }}
      >
        {t("dashboard:card.historyAndLogs")}
        <ArrowRight className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
