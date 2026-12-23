import { useState } from "react";
import { CheckCircle2, ChevronRight, CircleDashed, Loader2, Maximize2, XCircle, AlertTriangle } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { ExecutionRunDto, ExecutionTaskDto } from "@game-dashboard/shared";
import { api } from "../../api/client";
import { formatDuration, formatRunTimestamp } from "../../locales";
import { StatusPill } from "../cards/GameCard";

function TimelineIcon({ status }: { status: ExecutionTaskDto["status"] }) {
  if (status === "success") return <CheckCircle2 className="h-4 w-4" style={{ color: "var(--ga-status-success)" }} />;
  if (status === "failed") return <XCircle className="h-4 w-4" style={{ color: "var(--ga-status-failed)" }} />;
  if (status === "warning") return <AlertTriangle className="h-4 w-4" style={{ color: "var(--ga-status-partial)" }} />;
  if (status === "running") return <Loader2 className="h-4 w-4 animate-spin" style={{ color: "var(--ga-status-running)" }} />;
  return <CircleDashed className="h-4 w-4" style={{ color: "var(--ga-status-pending)" }} />;
}

export function RunTimelineTab({
  sourceId,
  initialRun,
  onViewScreenshot
}: {
  sourceId: string;
  initialRun: ExecutionRunDto | null;
  onViewScreenshot: (url: string) => void;
}) {
  const { t, i18n } = useTranslation(["dashboard", "common", "adapters"]);
  const locale = i18n.language;
  const [selectedRunId, setSelectedRunId] = useState<string | null>(initialRun?.id ?? null);

  const { data: runsData } = useQuery({
    queryKey: ["source-runs", sourceId],
    queryFn: () => api.getSourceRuns(sourceId, 30)
  });

  const runs = runsData?.runs ?? (initialRun ? [initialRun] : []);
  const selectedRun =
    runs.find((r) => r.id === selectedRunId) ?? initialRun ?? runs[0] ?? null;

  const resolveTaskLabel = (task: ExecutionTaskDto) => {
    if (task.taskKey) {
      const key = task.taskKey.replace(/^adapters\./, "");
      const translated = t(`adapters:${key}`);
      if (translated && translated !== key) return translated;
    }
    return task.taskName;
  };

  return (
    <div className="space-y-6">
      {selectedRun ? (
        <section
          className="rounded-xl border p-4"
          style={{
            borderColor: "var(--ga-card-border)",
            backgroundColor: "color-mix(in srgb, var(--ga-card-bg) 70%, transparent)"
          }}
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold">
              {t("dashboard:drawer.selectedRun", {
                id: `#${selectedRun.id.slice(0, 6)}`,
                time: formatRunTimestamp(selectedRun.finishedAt ?? selectedRun.startedAt, locale),
                duration: formatDuration(selectedRun.durationSec, locale)
              })}
            </p>
            <StatusPill status={selectedRun.status} />
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-5">
            <div className="space-y-3 lg:col-span-3">
              {selectedRun.tasks.length === 0 ? (
                <p className="text-xs" style={{ color: "var(--ga-text-muted)" }}>
                  {t("dashboard:card.noTasks")}
                </p>
              ) : (
                <ul className="space-y-3">
                  {selectedRun.tasks.map((task) => (
                    <li key={task.id} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="flex min-w-0 items-center gap-2.5">
                          <TimelineIcon status={task.status} />
                          <span className="truncate font-medium">{resolveTaskLabel(task)}</span>
                        </span>
                        <span
                          className="ga-font-mono shrink-0 text-[11px] font-semibold"
                          style={{
                            color:
                              task.status === "failed"
                                ? "var(--ga-status-failed)"
                                : task.status === "warning"
                                  ? "var(--ga-status-partial)"
                                  : "var(--ga-status-success)"
                          }}
                        >
                          {t(`common:status.${task.status}`)}
                        </span>
                      </div>
                      {task.errorMessage && (
                        <div
                          className="ga-font-mono ml-6 rounded-md border px-2.5 py-1.5 text-xs"
                          style={{
                            backgroundColor: "color-mix(in srgb, var(--ga-error-box-bg) 75%, transparent)",
                            borderColor: "var(--ga-error-box-border)",
                            color: "var(--ga-error-box-text)"
                          }}
                        >
                          {task.errorMessage}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}

              {selectedRun.errorMessage && selectedRun.tasks.every((tk) => !tk.errorMessage) && (
                <div
                  className="ga-font-mono rounded-md border px-3 py-2 text-xs"
                  style={{
                    backgroundColor: "color-mix(in srgb, var(--ga-error-box-bg) 75%, transparent)",
                    borderColor: "var(--ga-error-box-border)",
                    color: "var(--ga-error-box-text)"
                  }}
                >
                  {selectedRun.errorMessage}
                </div>
              )}
            </div>

            <div className="space-y-2 lg:col-span-2">
              <p className="text-xs font-medium" style={{ color: "var(--ga-text-secondary)" }}>
                {t("dashboard:drawer.capturedScreenshot")}
              </p>
              {selectedRun.screenshotUrl ? (
                <button
                  type="button"
                  onClick={() => onViewScreenshot(selectedRun.screenshotUrl!)}
                  className="group relative block w-full overflow-hidden rounded-lg border"
                  style={{ borderColor: "var(--ga-card-border)" }}
                >
                  <img
                    src={selectedRun.screenshotUrl}
                    alt={t("dashboard:drawer.capturedScreenshot")}
                    className="h-40 w-full object-cover transition-transform group-hover:scale-105"
                  />
                  <span
                    className="absolute right-2 top-2 rounded-md p-1.5"
                    style={{
                      backgroundColor: "rgba(0,0,0,0.6)",
                      color: "#fff"
                    }}
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                  </span>
                </button>
              ) : (
                <div
                  className="flex h-36 items-center justify-center rounded-lg border border-dashed text-xs"
                  style={{
                    borderColor: "var(--ga-card-border)",
                    color: "var(--ga-text-muted)"
                  }}
                >
                  {t("dashboard:drawer.noScreenshot")}
                </div>
              )}
            </div>
          </div>
        </section>
      ) : (
        <p className="text-sm" style={{ color: "var(--ga-text-muted)" }}>
          {t("dashboard:card.noRuns")}
        </p>
      )}

      <section className="space-y-3">
        <div>
          <h3 className="text-sm font-semibold">{t("dashboard:drawer.pastExecutions")}</h3>
          <p className="text-xs" style={{ color: "var(--ga-text-muted)" }}>
            {t("dashboard:drawer.previousRunsCount", { count: runs.length })}
          </p>
        </div>

        {runs.length === 0 ? (
          <p className="text-xs" style={{ color: "var(--ga-text-muted)" }}>
            {t("dashboard:drawer.noPastRuns")}
          </p>
        ) : (
          <div className="divide-y rounded-xl border" style={{ borderColor: "var(--ga-card-border)" }}>
            {runs.map((run) => {
              const passed = run.tasks.filter((tk) => tk.status === "success").length;
              const active = selectedRun?.id === run.id;
              return (
                <button
                  key={run.id}
                  type="button"
                  onClick={() => setSelectedRunId(run.id)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-xs transition-colors"
                  style={{
                    backgroundColor: active
                      ? "color-mix(in srgb, var(--ga-accent-primary) 10%, transparent)"
                      : "transparent"
                  }}
                >
                  <span className="w-28 shrink-0 font-medium" style={{ color: "var(--ga-text-primary)" }}>
                    {run.gameDay}
                  </span>
                  <StatusPill status={run.status} />
                  <span className="ga-font-mono" style={{ color: "var(--ga-text-secondary)" }}>
                    {t("dashboard:drawer.tasksColumn", { passed, total: run.tasks.length })}
                  </span>
                  <span className="ga-font-mono" style={{ color: "var(--ga-text-muted)" }}>
                    {formatDuration(run.durationSec, locale)}
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0" style={{ color: "var(--ga-text-muted)" }} />
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
