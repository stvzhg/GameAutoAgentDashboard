import { Bot, Plus, Settings } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { DashboardResponse } from "@game-dashboard/shared";
import { KpiStrip } from "./KpiStrip";
import { LanguageToggle } from "./LanguageToggle";

export type CardFilter = "all" | "errors" | "running" | "pending";

interface TopNavBarProps {
  connected: boolean;
  kpis?: DashboardResponse["kpis"];
  filter: CardFilter;
  onFilterChange: (filter: CardFilter) => void;
  onAddAgent: () => void;
  onOpenSettings: () => void;
  settingsActive: boolean;
}

const FILTER_OPTIONS: CardFilter[] = ["all", "errors", "running", "pending"];

export function TopNavBar({
  connected,
  kpis,
  filter,
  onFilterChange,
  onAddAgent,
  onOpenSettings,
  settingsActive
}: TopNavBarProps) {
  const { t } = useTranslation(["common", "dashboard"]);

  return (
    <header className="ga-header sticky top-0 z-30 w-full">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <div
            className="flex h-8 w-8 items-center justify-center rounded-lg"
            style={{
              backgroundColor: "color-mix(in srgb, var(--ga-accent-primary) 16%, transparent)",
              color: "var(--ga-accent-primary)"
            }}
          >
            <Bot className="h-5 w-5" />
          </div>
          <h1 className="ga-font-display text-base font-semibold tracking-tight sm:text-lg">
            {t("common:appTitle")}
          </h1>
          <span
            className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium"
            style={{
              borderColor: connected
                ? "color-mix(in srgb, var(--ga-status-success) 35%, transparent)"
                : "color-mix(in srgb, var(--ga-status-partial) 35%, transparent)",
              backgroundColor: connected
                ? "color-mix(in srgb, var(--ga-status-success) 10%, transparent)"
                : "color-mix(in srgb, var(--ga-status-partial) 10%, transparent)",
              color: connected ? "var(--ga-status-success)" : "var(--ga-status-partial)"
            }}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${connected ? "ga-live-dot" : ""}`}
              style={{
                backgroundColor: connected ? "var(--ga-status-success)" : "var(--ga-status-partial)"
              }}
            />
            {connected ? t("common:liveSse") : t("common:reconnecting")}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {kpis && <KpiStrip kpis={kpis} />}

          <div
            className="inline-flex items-center rounded-lg border p-0.5 text-xs font-medium"
            style={{
              borderColor: "var(--ga-card-border)",
              backgroundColor: "var(--ga-input-bg)"
            }}
          >
            {FILTER_OPTIONS.map((opt) => {
              const active = filter === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => onFilterChange(opt)}
                  className="rounded-md px-2.5 py-1 transition-colors"
                  style={
                    active
                      ? { backgroundColor: "var(--ga-text-primary)", color: "var(--ga-page-bg)" }
                      : { color: "var(--ga-text-secondary)" }
                  }
                >
                  {t(`dashboard:filters.${opt}`)}
                </button>
              );
            })}
          </div>

          <LanguageToggle />

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label={t("common:settings")}
            className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors"
            style={
              settingsActive
                ? {
                    borderColor: "var(--ga-accent-primary)",
                    backgroundColor: "color-mix(in srgb, var(--ga-accent-primary) 14%, transparent)",
                    color: "var(--ga-text-primary)"
                  }
                : {
                    borderColor: "var(--ga-card-border)",
                    color: "var(--ga-text-secondary)"
                  }
            }
          >
            <Settings className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{t("common:settings")}</span>
          </button>

          <button
            type="button"
            onClick={onAddAgent}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-opacity hover:opacity-90"
            style={{
              backgroundColor: "var(--ga-accent-primary)",
              color: "var(--ga-button-text)"
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            {t("common:addAgent")}
          </button>
        </div>
      </div>
    </header>
  );
}
