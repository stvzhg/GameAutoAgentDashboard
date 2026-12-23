import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { DashboardCardDto } from "@game-dashboard/shared";
import { AgentIcon } from "../cards/AgentIcon";
import { StatusPill } from "../cards/GameCard";
import { RawPayloadsTab } from "./RawPayloadsTab";
import { RunTimelineTab } from "./RunTimelineTab";
import { WebhookSetupTab } from "./WebhookSetupTab";

export type DrawerTab = "history" | "setup" | "raw";

export function GameDetailDrawer({
  card,
  initialTab = "history",
  onClose,
  onViewScreenshot
}: {
  card: DashboardCardDto;
  initialTab?: DrawerTab;
  onClose: () => void;
  onViewScreenshot: (url: string) => void;
}) {
  const { t } = useTranslation(["dashboard", "adapters", "common"]);
  const [tab, setTab] = useState<DrawerTab>(initialTab);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, card.source.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const tabs: DrawerTab[] = ["history", "setup", "raw"];

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div
        className="absolute inset-0 bg-black/55 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-modal="true"
        className="ga-drawer ga-drawer-enter relative z-10 flex h-full w-full max-w-2xl flex-col shadow-2xl"
      >
        <div
          className="flex items-center justify-between gap-3 border-b px-6 py-4"
          style={{ borderColor: "var(--ga-card-border)" }}
        >
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <AgentIcon source={card.source} sizePx={32} radiusPx={8} />
            <h2 className="ga-font-display truncate text-lg font-semibold">
              {card.source.gameTitle}
            </h2>
            <span
              className="rounded-md border px-2 py-0.5 text-xs"
              style={{
                borderColor: "var(--ga-card-border)",
                color: "var(--ga-text-secondary)"
              }}
            >
              {t(`adapters:names.${card.source.adapterType}`)}
            </span>
            <StatusPill status={card.displayStatus} />
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t("common:close")}
            className="rounded-full border p-1.5 transition-opacity hover:opacity-80"
            style={{ borderColor: "var(--ga-card-border)", color: "var(--ga-text-secondary)" }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav
          className="flex gap-6 border-b px-6"
          style={{ borderColor: "var(--ga-card-border)" }}
        >
          {tabs.map((id) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className="border-b-2 py-3 text-sm font-medium transition-colors"
                style={{
                  borderColor: active ? "var(--ga-accent-primary)" : "transparent",
                  color: active ? "var(--ga-text-primary)" : "var(--ga-text-secondary)"
                }}
              >
                {t(`dashboard:drawer.tabs.${id}`)}
              </button>
            );
          })}
        </nav>

        <div className="flex-1 overflow-y-auto p-6">
          {tab === "history" && (
            <RunTimelineTab
              sourceId={card.source.id}
              initialRun={card.latestRun}
              onViewScreenshot={onViewScreenshot}
            />
          )}
          {tab === "setup" && <WebhookSetupTab source={card.source} onDeleted={onClose} />}
          {tab === "raw" && <RawPayloadsTab source={card.source} />}
        </div>
      </aside>
    </div>
  );
}
