import { useState } from "react";
import { AlertTriangle, CheckCircle2, CircleDashed, Loader2, XCircle } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ExecutionTaskDto } from "@game-dashboard/shared";

function resolveTaskLabel(task: ExecutionTaskDto, tAdapters: (key: string) => string): string {
  if (task.taskKey) {
    const key = task.taskKey.replace(/^adapters\./, "");
    const translated = tAdapters(key);
    if (translated && translated !== key) return translated;
  }
  return task.taskName;
}

function TaskIcon({ status }: { status: ExecutionTaskDto["status"] }) {
  if (status === "success") {
    return <CheckCircle2 className="h-4 w-4 shrink-0" style={{ color: "var(--ga-status-success)" }} />;
  }
  if (status === "failed") {
    return <XCircle className="h-4 w-4 shrink-0" style={{ color: "var(--ga-status-failed)" }} />;
  }
  if (status === "warning") {
    return <AlertTriangle className="h-4 w-4 shrink-0" style={{ color: "var(--ga-status-partial)" }} />;
  }
  if (status === "running") {
    return <Loader2 className="h-4 w-4 shrink-0 animate-spin" style={{ color: "var(--ga-status-running)" }} />;
  }
  return <CircleDashed className="h-4 w-4 shrink-0" style={{ color: "var(--ga-status-pending)" }} />;
}

export function TaskChecklist({
  tasks,
  metrics
}: {
  tasks: ExecutionTaskDto[];
  metrics: Record<string, string | number>;
}) {
  const { t } = useTranslation("dashboard");
  const { t: tAdapters } = useTranslation("adapters");
  const [expanded, setExpanded] = useState(false);

  const passed = tasks.filter((item) => item.status === "success").length;
  const failed = tasks.filter((item) => item.status === "failed").length;
  const warning = tasks.filter((item) => item.status === "warning").length;
  const total = tasks.length;

  const passedPct = total > 0 ? (passed / total) * 100 : 0;
  const warningPct = total > 0 ? (warning / total) * 100 : 0;
  const failedPct = total > 0 ? (failed / total) * 100 : 0;

  // Keep failed tasks visible when collapsed
  const ordered = [...tasks].sort((a, b) => {
    const prio = (s: ExecutionTaskDto["status"]) => (s === "failed" ? 0 : s === "warning" ? 1 : 2);
    return prio(a.status) - prio(b.status) || a.orderIndex - b.orderIndex;
  });
  const limit = 6;
  const visible = expanded ? tasks : ordered.slice(0, limit);
  const metricEntries = Object.entries(metrics);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs">
        <span style={{ color: "var(--ga-text-secondary)" }}>
          {t("card.latestExecution", { passed, total })}
        </span>
        {metricEntries.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {metricEntries.map(([key, val]) => {
              const labelKey =
                key === "battery" || key === "resin" || key === "energy"
                  ? t(`card.${key}`)
                  : key;
              return (
                <span
                  key={key}
                  className="ga-font-mono rounded px-1.5 py-0.5 text-[11px]"
                  style={{
                    backgroundColor: "var(--ga-input-bg)",
                    color: "var(--ga-text-secondary)"
                  }}
                >
                  {labelKey}: {String(val)}
                </span>
              );
            })}
          </div>
        )}
      </div>

      <div
        className="flex h-1.5 w-full overflow-hidden rounded-full"
        style={{ backgroundColor: "var(--ga-input-bg)" }}
      >
        {passedPct > 0 && (
          <div
            className="h-full transition-all"
            style={{ width: `${passedPct}%`, backgroundColor: "var(--ga-status-success)" }}
          />
        )}
        {warningPct > 0 && (
          <div
            className="h-full transition-all"
            style={{ width: `${warningPct}%`, backgroundColor: "var(--ga-status-partial)" }}
          />
        )}
        {failedPct > 0 && (
          <div
            className="h-full transition-all"
            style={{ width: `${failedPct}%`, backgroundColor: "var(--ga-status-failed)" }}
          />
        )}
      </div>

      {total === 0 ? (
        <p className="text-xs" style={{ color: "var(--ga-text-muted)" }}>
          {t("card.noTasks")}
        </p>
      ) : (
        <ul className="space-y-2">
          {visible.map((task) => {
            const isFailed = task.status === "failed";
            return (
              <li key={task.id} className="flex items-center justify-between gap-2 text-sm">
                <span className="flex min-w-0 items-center gap-2.5">
                  <TaskIcon status={task.status} />
                  <span
                    className="truncate"
                    style={{
                      color: isFailed ? "var(--ga-status-failed)" : "var(--ga-text-primary)"
                    }}
                  >
                    {resolveTaskLabel(task, tAdapters)}
                  </span>
                </span>
                {task.detail && (
                  <span
                    className="hidden shrink-0 truncate text-xs sm:inline"
                    style={{ color: "var(--ga-text-muted)" }}
                  >
                    {task.detail}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {tasks.length > limit && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="text-xs font-medium hover:underline"
          style={{ color: "var(--ga-accent-primary)" }}
        >
          {expanded ? t("card.showLessTasks") : t("card.showAllTasks", { count: tasks.length })}
        </button>
      )}
    </div>
  );
}
