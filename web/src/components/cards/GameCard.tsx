import { Gamepad2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { DashboardCardDto, RunStatus } from "@game-dashboard/shared";
import { formatDuration, formatRunTimestamp } from "../../locales";
import { ErrorCallout } from "./ErrorCallout";
import { HistoryStrip } from "./HistoryStrip";
import { TaskChecklist } from "./TaskChecklist";

export function StatusPill({ status }: { status: RunStatus }) {
  const { t } = useTranslation("common");

  const colorVar =
    status === "success"
      ? "var(--ga-status-success)"
      : status === "partial"
        ? "var(--ga-status-partial)"
        : status === "failed"
          ? "var(--ga-status-failed)"
          : status === "running"
            ? "var(--ga-status-running)"
            : "var(--ga-status-pending)";

  return (
    <span
      className="inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide"
      style={{
        color: colorVar,
        borderColor: `color-mix(in srgb, ${colorVar} 35%, transparent)`,
        backgroundColor: `color-mix(in srgb, ${colorVar} 12%, transparent)`
      }}
    >
      {status === "running" && (
        <span className="ga-live-dot h-1.5 w-1.5 rounded-full" style={{ backgroundColor: colorVar }} />
      )}
      {t(`status.${status}`)}
    </span>
  );
}

export function GameCard({
  card,
  onOpenDrawer,
  onViewScreenshot
}: {
  card: DashboardCardDto;
  onOpenDrawer: (card: DashboardCardDto) => void;
  onViewScreenshot: (url: string) => void;
}) {
  const { t, i18n } = useTranslation(["dashboard", "adapters"]);
  const { source, latestRun, displayStatus, history } = card;
  const locale = i18n.language;
  const adapterName = t(`adapters:names.${source.adapterType}`);
  const subtitle = source.accountLabel ? `${adapterName} · ${source.accountLabel}` : adapterName;

  const hasError = Boolean(latestRun?.errorMessage);

  return (
    <article className="ga-card flex flex-col justify-between gap-5 p-5 transition-transform duration-150 hover:-translate-y-0.5">
      <div className="space-y-5">
        {/* Zone 1: Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border"
              style={{
                borderColor: `color-mix(in srgb, ${source.accentColor} 40%, transparent)`,
                backgroundColor: `color-mix(in srgb, ${source.accentColor} 14%, transparent)`,
                color: source.accentColor
              }}
            >
              {source.iconUrl ? (
                <img src={source.iconUrl} alt={source.gameTitle} className="h-6 w-6 rounded object-cover" />
              ) : (
                <Gamepad2 className="h-5 w-5" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="ga-font-display truncate text-base font-semibold leading-tight">
                {source.gameTitle}
              </h2>
              <p className="truncate text-xs" style={{ color: "var(--ga-text-secondary)" }}>
                {subtitle}
              </p>
              <p className="mt-0.5 text-[11px]" style={{ color: "var(--ga-text-muted)" }}>
                {latestRun
                  ? `${formatRunTimestamp(latestRun.finishedAt ?? latestRun.startedAt, locale)} · ${formatDuration(latestRun.durationSec, locale)}`
                  : t("dashboard:card.noRuns")}
              </p>
            </div>
          </div>

          <StatusPill status={displayStatus} />
        </div>

        {/* Zone 2: Multi-task checklist */}
        {latestRun && (
          <TaskChecklist tasks={latestRun.tasks} metrics={latestRun.metrics} />
        )}

        {/* Zone 3: Conditional Error Callout */}
        {hasError && latestRun?.errorMessage && (
          <ErrorCallout
            message={latestRun.errorMessage}
            screenshotUrl={latestRun.screenshotUrl}
            onViewScreenshot={onViewScreenshot}
          />
        )}
      </div>

      {/* Zone 4: Past History Strip */}
      <HistoryStrip history={history} onOpenHistory={() => onOpenDrawer(card)} />
    </article>
  );
}
